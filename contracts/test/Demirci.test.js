const { expect } = require("chai");
const { ethers } = require("hardhat");
const { mine } = require("@nomicfoundation/hardhat-network-helpers");

describe("Demirci", function () {
  let game, gm, ali, veli, others;

  beforeEach(async function () {
    [gm, ali, veli, ...others] = await ethers.getSigners();
    game = await (await ethers.getContractFactory("Demirci", gm)).deploy();
    await game.connect(ali).register("Ali");
    await game.connect(veli).register("Veli");
  });

  async function farm(signer, n) {
    for (let i = 0; i < n; i++) {
      await mine(8);
      await game.connect(signer).mine();
    }
  }

  async function upgradeOnce(signer) {
    await game.connect(signer).startUpgrade();
    await mine(1);
    const tx = await game.settleUpgrade(signer.address);
    const rc = await tx.wait();
    const ev = rc.logs.map((l) => game.interface.parseLog(l)).find((e) => e && e.name === "UpgradeResult");
    return ev.args;
  }

  it("kayıt: isim kuralları ve tekrar kayıt", async function () {
    await expect(game.connect(ali).register("Ali2")).to.be.revertedWithCustomError(game, "ZatenKayitli");
    await expect(game.connect(others[0]).register("")).to.be.revertedWithCustomError(game, "IsimGecersiz");
    expect(await game.playerCount()).to.equal(2n);
    const p = await game.getPlayer(ali.address);
    expect(p.name).to.equal("Ali");
    expect(p.level).to.equal(0n);
  });

  it("metin taşı: bekleme süresini blok sayacı tutar", async function () {
    await game.connect(ali).mine();
    await expect(game.connect(ali).mine()).to.be.revertedWithCustomError(game, "TasHenuzHazirDegil");
    await mine(8);
    await game.connect(ali).mine();
    expect((await game.getPlayer(ali.address)).cevher).to.equal(2n);
    await expect(game.connect(others[0]).mine()).to.be.revertedWithCustomError(game, "KayitYok");
  });

  it("metin taşı: keskin kılıç daha çok cevher keser (seviye + 1)", async function () {
    expect(await game.mineYield(0)).to.equal(1n);
    expect(await game.mineYield(8)).to.equal(9n);
    await farm(ali, 1);
    await upgradeOnce(ali); // +0 -> +1 kesin
    const before = (await game.getPlayer(ali.address)).cevher;
    await mine(8);
    await game.connect(ali).mine();
    expect((await game.getPlayer(ali.address)).cevher).to.equal(before + 2n);
  });

  it("+basma: cevher yetmezse olmaz, +0 -> +1 kesin başarılı", async function () {
    await expect(game.connect(ali).startUpgrade()).to.be.revertedWithCustomError(game, "CevherYetersiz");
    await farm(ali, 1);
    const r = await upgradeOnce(ali);
    expect(r.success).to.equal(true);
    expect(r.fromLevel).to.equal(0n);
    expect(r.toLevel).to.equal(1n);
    expect(r.odds).to.equal(10000n);
    expect((await game.getPlayer(ali.address)).cevher).to.equal(0n);
  });

  it("+basma: zar bloğu gelmeden sonuç yazılamaz, sonucu herkes yazabilir", async function () {
    await farm(ali, 1);
    await game.connect(ali).startUpgrade();
    // Aynı blokta ya da hedef blokta sonuç yok
    await expect(game.settleUpgrade(ali.address)).to.be.revertedWithCustomError(game, "ZarBloguBekleniyor");
    await mine(1);
    // Başkası (Veli) sonuçlandırıyor
    await expect(game.connect(veli).settleUpgrade(ali.address)).to.emit(game, "UpgradeResult");
    await expect(game.settleUpgrade(ali.address)).to.be.revertedWithCustomError(game, "BekleyenYok");
  });

  it("+basma: bekleyen basış varken başka iş yapılamaz", async function () {
    await farm(ali, 3);
    await game.connect(ali).startUpgrade();
    await expect(game.connect(ali).startUpgrade()).to.be.revertedWithCustomError(game, "Mesgul");
    await expect(game.connect(ali).offerTrade(veli.address, 0)).to.be.revertedWithCustomError(game, "Mesgul");
    await expect(game.connect(veli).challenge(ali.address)).to.be.revertedWithCustomError(game, "Mesgul");
  });

  it("+basma: zar herkesin hesaplayabildiği formülle aynı", async function () {
    await farm(ali, 1);
    await game.connect(ali).startUpgrade();
    const target = (await game.getPlayer(ali.address)).pendingBlock;
    await mine(1);
    const tx = await game.settleUpgrade(ali.address);
    const rc = await tx.wait();
    const ev = rc.logs.map((l) => game.interface.parseLog(l)).find((e) => e && e.name === "UpgradeResult");
    const block = await ethers.provider.getBlock(Number(target));
    expect(await game.rollFor(block.hash, ali.address)).to.equal(ev.args.roll);
  });

  it("+basma: süresi geçen basış başarısız sayılır (beklemek işe yaramaz)", async function () {
    await farm(ali, 1);
    await game.connect(ali).startUpgrade();
    await mine(300);
    const tx = await game.settleUpgrade(ali.address);
    const rc = await tx.wait();
    const ev = rc.logs.map((l) => game.interface.parseLog(l)).find((e) => e && e.name === "UpgradeResult");
    expect(ev.args.success).to.equal(false);
    expect((await game.getPlayer(ali.address)).level).to.equal(0n);
  });

  it("+basma: oranlar tabloya uyar, +3 ve üstünde başarısızlık kılıcı yakar", async function () {
    this.timeout(120000);
    await farm(ali, 400);
    let sawBurn = false;
    let sawSafeFail = false;
    let attempts = 0;
    while (attempts < 150) {
      const before = await game.getPlayer(ali.address);
      if (before.level === 9n) break;
      if (before.cevher < (await game.cost(before.level))) break;
      const r = await upgradeOnce(ali);
      attempts++;
      expect(r.odds).to.equal(await game.odds(r.fromLevel));
      expect(r.success).to.equal(r.roll < r.odds);
      if (r.success) {
        expect(r.toLevel).to.equal(r.fromLevel + 1n);
      } else if (r.fromLevel >= 3n) {
        expect(r.toLevel).to.equal(0n);
        sawBurn = true;
      } else {
        expect(r.toLevel).to.equal(r.fromLevel);
        sawSafeFail = true;
      }
    }
    const p = await game.getPlayer(ali.address);
    // Çok şanslı bir seri hiç yanmadan +9 yapabilir (yaklaşık %2); o durumda yanma aranmaz.
    expect(sawBurn || p.level === 9n, "150 denemede en az bir yanma beklenir").to.equal(true);
    expect(p.best >= p.level).to.equal(true);
    void sawSafeFail;
  });

  it("oran tablosu sabit", async function () {
    const expected = [10000, 9500, 9000, 8000, 7000, 6000, 5000, 4000, 3000];
    for (let i = 0; i < 9; i++) {
      expect(await game.odds(i)).to.equal(BigInt(expected[i]));
      expect(await game.cost(i)).to.equal(BigInt(i + 1));
    }
  });

  it("GM'nin hiçbir özel yetkisi yok: olmayan kapılar reddedilir", async function () {
    const fake = new ethers.Interface([
      "function gmGrant(address player, uint8 level)",
      "function gmSetOdds(uint8 level, uint16 bps)",
      "function gmDuplicate(address from, address to)",
      "function owner() view returns (address)",
    ]);
    const addr = await game.getAddress();
    for (const data of [
      fake.encodeFunctionData("gmGrant", [gm.address, 9]),
      fake.encodeFunctionData("gmSetOdds", [8, 10000]),
      fake.encodeFunctionData("gmDuplicate", [ali.address, gm.address]),
      fake.encodeFunctionData("owner", []),
    ]) {
      await expect(gm.sendTransaction({ to: addr, data })).to.be.reverted;
    }
    // Kontrata para da gönderilemez
    await expect(gm.sendTransaction({ to: addr, value: 1n })).to.be.reverted;
  });

  it("takas: kılıçlar ve cevher tek işlemde yer değiştirir", async function () {
    await farm(ali, 6);
    await upgradeOnce(ali); // Ali +1
    const aliBefore = await game.getPlayer(ali.address);
    await expect(game.connect(veli).acceptTrade(ali.address)).to.be.revertedWithCustomError(game, "TeklifYok");
    await game.connect(ali).offerTrade(veli.address, 3);
    // Başkası kabul edemez
    await game.connect(others[0]).register("Cem");
    await expect(game.connect(others[0]).acceptTrade(ali.address)).to.be.revertedWithCustomError(game, "TeklifYok");
    await expect(game.connect(veli).acceptTrade(ali.address))
      .to.emit(game, "TradeDone")
      .withArgs(ali.address, veli.address, 3);
    const a = await game.getPlayer(ali.address);
    const v = await game.getPlayer(veli.address);
    expect(a.level).to.equal(0n);
    expect(v.level).to.equal(aliBefore.level);
    expect(a.cevher).to.equal(aliBefore.cevher - 3n);
    expect(v.cevher).to.equal(3n);
    // Teklif tek kullanımlık: kılıç kopyalanamaz
    await expect(game.connect(veli).acceptTrade(ali.address)).to.be.revertedWithCustomError(game, "TeklifYok");
  });

  it("takas: teklif veren cevheri harcadıysa takas hiç olmaz", async function () {
    await farm(ali, 2);
    await game.connect(ali).offerTrade(veli.address, 2);
    await upgradeOnce(ali); // 1 cevher harcar ve teklifi iptal eder
    await expect(game.connect(veli).acceptTrade(ali.address)).to.be.revertedWithCustomError(game, "TeklifYok");
  });

  it("düello: sonuç zar bloğundan sonra, kazanan ganimet alır", async function () {
    await farm(ali, 2);
    await farm(veli, 2);
    await expect(game.connect(ali).challenge(ali.address)).to.be.revertedWithCustomError(game, "KendinleOlmaz");
    await game.connect(ali).challenge(veli.address);
    await expect(game.settleDuel(1)).to.be.revertedWithCustomError(game, "ZarBloguBekleniyor");
    expect((await game.getPlayer(veli.address)).duelId).to.equal(1n);
    await mine(1);
    await expect(game.connect(others[0]).settleDuel(1)).to.emit(game, "DuelResult");
    const a = await game.getPlayer(ali.address);
    const v = await game.getPlayer(veli.address);
    expect(a.wins + v.wins).to.equal(1n);
    expect(a.losses + v.losses).to.equal(1n);
    expect(a.cevher + v.cevher).to.equal(4n);
    expect(a.wins === 1n ? a.cevher : v.cevher).to.equal(3n);
    expect(a.duelId).to.equal(0n);
    expect(v.duelId).to.equal(0n);
    await expect(game.connect(ali).challenge(veli.address)).to.be.revertedWithCustomError(game, "DuelloBeklemesi");
  });

  it("liste: sayfalı okuma", async function () {
    const all = await game.getPlayers(0, 50);
    expect(all.length).to.equal(2);
    expect(all[1].name).to.equal("Veli");
    expect((await game.getPlayers(5, 10)).length).to.equal(0);
  });
});
