// Déploie DiplomeRegistry et écrit frontend/src/config/contrat.json.
// Ganache : npx hardhat run scripts/deploy.js --network ganache
// Hardhat : npx hardhat run scripts/deploy.js   (réseau en mémoire, effacé à la fin)
const hre = require("hardhat");
const path = require("node:path");
const { deployerRegistry, RACINE_PROJET, CONFIG_FRONT } = require("./lib");

async function main() {
  const { config } = await deployerRegistry(hre);
  console.log("DiplomeRegistry déployé");
  console.log(`  réseau              : ${config.reseau} (chainId ${config.chainId})`);
  console.log(`  adresse du contrat  : ${config.adresse}`);
  console.log(`  université (owner)  : ${config.universite}`);
  console.log(`  transaction         : ${config.transactionDeploiement}`);
  console.log(`  domaine officiel    : ${config.DOMAINE_OFFICIEL} (configuration)`);
  console.log(`  configuration écrite: ${path.relative(RACINE_PROJET, CONFIG_FRONT)}`);
  if (hre.network.name === "hardhat") {
    console.log("  Attention : réseau hardhat en mémoire, ce contrat disparaît à la fin du script.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
