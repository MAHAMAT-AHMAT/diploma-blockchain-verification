// Fonctions partagées par les scripts DiploChain (déploiement, émission, démo).
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { StandardMerkleTree } = require("@openzeppelin/merkle-tree");

const RACINE_PROJET = path.join(__dirname, "..");
const CONFIG_FRONT = path.join(RACINE_PROJET, "frontend", "src", "config", "contrat.json");
const DOSSIER_DATA = path.join(RACINE_PROJET, "data");
const DOSSIER_PROMOS_FRONT = path.join(RACINE_PROJET, "frontend", "public", "promotions");

const NOM_ETABLISSEMENT = "Université Mundiapolis";
const STATUTS = ["Inconnu", "Authentique", "Révoqué"];

/** Empreinte SHA-256 d'un contenu (Buffer ou chaîne), au format bytes32 "0x...". */
function sha256(contenu) {
  return "0x" + createHash("sha256").update(contenu).digest("hex");
}

/** Arbre de Merkle au format standard d'OpenZeppelin, compatible avec DiplomeRegistry.feuille(). */
function construireArbre(empreintes) {
  return StandardMerkleTree.of(empreintes.map((e) => [e]), ["bytes32"]);
}

function ecrireJson(fichier, donnees) {
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  fs.writeFileSync(fichier, JSON.stringify(donnees, null, 2) + "\n");
}

function lireConfigContrat() {
  if (!fs.existsSync(CONFIG_FRONT)) return null;
  return JSON.parse(fs.readFileSync(CONFIG_FRONT, "utf8"));
}

/** Domaine officiel : constante de configuration (hypothèse à confirmer). */
function domaineOfficiel(hre) {
  return (hre.config.diplochain && hre.config.diplochain.domaineOfficiel) || "mundiapolis.ma";
}

/**
 * Déploie DiplomeRegistry (université = premier compte) et écrit frontend/src/config/contrat.json.
 * @returns {{ registry, config }}
 */
async function deployerRegistry(hre) {
  const { ethers, network, artifacts } = hre;
  const [universite] = await ethers.getSigners();
  const Registry = await ethers.getContractFactory("DiplomeRegistry");
  const registry = await Registry.deploy(NOM_ETABLISSEMENT, universite.address);
  const txDeploiement = registry.deploymentTransaction();
  await registry.waitForDeployment();

  const { chainId } = await ethers.provider.getNetwork();
  const artefact = await artifacts.readArtifact("DiplomeRegistry");
  const config = {
    application: "DiploChain Mundiapolis",
    reseau: network.name,
    chainId: Number(chainId),
    adresse: await registry.getAddress(),
    universite: universite.address,
    nomEtablissement: NOM_ETABLISSEMENT,
    transactionDeploiement: txDeploiement.hash,
    DOMAINE_OFFICIEL: domaineOfficiel(hre),
    abi: artefact.abi,
  };
  ecrireJson(CONFIG_FRONT, config);
  return { registry, config };
}

/**
 * Récupère le contrat décrit par contrat.json s'il est déployé sur le réseau courant.
 * Sur le réseau "hardhat" (en mémoire, vidé à chaque lancement), il n'existe jamais : on redéploie.
 */
async function obtenirRegistry(hre, { deployerSiAbsent = false } = {}) {
  const { ethers } = hre;
  const config = lireConfigContrat();
  const { chainId } = await ethers.provider.getNetwork();
  if (config && config.chainId === Number(chainId)) {
    const code = await ethers.provider.getCode(config.adresse);
    if (code !== "0x") {
      return { registry: await ethers.getContractAt("DiplomeRegistry", config.adresse), config, deploye: false };
    }
  }
  if (!deployerSiAbsent) {
    throw new Error(
      `Aucun DiplomeRegistry déployé sur le réseau "${hre.network.name}". Lancer d'abord : npx hardhat run scripts/deploy.js --network ${hre.network.name}`
    );
  }
  const { registry, config: nouvelle } = await deployerRegistry(hre);
  return { registry, config: nouvelle, deploye: true };
}

/**
 * Émet une promotion à partir d'une liste d'empreintes et écrit le JSON public de la promotion
 * dans data/ et frontend/public/promotions/. Aucun nom de fichier ni contenu de PDF n'est écrit.
 */
async function emettrePromotion(hre, registry, empreintes, libelle) {
  if (empreintes.length === 0) throw new Error("Aucune empreinte : la promotion est vide.");
  const doublons = empreintes.filter((e, i) => empreintes.indexOf(e) !== i);
  if (doublons.length) throw new Error(`PDF identiques en double dans la promotion : ${doublons.join(", ")}`);

  const triees = [...empreintes].sort(); // l'ordre des fichiers n'est pas publié
  const arbre = construireArbre(triees);
  const tx = await registry.emettrePromotion(arbre.root, libelle);
  const recu = await tx.wait();
  const evt = recu.logs.map((l) => registry.interface.parseLog(l)).find((e) => e && e.name === "PromotionEmise");
  const idPromotion = Number(evt.args.idPromotion);
  const { chainId } = await hre.ethers.provider.getNetwork();

  const donnees = {
    format: "diplochain-promotion-v1",
    idPromotion,
    libelle,
    racine: arbre.root,
    nombreDiplomes: triees.length,
    adresseContrat: await registry.getAddress(),
    chainId: Number(chainId),
    transaction: tx.hash,
    feuille: "keccak256(bytes.concat(keccak256(abi.encode(empreinte)))) - StandardMerkleTree OpenZeppelin, type bytes32",
    empreintes: triees,
  };
  const nom = `promotion-${idPromotion}.json`;
  const fichiers = [path.join(DOSSIER_DATA, nom), path.join(DOSSIER_PROMOS_FRONT, nom)];
  for (const f of fichiers) ecrireJson(f, donnees);
  return { idPromotion, arbre, donnees, fichiers };
}

module.exports = {
  RACINE_PROJET,
  CONFIG_FRONT,
  STATUTS,
  sha256,
  construireArbre,
  deployerRegistry,
  obtenirRegistry,
  emettrePromotion,
};
