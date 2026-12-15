// Empreinte SHA-256 calculée dans le navigateur : le PDF ne quitte jamais le poste.

/** SHA-256 d'un ArrayBuffer, au format bytes32 "0x...". */
export async function sha256Buffer(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return "0x" + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 d'un fichier (File ou Blob). */
export async function sha256Fichier(fichier) {
  return sha256Buffer(await fichier.arrayBuffer());
}

/** Accepte une empreinte saisie à la main (64 hex, avec ou sans 0x). */
export function normaliserEmpreinte(texte) {
  const t = texte.trim().toLowerCase().replace(/^0x/, "");
  return /^[0-9a-f]{64}$/.test(t) ? "0x" + t : null;
}

export const abregee = (h) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "");
