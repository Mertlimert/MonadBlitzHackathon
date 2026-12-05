// Oyun kasası için YENİ bir cüzdan üretir ve anahtarını contracts/.env içine yazar.
// Anahtar ekrana basılmaz; yalnızca adres gösterilir. Bu cüzdan sadece testnet içindir.
const fs = require("fs");
const path = require("path");
const { Wallet } = require("ethers");

const envPath = path.join(__dirname, "..", ".env");

function readKey() {
  if (!fs.existsSync(envPath)) return null;
  const m = fs.readFileSync(envPath, "utf8").match(/^DEPLOYER_KEY=(0x[0-9a-fA-F]{64})\s*$/m);
  return m ? m[1] : null;
}

let key = readKey();
if (!key) {
  const w = Wallet.createRandom();
  key = w.privateKey;
  const prev = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  fs.writeFileSync(envPath, `${prev}${prev && !prev.endsWith("\n") ? "\n" : ""}DEPLOYER_KEY=${key}\n`);
  console.log("Yeni oyun kasası cüzdanı oluşturuldu (anahtar contracts/.env içinde).");
} else {
  console.log("Mevcut oyun kasası cüzdanı kullanılıyor.");
}
console.log("ADRES:", new Wallet(key).address);
