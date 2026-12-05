# Demirci — web istemcisi

Telefon tarayıcısında çalışan küçük 3D köy sahnesi (Vite + TypeScript + three.js + nipplejs + viem).
Kurallar Monad testnet'teki kontratta; istemci sadece gösterir.

## Çalıştırma

```bash
npm install
npm run dev      # http://localhost:5173  (aynı ağdaki telefondan Network adresiyle açılır)
npm run build    # tsc --noEmit + vite build -> dist/
npm run preview  # dist/ önizleme (port 4173)
```

GM paneli: `/?gm=1`

Klavye (masaüstü): `WASD`/oklar yürü, `Boşluk` kes (demircinin yanındaysan konuş), `E` konuş, `Esc` kapat.

## Ortam değişkenleri (`.env.local`, örnek: `.env.example`)

| Değişken | Açıklama |
| --- | --- |
| `VITE_CONTRACT_ADDRESS` | Doluysa `RealChain` (Monad testnet, chain id 10143). Boşsa `MockChain` (simülasyon, HUD'da `DEMO` rozeti). |
| `VITE_RPC_URL` | Varsayılan `https://testnet-rpc.monad.xyz` |

## Zincir katmanı (`src/chain/`)

- `types.ts` — `Chain` arayüzü, `GameEvent`, kurallar (`RULES`).
- `mock.ts` — bellekte simülasyon: ~400 ms gecikme, aynı oranlar, 8 bot (kazı, bas, yak, düello). Oyuncu `localStorage`'da saklanır (`demirci_mock_me_v1`).
- `real.ts` — viem ile gerçek kontrat. Burner anahtar `localStorage['demirci_burner_pk']`; `init()` `/api/fund`'a `{address}` POST eder ve bakiye > 0 olana kadar bekler.
  Monad kuralları: her çağrıda sabit `gas` (dosyanın başındaki `GAS` tablosu), `maxFeePerGas` 200 gwei / öncelik 2 gwei, yerel nonce, yerel imza + `eth_sendRawTransaction`, olaylar ≤ 90 blokluk pencerelerle 1.5 sn'de bir okunur.
- `abi.json` — **yer tutucu ABI** (beklenen imzalardan üretildi). Gerçek ABI'yi buraya kopyalayın. Dönüş şekline bağlı yerler `real.ts` içinde `ABI-SHAPE` yorumuyla işaretli (`toView`, `getPlayers`).
- `index.ts` — `createChain()` seçimi, `isMock`.

## Modeller ve yedekler

- `public/models/*.glb` varsa yüklenir, yoksa `src/game/` içindeki ilkel (primitive) yedekler kullanılır; oyun modelsiz de eksiksiz çalışır.
- Yükleyici: `src/game/assets.ts` (`MODEL_NAMES`, `cloneModel`, `bakedModel`). glTF materyalleri yüklenirken ucuz Lambert'e çevrilir (adlar korunur), emissive şiddeti 1.4'e kırpılır; sabit dekor tek draw call'a birleştirilir (`bake`).
- Karakter iskeleti: `Torso, Head, ArmL, ArmR, LegL, LegR` + `ArmR` altında `SwordSocket`. Animasyon tek kod yolu: `src/game/character.ts` (yürüme, kılıç savurma, çekiç, nefes). `Tint` materyali oyuncuya göre boyanır.
- Kılıç: `src/game/sword.ts` — namlu `-Z`, soket'e kimlik dönüşümle takılır; `Blade` materyaline seviye parıltısı (`tierColor`).
- Sahne yerleşimi ve çapalar: `src/game/world.ts` (`FORGE_POS`, `STONE_POSITIONS`, `HOUSES`; forge.glb içinde `Anvil` / `Fire` düğümleri örs ve ocak ağzı için kullanılır).

## Dosyalar

```
index.html, vite.config.ts, tsconfig.json, .env.example
src/main.ts            açılış: zincir + modeller, GM paneli, isim, oyun
src/style.css          tüm arayüz
src/ui/ui.ts           HUD, duyuru şeridi, demirci penceresi, oyuncu kartı, sıralama, GM paneli
src/game/game.ts       döngü, girdi (joystick + klavye), kamera, kazı / basma akışı, diğer oyuncular
src/game/world.ts      köy, ışık, metin taşları, çarpışma
src/game/character.ts  karakter + prosedürel animasyon
src/game/sword.ts      kılıç ve seviye parıltısı
src/game/fx.ts         kıvılcım, ateş, kül, moloz parçacıkları
src/game/assets.ts     glb yükleme, ilkel yardımcılar, bake
src/chain/*            zincir katmanı
```
