// Jeu de démonstration, à lancer après deploy.js :
//   npx hardhat run scripts/seed-demo.js --network ganache
// Sur le réseau "hardhat" (en mémoire), le contrat est redéployé automatiquement au début.
//
// Contenu : une promotion de 5 PDF générés, un diplôme émis à l'unité, un diplôme révoqué,
// un faux PDF modifié d'un caractère. PDF génériques uniquement, aucune donnée personnelle.
const hre = require("hardhat");
const path = require("node:path");
const { sha256, obtenirRegistry, emettrePromotion, STATUTS, RACINE_PROJET } = require("./lib");

const pdfDemo = (i) => `%PDF-1.7 diplome-demo-numero-${i}`;

async function main() {
  const { registry, config, deploye } = await obtenirRegistry(hre, { deployerSiAbsent: true });
  console.log(`Contrat ${deploye ? "déployé" : "existant"} : ${config.adresse} (réseau ${hre.network.name})`);

  // 1. Promotion de 5 PDF (numéros 1 à 5). Libellé unique pour pouvoir relancer la démo.
  const contenusPromo = [1, 2, 3, 4, 5].map(pdfDemo);
  const empreintesPromo = contenusPromo.map(sha256);
  const libelle = `Démo Ingénierie Informatique 2026 (${new Date().toISOString().slice(0, 19)})`;
  let promo;
  try {
    promo = await emettrePromotion(hre, registry, empreintesPromo, libelle);
  } catch (e) {
    if (String(e.message).includes("DejaEmis")) {
      throw new Error("La promotion de démo est déjà émise sur ce contrat : redéployer (scripts/deploy.js) avant de relancer.");
    }
    throw e;
  }
  const { idPromotion, arbre } = promo;
  const preuve = (e) => arbre.getProof([e]);

  // 2. Diplôme émis à l'unité (numéro 6).
  const empreinteUnite = sha256(pdfDemo(6));
  await (await registry.emettreDiplome(empreinteUnite)).wait();

  // 3. Diplôme révoqué : le numéro 3 de la promotion.
  const empreinteRevoquee = empreintesPromo[2];
  await (await registry.revoquerDiplome(empreinteRevoquee, idPromotion, preuve(empreinteRevoquee))).wait();

  // 4. Faux PDF : le numéro 1 avec un seul caractère modifié ("1" -> "7").
  const contenuFaux = pdfDemo(1).replace(/1$/, "7");
  const empreinteFausse = sha256(contenuFaux);

  // Vérifications (lecture seule, comme le ferait le recruteur).
  const cas = [
    ...contenusPromo.map((c, i) => ({
      cas: `Promotion n°${idPromotion}, PDF ${i + 1}${i === 2 ? " (révoqué)" : ""}`,
      contenu: c,
      empreinte: empreintesPromo[i],
      id: idPromotion,
      attendu: i === 2 ? "Révoqué" : "Authentique",
    })),
    { cas: "Émis à l'unité, PDF 6", contenu: pdfDemo(6), empreinte: empreinteUnite, id: 0, attendu: "Authentique" },
    {
      cas: "Faux : PDF 1 modifié d'1 caractère",
      contenu: contenuFaux,
      empreinte: empreinteFausse,
      id: idPromotion,
      attendu: "Inconnu",
    },
  ];

  const lignes = [];
  for (const c of cas) {
    const p = c.id === 0 ? [] : safeProof(arbre, c.empreinte);
    const statut = STATUTS[Number(await registry.verifier(c.empreinte, c.id, p))];
    lignes.push({ ...c, statut, ok: statut === c.attendu ? "OK" : "ÉCART" });
  }

  afficherTableau(lignes);
  const ecarts = lignes.filter((l) => l.ok !== "OK").length;
  console.log(`\n${lignes.length} cas vérifiés, ${ecarts} écart(s).`);
  console.log(`Fichiers de promotion : ${promo.fichiers.map((f) => path.relative(RACINE_PROJET, f)).join(", ")}`);
  if (hre.network.name === "hardhat") {
    console.log("Réseau hardhat en mémoire : contrat et données disparaissent à la fin du script.");
  }
  if (ecarts) process.exitCode = 1;
}

/** Preuve si l'empreinte est dans l'arbre, sinon preuve vide (un faux n'a pas de preuve). */
function safeProof(arbre, empreinte) {
  try {
    return arbre.getProof([empreinte]);
  } catch {
    return [];
  }
}

function afficherTableau(lignes) {
  const colonnes = [
    ["Cas", (l) => l.cas],
    ["Contenu du PDF", (l) => l.contenu],
    ["Empreinte SHA-256", (l) => `${l.empreinte.slice(0, 10)}...${l.empreinte.slice(-4)}`],
    ["Attendu", (l) => l.attendu],
    ["verifier()", (l) => l.statut],
    ["", (l) => l.ok],
  ];
  const largeurs = colonnes.map(([titre, f]) => Math.max(titre.length, ...lignes.map((l) => f(l).length)));
  const ligne = (vals) => "| " + vals.map((v, i) => v.padEnd(largeurs[i])).join(" | ") + " |";
  const sep = "+-" + largeurs.map((w) => "-".repeat(w)).join("-+-") + "-+";
  console.log("\n" + sep);
  console.log(ligne(colonnes.map(([t]) => t)));
  console.log(sep);
  for (const l of lignes) console.log(ligne(colonnes.map(([, f]) => f(l))));
  console.log(sep);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
