require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");
require("dotenv").config();

const key = process.env.DEPLOYER_KEY;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
    },
  },
  networks: {
    // "npm run node" (ya da LOCAL_MONAD=1) ile yerel zincir Monad'ı taklit eder: aynı chainId, ~400 ms'de bir blok.
    // (Testler bu ayar olmadan, anında blok üreten varsayılan zincirde çalışır.)
    hardhat: process.env.LOCAL_MONAD || process.argv.includes("node")
      ? { chainId: 10143, mining: { auto: false, interval: 400 } }
      : {},
    localhost: { url: "http://127.0.0.1:8545", chainId: 10143 },
    monadTestnet: {
      url: process.env.MONAD_RPC_URL || "https://testnet-rpc.monad.xyz",
      chainId: 10143,
      accounts: key ? [key] : [],
    },
  },
};
