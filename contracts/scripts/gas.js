// Yerel zincirde her işlemin en yüksek gas tüketimini ölçer (Monad'da ücret gas LİMİTİ üzerinden kesilir).
const hre = require("hardhat");
const fs = require("fs");
const path = require("path");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { ethers } = hre;
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", `${hre.network.name}.json`), "utf8"));
  const signers = await ethers.getSigners();
  const [a, b] = [signers[5], signers[6]];
  const game = await ethers.getContractAt("Demirci", dep.address);
  const max = {};
  const run = async (label, s, fn, args = []) => {
    let tries = 0;
    for (;;) {
      try {
        const tx = await game.connect(s)[fn](...args, { gasLimit: 400000 });
        const rc = await tx.wait();
        max[label] = Math.max(max[label] || 0, Number(rc.gasUsed));
        return rc;
      } catch (e) {
        if (++tries > 40) { console.log(label, "atlandı:", String(e.message).slice(0, 80)); return null; }
        await sleep(450);
      }
    }
  };
  for (const s of [a, b]) if (!(await game.getPlayer(s.address)).name) await run("register", s, "register", ["Deneme-" + s.address.slice(2, 8)]);
  for (let i = 0; i < 14; i++) {
    for (const s of [a, b]) {
      await run("mine", s, "mine");
      const p = await game.getPlayer(s.address);
      if (p.level < 9n && p.cevher >= p.level + 1n) {
        await run("startUpgrade", s, "startUpgrade");
        await run("settleUpgrade", b, "settleUpgrade", [s.address]);
      }
    }
    if (i % 5 === 3) {
      await run("offerTrade", a, "offerTrade", [b.address, 0]);
      await run("acceptTrade", b, "acceptTrade", [a.address]);
      await run("offerTrade", a, "offerTrade", [b.address, 0]);
      await run("cancelTrade", a, "cancelTrade");
      const rc = await run("challenge", a, "challenge", [b.address]);
      const id = (await game.getPlayer(a.address)).duelId;
      await run("settleDuel", b, "settleDuel", [id]);
    }
  }
  console.log(JSON.stringify(max, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
