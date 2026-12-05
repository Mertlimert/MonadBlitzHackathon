// Testnet üzerinde uçtan uca duman testi: kayıt, taş kesme, +basma, zar doğrulama.
// Ayrıca Monad'da blockhash'in beklediğimiz gibi çalıştığını ve gerçek gas tüketimini ölçer.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { ethers } = hre;
  const dep = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "deployments", `${hre.network.name}.json`), "utf8")
  );
  const [signer] = await ethers.getSigners();
  const game = await ethers.getContractAt("Demirci", dep.address, signer);
  const gas = {};
  const t0 = Date.now();

  async function send(label, fn) {
    const start = Date.now();
    const tx = await fn();
    const rc = await tx.wait();
    gas[label] = Number(rc.gasUsed);
    console.log(`${label}: gas ${rc.gasUsed} · ${Date.now() - start} ms · blok ${rc.blockNumber}`);
    return rc;
  }

  let me = await game.getPlayer(signer.address);
  if (!me.name) {
    await send("register", () => game.register("Kasa"));
  }

  // Taş kes (bekleme süresi dolana kadar dene)
  for (let i = 0; i < 2; i++) {
    for (;;) {
      try {
        await send("mine", () => game.mine({ gasLimit: 120000 }));
        break;
      } catch (e) {
        await sleep(600);
      }
    }
    await sleep(2800);
  }

  me = await game.getPlayer(signer.address);
  console.log("Seviye", me.level.toString(), "cevher", me.cevher.toString());

  if (me.pendingBlock === 0n && me.cevher >= (await game.cost(me.level))) {
    await send("startUpgrade", () => game.startUpgrade({ gasLimit: 120000 }));
  }
  me = await game.getPlayer(signer.address);
  if (me.pendingBlock !== 0n) {
    const target = me.pendingBlock;
    for (;;) {
      if (BigInt(await ethers.provider.getBlockNumber()) > target) break;
      await sleep(150);
    }
    const rc = await send("settleUpgrade", () => game.settleUpgrade(signer.address, { gasLimit: 150000 }));
    const ev = rc.logs.map((l) => game.interface.parseLog(l)).find((e) => e && e.name === "UpgradeResult");
    const block = await ethers.provider.getBlock(Number(target));
    const expected = await game.rollFor(block.hash, signer.address);
    console.log(
      `Sonuç: +${ev.args.fromLevel} -> +${ev.args.toLevel} başarı=${ev.args.success} zar=${ev.args.roll} oran=${ev.args.odds}`
    );
    console.log(
      `Zar bloğu ${target} özeti ${block.hash.slice(0, 18)}… · dışarıdan hesaplanan zar=${expected} · eşleşti=${
        expected === ev.args.roll
      }`
    );
    if (ev.args.roll === 9999n && expected !== 9999n) {
      console.log("UYARI: kontrat blockhash'i 0 okudu; bu ağda blockhash beklendiği gibi çalışmıyor olabilir.");
    }
  }

  console.log("Gas özeti:", JSON.stringify(gas));
  const fee = await ethers.provider.getFeeData();
  console.log(
    "Ücret:",
    "gasPrice",
    fee.gasPrice && ethers.formatUnits(fee.gasPrice, "gwei"),
    "maxFee",
    fee.maxFeePerGas && ethers.formatUnits(fee.maxFeePerGas, "gwei"),
    "gwei"
  );
  console.log("Toplam süre", Date.now() - t0, "ms");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
