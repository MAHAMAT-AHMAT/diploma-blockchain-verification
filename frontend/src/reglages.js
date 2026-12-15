// Réglages de l'interface. Aucune adresse de contrat ici : elle vient de src/config/contrat.json,
// écrit par scripts/deploy.js.

/** Nœud utilisé pour la lecture (Ganache). Modifiable par VITE_RPC_URL. */
export const RPC_LECTURE = import.meta.env.VITE_RPC_URL || "http://127.0.0.1:7545";

/** Réseau attendu (Ganache). Modifiable par VITE_CHAIN_ID. */
export const CHAIN_ID_ATTENDU = Number(import.meta.env.VITE_CHAIN_ID || 1337);

/** Dossier public des listes d'empreintes par promotion. */
export const DOSSIER_PROMOTIONS = `${import.meta.env.BASE_URL}promotions`;

// contrat.json peut ne pas encore exister (deploy.js pas lancé) : import optionnel.
const fichiers = import.meta.glob("./config/contrat.json", { eager: true, import: "default" });
export const CONFIG = fichiers["./config/contrat.json"] || null;
