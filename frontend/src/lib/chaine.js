// Accès au contrat : lecture sans portefeuille (JsonRpcProvider), écriture via MetaMask.
import { BrowserProvider, Contract, JsonRpcProvider } from "ethers";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { CONFIG, RPC_LECTURE, CHAIN_ID_ATTENDU, DOSSIER_PROMOTIONS } from "../reglages.js";

export const STATUTS = ["Inconnu", "Authentique", "Révoqué"];

let fournisseur = null;
export function lecteur() {
  if (!CONFIG) throw new Error("Contrat non configuré : lancer d'abord « npx hardhat run scripts/deploy.js --network ganache ».");
  if (!fournisseur) {
    fournisseur = new JsonRpcProvider(RPC_LECTURE, CHAIN_ID_ATTENDU, { staticNetwork: true });
  }
  return { provider: fournisseur, contrat: new Contract(CONFIG.adresse, CONFIG.abi, fournisseur) };
}

export function dateLisible(secondes) {
  const s = Number(secondes);
  if (!s) return "";
  return new Date(s * 1000).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

/**
 * Charge les listes d'empreintes publiées (promotion-1.json … promotion-N.json, N lu dans le contrat).
 * Chaque liste est contrôlée contre la racine inscrite dans le contrat : une liste modifiée est écartée.
 */
export async function chargerPromotions() {
  const { contrat } = lecteur();
  const n = Number(await contrat.nombrePromotions());
  const promotions = [];
  const ecartees = [];
  for (let id = 1; id <= n; id++) {
    let json;
    try {
      const r = await fetch(`${DOSSIER_PROMOTIONS}/promotion-${id}.json`, { cache: "no-store" });
      if (!r.ok) continue; // liste non publiée sur ce site
      json = await r.json();
    } catch {
      continue;
    }
    const surChaine = await contrat.promotion(id);
    const arbre = StandardMerkleTree.of(json.empreintes.map((e) => [e]), ["bytes32"]);
    if (arbre.root !== surChaine.racineMerkle) {
      ecartees.push(id);
      continue;
    }
    promotions.push({ id, libelle: surChaine.libelle, arbre, surChaine, empreintes: json.empreintes });
  }
  return { promotions, ecartees, nombreSurChaine: n };
}

/** Cherche l'empreinte dans les promotions publiées et renvoie { id, preuve } (id 0 si absente). */
export function localiser(promotions, empreinte) {
  const e = empreinte.toLowerCase();
  for (const p of promotions) {
    if (p.empreintes.some((x) => x.toLowerCase() === e)) {
      return { promotion: p, id: p.id, preuve: p.arbre.getProof([e]) };
    }
  }
  return { promotion: null, id: 0, preuve: [] };
}

/** Verdict complet pour une empreinte, en lecture seule. */
export async function verifierEmpreinte(empreinte) {
  const { contrat } = lecteur();
  const { promotions, ecartees } = await chargerPromotions();
  const { promotion, id, preuve } = localiser(promotions, empreinte);
  const statut = STATUTS[Number(await contrat.verifier(empreinte, id, preuve))];

  const [dateUnite, dateRevocation] = await Promise.all([
    contrat.dateEmissionIndividuelle(empreinte),
    contrat.dateRevocation(empreinte),
  ]);
  const dateEmission = promotion ? promotion.surChaine.dateEmission : dateUnite;
  const dateRevoc = dateRevocation || (promotion ? promotion.surChaine.dateRevocation : 0n);
  return {
    statut,
    empreinte,
    idPromotion: id,
    libellePromotion: promotion ? promotion.libelle : null,
    dateEmission: Number(dateEmission),
    dateRevocation: Number(dateRevoc),
    revocationDePromotion: !dateRevocation && promotion && promotion.surChaine.dateRevocation > 0n,
    listesEcartees: ecartees,
  };
}

// ------------------------------------------------------------------ MetaMask

export async function connecterMetaMask() {
  if (!window.ethereum) throw new Error("MetaMask n'est pas installé dans ce navigateur.");
  const provider = new BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  const reseau = await provider.getNetwork();
  if (Number(reseau.chainId) !== CHAIN_ID_ATTENDU) {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + CHAIN_ID_ATTENDU.toString(16) }],
      });
    } catch {
      throw new Error(`MetaMask est sur le réseau ${reseau.chainId}. Choisir le réseau Ganache (chainId ${CHAIN_ID_ATTENDU}).`);
    }
    return connecterMetaMask();
  }
  const signer = await provider.getSigner();
  return { signer, compte: await signer.getAddress(), contrat: new Contract(CONFIG.adresse, CONFIG.abi, signer) };
}

/** Transforme une erreur de contrat en message lisible. */
export function messageErreur(err) {
  const { contrat } = lecteur();
  const data = err?.data || err?.info?.error?.data || err?.error?.data;
  if (data) {
    try {
      const e = contrat.interface.parseError(data);
      if (e) return `${e.name}${e.args.length ? " (" + [...e.args].join(", ") + ")" : ""}`;
    } catch {
      /* erreur non décodable */
    }
  }
  if (err?.code === "ACTION_REJECTED") return "Transaction refusée dans MetaMask.";
  return err?.shortMessage || err?.reason || err?.message || String(err);
}
