// Émet une promotion : SHA-256 de chaque PDF d'un dossier -> arbre de Merkle -> 1 transaction.
// Écrit data/promotion-<id>.json et frontend/public/promotions/promotion-<id>.json.
//
// `npx hardhat run` ne transmet pas d'arguments : le dossier et le libellé passent par des variables d'environnement.
//   DOSSIER_PDF=data/pdf-promo LIBELLE="Ingénierie Informatique 2026" npx hardhat run scripts/emettre-promotion.js --network ganache
const hre = require("hardhat");
const fs = require("node:fs");
const path = require("node:path");
const { sha256, obtenirRegistry, emettrePromotion, RACINE_PROJET } = require("./lib");

function lireArguments() {
  const dossier = process.env.DOSSIER_PDF;
  const libelle = process.env.LIBELLE;
  if (!dossier || !libelle) {
    throw new Error(
      'Usage : DOSSIER_PDF=<dossier> LIBELLE="<libellé>" npx hardhat run scripts/emettre-promotion.js --network ganache'
    );
  }
  return { dossier: path.resolve(dossier), libelle };
}

async function main() {
  const { dossier, libelle } = lireArguments();
  if (!fs.existsSync(dossier) || !fs.statSync(dossier).isDirectory()) {
    throw new Error(`Dossier introuvable : ${dossier}`);
  }
  const pdfs = fs
    .readdirSync(dossier)
    .filter((f) => f.toLowerCase().endsWith(".pdf"))
    .map((f) => path.join(dossier, f));
  if (pdfs.length === 0) throw new Error(`Aucun fichier .pdf dans ${dossier}`);

  const empreintes = pdfs.map((f) => sha256(fs.readFileSync(f)));
  const { registry } = await obtenirRegistry(hre);
  const { idPromotion, arbre, fichiers } = await emettrePromotion(hre, registry, empreintes, libelle);

  console.log(`Promotion n°${idPromotion} émise : "${libelle}"`);
  console.log(`  diplômes : ${empreintes.length}`);
  console.log(`  racine   : ${arbre.root}`);
  for (const f of fichiers) console.log(`  écrit    : ${path.relative(RACINE_PROJET, f)}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
