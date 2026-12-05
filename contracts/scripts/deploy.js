const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const net = await hre.ethers.provider.getNetwork();
  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("Ağ:", hre.network.name, "chainId", net.chainId.toString());
  console.log("Yükleyen:", deployer.address, "bakiye", hre.ethers.formatEther(balance), "MON");

  const factory = await hre.ethers.getContractFactory("Demirci");
  const game = await factory.deploy();
  const tx = game.deploymentTransaction();
  await game.waitForDeployment();
  const address = await game.getAddress();
  const receipt = await tx.wait();
  console.log("Demirci:", address);
  console.log("İşlem:", tx.hash, "blok", receipt.blockNumber, "gas", receipt.gasUsed.toString());

  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const artifact = await hre.artifacts.readArtifact("Demirci");
  fs.writeFileSync(
    path.join(outDir, `${hre.network.name}.json`),
    JSON.stringify(
      {
        address,
        chainId: Number(net.chainId),
        deployer: deployer.address,
        txHash: tx.hash,
        blockNumber: receipt.blockNumber,
        deployedAt: new Date().toISOString(),
      },
      null,
      2
    ) + "\n"
  );
  fs.writeFileSync(path.join(outDir, "Demirci.abi.json"), JSON.stringify(artifact.abi, null, 2) + "\n");
  console.log("Kayıt: deployments/" + hre.network.name + ".json ve deployments/Demirci.abi.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
