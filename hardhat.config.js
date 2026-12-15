require("@nomicfoundation/hardhat-toolbox");

// Configuration de déploiement facile à changer.
// Le domaine officiel est une hypothèse : à confirmer avant toute publication.
const CONFIG = {
  domaineOfficiel: process.env.DOMAINE_OFFICIEL || "mundiapolis.ma",
  ganacheUrl: process.env.GANACHE_URL || "http://127.0.0.1:7545",
};

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      // Ganache ne supporte pas les opcodes postérieurs à Shanghai (ex. MCOPY de Cancun).
      evmVersion: "shanghai",
      optimizer: { enabled: true, runs: 200 },
    },
  },
  defaultNetwork: "hardhat",
  networks: {
    // Réseau intégré, utilisé par `npx hardhat test`.
    hardhat: {
      hardfork: "shanghai",
    },
    // Ganache (GUI ou CLI) : `npx hardhat run scripts/deploy.js --network ganache`
    ganache: {
      url: CONFIG.ganacheUrl,
      chainId: 1337,
    },
    // Sepolia (réseau de test public) : `npx hardhat run scripts/deploy.js --network sepolia`
    // Variables lues dans .env (jamais écrites dans ce fichier) : SEPOLIA_RPC_URL, SEPOLIA_PRIVATE_KEY.
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || "",
      chainId: 11155111,
      accounts: process.env.SEPOLIA_PRIVATE_KEY ? [process.env.SEPOLIA_PRIVATE_KEY] : [],
    },
  },
  diplochain: CONFIG,
};
