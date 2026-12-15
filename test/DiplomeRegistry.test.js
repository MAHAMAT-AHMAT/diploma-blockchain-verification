const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { StandardMerkleTree } = require("@openzeppelin/merkle-tree");
const { createHash } = require("node:crypto");

// Empreinte SHA-256 d'un faux "PDF" de démonstration.
// Aucune donnée personnelle : seulement des contenus génériques numérotés.
function empreinte(contenu) {
  return "0x" + createHash("sha256").update(contenu).digest("hex");
}
const pdfDemo = (i) => `%PDF-1.7 diplome-demo-numero-${i}`;

const Statut = { Inconnu: 0n, Authentique: 1n, Revoque: 2n };
const ZERO = ethers.ZeroHash;

describe("DiplomeRegistry", function () {
  async function deployer() {
    const [universite, intrus] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("DiplomeRegistry");
    const registry = await Registry.deploy("Université Mundiapolis", universite.address);

    // Promotion de démonstration : 8 diplômes.
    const empreintes = Array.from({ length: 8 }, (_, i) => empreinte(pdfDemo(i)));
    const arbre = StandardMerkleTree.of(empreintes.map((e) => [e]), ["bytes32"]);
    const preuve = (e) => arbre.getProof([e]);

    return { registry, universite, intrus, empreintes, arbre, preuve };
  }

  async function avecPromotion() {
    const ctx = await deployer();
    await ctx.registry.emettrePromotion(ctx.arbre.root, "Ingénierie Informatique 2026");
    return ctx;
  }

  describe("Déploiement", function () {
    it("fixe le nom de l'établissement et l'université comme propriétaire", async function () {
      const { registry, universite } = await loadFixture(deployer);
      expect(await registry.nomEtablissement()).to.equal("Université Mundiapolis");
      expect(await registry.owner()).to.equal(universite.address);
    });

    it("refuse un nom d'établissement vide", async function () {
      const [u] = await ethers.getSigners();
      const Registry = await ethers.getContractFactory("DiplomeRegistry");
      await expect(Registry.deploy("", u.address)).to.be.revertedWithCustomError(Registry, "LibelleVide");
    });

    it("calcule les feuilles comme le standard tree d'OpenZeppelin", async function () {
      const { registry, empreintes, arbre } = await loadFixture(deployer);
      expect(await registry.feuille(empreintes[0])).to.equal(arbre.leafHash([empreintes[0]]));
    });
  });

  describe("Contrôle d'accès", function () {
    it("un autre compte ne peut pas émettre une promotion", async function () {
      const { registry, intrus, arbre } = await loadFixture(deployer);
      await expect(registry.connect(intrus).emettrePromotion(arbre.root, "Lot pirate"))
        .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount")
        .withArgs(intrus.address);
    });

    it("un autre compte ne peut pas émettre un diplôme à l'unité", async function () {
      const { registry, intrus } = await loadFixture(deployer);
      await expect(registry.connect(intrus).emettreDiplome(empreinte("faux")))
        .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount");
    });

    it("un autre compte ne peut pas révoquer un diplôme ni une promotion", async function () {
      const { registry, intrus, empreintes, preuve } = await loadFixture(avecPromotion);
      await expect(registry.connect(intrus).revoquerDiplome(empreintes[0], 1, preuve(empreintes[0])))
        .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount");
      await expect(registry.connect(intrus).revoquerPromotion(1))
        .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount");
    });

    it("la vérification est ouverte à tous (lecture)", async function () {
      const { registry, intrus, empreintes, preuve } = await loadFixture(avecPromotion);
      expect(await registry.connect(intrus).verifier(empreintes[2], 1, preuve(empreintes[2])))
        .to.equal(Statut.Authentique);
    });
  });

  describe("Émission et verdicts", function () {
    it("émet une promotion : événement, numéro et données stockées", async function () {
      const { registry, arbre } = await loadFixture(deployer);
      await expect(registry.emettrePromotion(arbre.root, "Ingénierie Informatique 2026"))
        .to.emit(registry, "PromotionEmise")
        .withArgs(1n, arbre.root, "Ingénierie Informatique 2026");
      expect(await registry.nombrePromotions()).to.equal(1n);
      const p = await registry.promotion(1);
      expect(p.racineMerkle).to.equal(arbre.root);
      expect(p.dateEmission).to.be.greaterThan(0n);
      expect(p.dateRevocation).to.equal(0n);
    });

    it("Authentique : chaque diplôme de la promotion avec sa preuve", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      for (const e of empreintes) {
        expect(await registry.verifier(e, 1, preuve(e))).to.equal(Statut.Authentique);
      }
    });

    it("Authentique : diplôme émis à l'unité (idPromotion = 0, sans preuve)", async function () {
      const { registry } = await loadFixture(deployer);
      const e = empreinte(pdfDemo("rattrapage"));
      await expect(registry.emettreDiplome(e)).to.emit(registry, "DiplomeEmis").withArgs(e);
      expect(await registry.verifier(e, 0, [])).to.equal(Statut.Authentique);
      expect(await registry.dateEmissionIndividuelle(e)).to.be.greaterThan(0n);
    });

    it("Inconnu : PDF modifié d'un seul caractère (effet avalanche)", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      const falsifie = empreinte(pdfDemo(0).replace("numero-0", "numero-O"));
      expect(falsifie).to.not.equal(empreintes[0]);
      expect(await registry.verifier(falsifie, 1, preuve(empreintes[0]))).to.equal(Statut.Inconnu);
      expect(await registry.verifier(falsifie, 0, [])).to.equal(Statut.Inconnu);
    });

    it("Inconnu : empreinte nulle ou promotion inexistante", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      expect(await registry.verifier(ZERO, 1, [])).to.equal(Statut.Inconnu);
      expect(await registry.verifier(empreintes[0], 2, preuve(empreintes[0]))).to.equal(Statut.Inconnu);
    });
  });

  describe("Preuves de Merkle", function () {
    it("refuse une preuve falsifiée (un nœud modifié)", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      const p = [...preuve(empreintes[3])];
      p[0] = ethers.keccak256(p[0]);
      expect(await registry.verifier(empreintes[3], 1, p)).to.equal(Statut.Inconnu);
    });

    it("refuse une preuve vide pour un diplôme de promotion", async function () {
      const { registry, empreintes } = await loadFixture(avecPromotion);
      expect(await registry.verifier(empreintes[3], 1, [])).to.equal(Statut.Inconnu);
    });

    it("refuse la preuve d'un autre diplôme", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      expect(await registry.verifier(empreintes[3], 1, preuve(empreintes[4]))).to.equal(Statut.Inconnu);
    });

    it("refuse une empreinte d'une autre promotion vérifiée contre la mauvaise racine", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      const autres = Array.from({ length: 4 }, (_, i) => empreinte(pdfDemo(`promo2-${i}`)));
      const arbre2 = StandardMerkleTree.of(autres.map((e) => [e]), ["bytes32"]);
      await registry.emettrePromotion(arbre2.root, "Ingénierie Informatique 2027");
      const p2 = arbre2.getProof([autres[0]]);
      expect(await registry.verifier(autres[0], 2, p2)).to.equal(Statut.Authentique);
      expect(await registry.verifier(autres[0], 1, p2)).to.equal(Statut.Inconnu);
      expect(await registry.verifier(empreintes[0], 2, preuve(empreintes[0]))).to.equal(Statut.Inconnu);
    });

    it("refuse une racine interne présentée comme feuille (seconde préimage)", async function () {
      const { registry, arbre, empreintes, preuve } = await loadFixture(avecPromotion);
      // Nœud interne = hachage de deux feuilles voisines ; avec une preuve raccourcie il ne doit pas passer.
      const p = preuve(empreintes[0]);
      const noeudInterne = ethers.keccak256(
        ethers.concat([arbre.leafHash([empreintes[0]]), p[0]].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)))
      );
      expect(await registry.verifier(noeudInterne, 1, p.slice(1))).to.equal(Statut.Inconnu);
    });
  });

  describe("Révocations", function () {
    it("Révoqué : diplôme de promotion révoqué individuellement, les autres restent authentiques", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      await expect(registry.revoquerDiplome(empreintes[1], 1, preuve(empreintes[1])))
        .to.emit(registry, "DiplomeRevoque")
        .withArgs(empreintes[1]);
      expect(await registry.verifier(empreintes[1], 1, preuve(empreintes[1]))).to.equal(Statut.Revoque);
      // Révoqué même sans preuve : le recruteur voit le verdict dès qu'il a l'empreinte.
      expect(await registry.verifier(empreintes[1], 0, [])).to.equal(Statut.Revoque);
      expect(await registry.verifier(empreintes[2], 1, preuve(empreintes[2]))).to.equal(Statut.Authentique);
    });

    it("Révoqué : diplôme émis à l'unité", async function () {
      const { registry } = await loadFixture(deployer);
      const e = empreinte(pdfDemo("unite"));
      await registry.emettreDiplome(e);
      await registry.revoquerDiplome(e, 0, []);
      expect(await registry.verifier(e, 0, [])).to.equal(Statut.Revoque);
      expect(await registry.dateRevocation(e)).to.be.greaterThan(0n);
    });

    it("Révoqué : toute une promotion", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      await expect(registry.revoquerPromotion(1)).to.emit(registry, "PromotionRevoquee").withArgs(1n);
      for (const e of empreintes) {
        expect(await registry.verifier(e, 1, preuve(e))).to.equal(Statut.Revoque);
      }
    });

    it("refuse de révoquer un diplôme inconnu ou avec une mauvaise preuve", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      const inconnu = empreinte("jamais-emis");
      await expect(registry.revoquerDiplome(inconnu, 0, []))
        .to.be.revertedWithCustomError(registry, "DiplomeInconnu")
        .withArgs(inconnu);
      await expect(registry.revoquerDiplome(empreintes[0], 1, preuve(empreintes[5])))
        .to.be.revertedWithCustomError(registry, "DiplomeInconnu");
    });

    it("refuse une double révocation", async function () {
      const { registry, empreintes, preuve } = await loadFixture(avecPromotion);
      await registry.revoquerDiplome(empreintes[0], 1, preuve(empreintes[0]));
      await expect(registry.revoquerDiplome(empreintes[0], 1, preuve(empreintes[0])))
        .to.be.revertedWithCustomError(registry, "DejaRevoque");
      await registry.revoquerPromotion(1);
      await expect(registry.revoquerPromotion(1)).to.be.revertedWithCustomError(registry, "PromotionDejaRevoquee");
    });

    it("refuse de révoquer une promotion inexistante", async function () {
      const { registry } = await loadFixture(deployer);
      await expect(registry.revoquerPromotion(0)).to.be.revertedWithCustomError(registry, "PromotionInexistante");
      await expect(registry.revoquerPromotion(7)).to.be.revertedWithCustomError(registry, "PromotionInexistante");
    });

    it("refuse de réémettre à l'unité un diplôme révoqué", async function () {
      const { registry } = await loadFixture(deployer);
      const e = empreinte(pdfDemo("revoque-puis-reemis"));
      await registry.emettreDiplome(e);
      await registry.revoquerDiplome(e, 0, []);
      // Toujours émis : DejaEmis passe avant DejaRevoque.
      await expect(registry.emettreDiplome(e)).to.be.revertedWithCustomError(registry, "DejaEmis");
    });
  });

  describe("Garde-fous : doubles émissions et valeurs nulles", function () {
    it("refuse la double émission d'une même racine", async function () {
      const { registry, arbre } = await loadFixture(avecPromotion);
      await expect(registry.emettrePromotion(arbre.root, "Doublon"))
        .to.be.revertedWithCustomError(registry, "DejaEmis")
        .withArgs(arbre.root);
    });

    it("refuse la double émission d'un même diplôme à l'unité", async function () {
      const { registry } = await loadFixture(deployer);
      const e = empreinte(pdfDemo("double"));
      await registry.emettreDiplome(e);
      await expect(registry.emettreDiplome(e)).to.be.revertedWithCustomError(registry, "DejaEmis").withArgs(e);
    });

    it("refuse une racine nulle, une empreinte nulle et un libellé vide", async function () {
      const { registry, arbre } = await loadFixture(deployer);
      await expect(registry.emettrePromotion(ZERO, "Lot")).to.be.revertedWithCustomError(registry, "ValeurNulle");
      await expect(registry.emettrePromotion(arbre.root, "")).to.be.revertedWithCustomError(registry, "LibelleVide");
      await expect(registry.emettreDiplome(ZERO)).to.be.revertedWithCustomError(registry, "ValeurNulle");
      await expect(registry.revoquerDiplome(ZERO, 0, [])).to.be.revertedWithCustomError(registry, "ValeurNulle");
    });
  });

  describe("Coût (gaz)", function () {
    it("une racine pour 500 diplômes coûte bien moins que 500 émissions à l'unité", async function () {
      const { registry } = await loadFixture(deployer);
      const empreintes500 = Array.from({ length: 500 }, (_, i) => empreinte(pdfDemo(`gaz-${i}`)));
      const arbre500 = StandardMerkleTree.of(empreintes500.map((e) => [e]), ["bytes32"]);

      const gazRacine = (await (await registry.emettrePromotion(arbre500.root, "Promotion 500")).wait()).gasUsed;
      const gazUnite = (await (await registry.emettreDiplome(empreintes500[0])).wait()).gasUsed;
      const gazUniteX500 = gazUnite * 500n;

      console.log(`        gaz 1 racine (500 diplômes) : ${gazRacine}`);
      console.log(`        gaz 1 émission à l'unité    : ${gazUnite} (x500 = ${gazUniteX500})`);
      console.log(`        longueur de preuve          : ${arbre500.getProof([empreintes500[0]]).length} hachages`);

      expect(gazRacine * 100n).to.be.lessThan(gazUniteX500);
      const e = empreintes500[499];
      expect(await registry.verifier(e, 1, arbre500.getProof([e]))).to.equal(Statut.Authentique);
    });
  });
});
