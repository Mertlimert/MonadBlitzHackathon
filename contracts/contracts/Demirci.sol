// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Demirci — bir MMO'nun kuralları, sahibi olmayan bir kontratta
/// @notice Eski MMO'larda oyuncu, oyun yöneticisine (GM) güvenmek zorundaydı:
///         +basma oranları gizliydi, eşya kopyalanabiliyordu, takasta dolandırılıyordun.
///         Bu kontratta sahip yok, yönetici yok, oran değiştiren fonksiyon yok.
///         Her +basmanın zarı, işlem gönderildikten SONRA üretilen bloğun özetinden gelir;
///         oyuncu da GM de sonucu önceden bilemez, herkes sonradan doğrulayabilir.
contract Demirci {
    // ───────────────────────── Kurallar (değiştirilemez) ─────────────────────────

    uint8 public constant MAX_LEVEL = 9;
    /// @notice Bu seviyenin altında başarısız basış kılıcı yakmaz.
    uint8 public constant SAFE_BELOW = 3;
    /// @notice İki metin taşı kesimi arasında geçmesi gereken blok sayısı.
    uint64 public constant MINE_COOLDOWN = 8;
    /// @notice İki düello daveti arasında geçmesi gereken blok sayısı.
    uint64 public constant DUEL_COOLDOWN = 20;
    uint16 private constant BPS = 10_000;

    // ───────────────────────── Veri ─────────────────────────

    struct Player {
        // slot 1
        uint8 level;
        uint8 best;
        bool exists;
        uint32 cevher;
        uint32 wins;
        uint32 losses;
        uint32 burns;
        uint64 pendingBlock; // bekleyen +basmanın zar bloğu (0 = yok)
        // slot 2
        uint64 lastMineBlock;
        uint64 lastDuelBlock;
        uint64 duelId; // bekleyen düello (0 = yok)
        uint32 tradeCevher;
        // slot 3
        address tradeTo;
        string name;
    }

    struct PlayerView {
        address addr;
        string name;
        uint8 level;
        uint8 best;
        uint32 cevher;
        uint32 wins;
        uint32 losses;
        uint32 burns;
        uint64 pendingBlock;
        uint64 lastMineBlock;
        uint64 duelId;
        address tradeTo;
        uint32 tradeCevher;
    }

    struct Duel {
        address challenger;
        address opponent;
        uint64 targetBlock;
    }

    mapping(address => Player) private players;
    address[] private playerList;

    mapping(uint256 => Duel) public duels;
    uint64 public duelCount;

    // ───────────────────────── Olaylar ─────────────────────────

    event Registered(address indexed player, string name);
    event Mined(address indexed player, uint32 cevher);
    event UpgradeStarted(address indexed player, uint8 level, uint64 targetBlock);
    event UpgradeResult(
        address indexed player, uint8 fromLevel, uint8 toLevel, bool success, uint16 roll, uint16 odds
    );
    event DuelStarted(
        uint256 indexed duelId, address indexed challenger, address indexed opponent, uint64 targetBlock
    );
    event DuelResult(uint256 indexed duelId, address indexed winner, address indexed loser, uint16 roll);
    event TradeOffered(address indexed from, address indexed to, uint32 cevher);
    event TradeCancelled(address indexed from);
    event TradeDone(address indexed a, address indexed b, uint32 cevher);

    // ───────────────────────── Hatalar ─────────────────────────

    error ZatenKayitli();
    error KayitYok();
    error IsimGecersiz();
    error TasHenuzHazirDegil(uint64 hazirBlok);
    error Mesgul();
    error SeviyeSon();
    error CevherYetersiz(uint32 gereken, uint32 mevcut);
    error BekleyenYok();
    error ZarBloguBekleniyor(uint64 hedefBlok);
    error KendinleOlmaz();
    error DuelloBeklemesi(uint64 hazirBlok);
    error TeklifYok();

    // ───────────────────────── Oran tablosu ─────────────────────────

    /// @notice `level` seviyesinden bir üstüne basmanın başarı ihtimali (10.000 üzerinden).
    function odds(uint8 level) public pure returns (uint16) {
        uint16[9] memory table = [uint16(10_000), 9_500, 9_000, 8_000, 7_000, 6_000, 5_000, 4_000, 3_000];
        return table[level];
    }

    /// @notice `level` seviyesinden bir üstüne basmanın cevher bedeli.
    function cost(uint8 level) public pure returns (uint32) {
        return uint32(level) + 1;
    }

    // ───────────────────────── Kayıt ve metin taşı ─────────────────────────

    function register(string calldata name) external {
        Player storage p = players[msg.sender];
        if (p.exists) revert ZatenKayitli();
        uint256 len = bytes(name).length;
        if (len == 0 || len > 24) revert IsimGecersiz();
        p.exists = true;
        p.name = name;
        playerList.push(msg.sender);
        emit Registered(msg.sender, name);
    }

    /// @notice Bir kesimde kazanılan cevher: kılıç ne kadar keskinse o kadar çok (seviye + 1).
    function mineYield(uint8 level) public pure returns (uint32) {
        return uint32(level) + 1;
    }

    /// @notice Metin taşı kes: kılıcının seviyesi + 1 cevher kazan. Bekleme süresini blok sayacı tutar.
    function mine() external {
        Player storage p = _me();
        uint64 ready = p.lastMineBlock + MINE_COOLDOWN;
        if (p.lastMineBlock != 0 && block.number < ready) revert TasHenuzHazirDegil(ready);
        p.lastMineBlock = uint64(block.number);
        p.cevher += mineYield(p.level);
        emit Mined(msg.sender, p.cevher);
    }

    // ───────────────────────── +Basma ─────────────────────────

    /// @notice Örse vur. Cevher şimdi yanar; zar bir SONRAKİ bloğun özetinden gelir.
    function startUpgrade() external {
        Player storage p = _me();
        if (_busy(p)) revert Mesgul();
        if (p.level >= MAX_LEVEL) revert SeviyeSon();
        uint32 c = cost(p.level);
        if (p.cevher < c) revert CevherYetersiz(c, p.cevher);
        p.cevher -= c;
        p.tradeTo = address(0);
        p.tradeCevher = 0;
        uint64 target = uint64(block.number) + 1;
        p.pendingBlock = target;
        emit UpgradeStarted(msg.sender, p.level, target);
    }

    /// @notice Zar bloğu geçtikten sonra sonucu yazar. Herkes çağırabilir; oyuncu kötü
    ///         sonucu görüp kaçamaz. Zar bloğu çok eskirse (özet artık okunamaz) basış
    ///         başarısız sayılır, yani beklemek kimseye bir şey kazandırmaz.
    function settleUpgrade(address player) external {
        Player storage p = players[player];
        uint64 target = p.pendingBlock;
        if (target == 0) revert BekleyenYok();
        if (block.number <= target) revert ZarBloguBekleniyor(target);

        bytes32 h = blockhash(target);
        uint8 from = p.level;
        uint16 chance = odds(from);
        uint16 roll = h == bytes32(0) ? BPS - 1 : rollFor(h, player);
        bool success = h != bytes32(0) && roll < chance;

        if (success) {
            p.level = from + 1;
            if (p.level > p.best) p.best = p.level;
        } else if (from >= SAFE_BELOW) {
            p.level = 0;
            p.burns += 1;
        }
        p.pendingBlock = 0;
        emit UpgradeResult(player, from, p.level, success, roll, chance);
    }

    /// @notice Herkes doğrulasın diye: bir blok özeti ve oyuncu adresinden zarı hesaplar.
    function rollFor(bytes32 blockHash, address player) public pure returns (uint16) {
        return uint16(uint256(keccak256(abi.encode(blockHash, player, "basma"))) % BPS);
    }

    // ───────────────────────── Düello ─────────────────────────

    /// @notice Meydandaki bir oyuncuya meydan oku. Sonucu kılıç seviyeleri ve zar belirler.
    function challenge(address opponent) external returns (uint256 duelId) {
        Player storage a = _me();
        Player storage b = players[opponent];
        if (!b.exists) revert KayitYok();
        if (opponent == msg.sender) revert KendinleOlmaz();
        if (_busy(a) || _busy(b)) revert Mesgul();
        uint64 ready = a.lastDuelBlock + DUEL_COOLDOWN;
        if (a.lastDuelBlock != 0 && block.number < ready) revert DuelloBeklemesi(ready);

        duelCount += 1;
        duelId = duelCount;
        uint64 target = uint64(block.number) + 1;
        duels[duelId] = Duel(msg.sender, opponent, target);
        a.duelId = uint64(duelId);
        b.duelId = uint64(duelId);
        a.lastDuelBlock = uint64(block.number);
        emit DuelStarted(duelId, msg.sender, opponent, target);
    }

    /// @notice Düelloyu sonuçlandırır. Herkes çağırabilir.
    ///         Kazanma ihtimali (seviye+1)^2 ağırlığıyla orantılıdır. Kazanan 1 cevher ganimet alır.
    function settleDuel(uint256 duelId) external {
        Duel memory d = duels[duelId];
        if (d.targetBlock == 0) revert BekleyenYok();
        if (block.number <= d.targetBlock) revert ZarBloguBekleniyor(d.targetBlock);
        delete duels[duelId];

        Player storage a = players[d.challenger];
        Player storage b = players[d.opponent];
        bytes32 h = blockhash(d.targetBlock);
        uint16 roll = h == bytes32(0) ? BPS - 1 : uint16(uint256(keccak256(abi.encode(h, duelId, "duello"))) % BPS);
        uint256 wa = (uint256(a.level) + 1) ** 2;
        uint256 wb = (uint256(b.level) + 1) ** 2;
        bool challengerWins = h != bytes32(0) && roll < (uint256(BPS) * wa) / (wa + wb);

        a.duelId = 0;
        b.duelId = 0;
        (Player storage w, Player storage l) = challengerWins ? (a, b) : (b, a);
        w.wins += 1;
        l.losses += 1;
        if (l.cevher > 0) {
            l.cevher -= 1;
            w.cevher += 1;
        }
        emit DuelResult(
            duelId, challengerWins ? d.challenger : d.opponent, challengerWins ? d.opponent : d.challenger, roll
        );
    }

    // ───────────────────────── Takas ─────────────────────────

    /// @notice "Sana `cevher` kadar cevher veriyorum, kılıçlarımızı değişelim."
    function offerTrade(address to, uint32 cevher) external {
        Player storage a = _me();
        if (!players[to].exists) revert KayitYok();
        if (to == msg.sender) revert KendinleOlmaz();
        if (_busy(a)) revert Mesgul();
        if (a.cevher < cevher) revert CevherYetersiz(cevher, a.cevher);
        a.tradeTo = to;
        a.tradeCevher = cevher;
        emit TradeOffered(msg.sender, to, cevher);
    }

    function cancelTrade() external {
        Player storage a = _me();
        a.tradeTo = address(0);
        a.tradeCevher = 0;
        emit TradeCancelled(msg.sender);
    }

    /// @notice Teklifi kabul et. Kılıçlar ve cevher TEK işlemde yer değiştirir:
    ///         ya ikisi birden olur ya hiçbiri. Araya girip eşyayı değiştirmek mümkün değildir.
    function acceptTrade(address from) external {
        Player storage b = _me();
        Player storage a = players[from];
        if (a.tradeTo != msg.sender) revert TeklifYok();
        if (_busy(a) || _busy(b)) revert Mesgul();
        uint32 c = a.tradeCevher;
        if (a.cevher < c) revert CevherYetersiz(c, a.cevher);

        (a.level, b.level) = (b.level, a.level);
        a.cevher -= c;
        b.cevher += c;
        a.tradeTo = address(0);
        a.tradeCevher = 0;
        b.tradeTo = address(0);
        b.tradeCevher = 0;
        emit TradeDone(from, msg.sender, c);
    }

    // ───────────────────────── Okuma ─────────────────────────

    function playerCount() external view returns (uint256) {
        return playerList.length;
    }

    function getPlayer(address addr) public view returns (PlayerView memory v) {
        Player storage p = players[addr];
        v.addr = addr;
        v.name = p.name;
        v.level = p.level;
        v.best = p.best;
        v.cevher = p.cevher;
        v.wins = p.wins;
        v.losses = p.losses;
        v.burns = p.burns;
        v.pendingBlock = p.pendingBlock;
        v.lastMineBlock = p.lastMineBlock;
        v.duelId = p.duelId;
        v.tradeTo = p.tradeTo;
        v.tradeCevher = p.tradeCevher;
    }

    function getPlayers(uint256 offset, uint256 limit) external view returns (PlayerView[] memory out) {
        uint256 n = playerList.length;
        if (offset >= n) return new PlayerView[](0);
        uint256 end = offset + limit;
        if (end > n) end = n;
        out = new PlayerView[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            out[i - offset] = getPlayer(playerList[i]);
        }
    }

    // ───────────────────────── İç ─────────────────────────

    function _me() private view returns (Player storage p) {
        p = players[msg.sender];
        if (!p.exists) revert KayitYok();
    }

    function _busy(Player storage p) private view returns (bool) {
        return p.pendingBlock != 0 || p.duelId != 0;
    }
}
