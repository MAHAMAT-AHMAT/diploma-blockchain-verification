import { useCallback, useEffect, useState } from "react";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import DepotPdf from "./DepotPdf.jsx";
import { abregee, normaliserEmpreinte, sha256Fichier } from "../lib/empreinte.js";
import { chargerPromotions, connecterMetaMask, dateLisible, lecteur, localiser, messageErreur } from "../lib/chaine.js";
import { CONFIG } from "../reglages.js";

export default function Universite() {
  const [session, setSession] = useState(null); // { signer, compte, contrat, estUniversite }
  const [erreur, setErreur] = useState("");
  const [journal, setJournal] = useState([]);
  const [version, setVersion] = useState(0); // force le rechargement de l'historique

  const noter = (texte, type = "info") => setJournal((j) => [{ texte, type, t: Date.now() }, ...j].slice(0, 20));

  async function connecter() {
    setErreur("");
    try {
      const s = await connecterMetaMask();
      const owner = await lecteur().contrat.owner();
      setSession({ ...s, estUniversite: owner.toLowerCase() === s.compte.toLowerCase(), owner });
    } catch (err) {
      setErreur(err.message || String(err));
    }
  }

  useEffect(() => {
    if (!window.ethereum) return;
    const f = () => setSession(null);
    window.ethereum.on?.("accountsChanged", f);
    window.ethereum.on?.("chainChanged", f);
    return () => {
      window.ethereum.removeListener?.("accountsChanged", f);
      window.ethereum.removeListener?.("chainChanged", f);
    };
  }, []);

  /** Envoie une transaction et note le résultat. */
  const envoyer = useCallback(async (description, fn) => {
    noter(`${description} : signature demandée dans MetaMask…`);
    try {
      const tx = await fn();
      noter(`${description} : transaction ${abregee(tx.hash)} envoyée, attente de validation…`);
      const recu = await tx.wait();
      noter(`${description} : validée (bloc ${recu.blockNumber}).`, "ok");
      setVersion((v) => v + 1);
      return recu;
    } catch (err) {
      noter(`${description} : échec, ${messageErreur(err)}`, "erreur");
      return null;
    }
  }, []);

  return (
    <section>
      <h1>Espace université</h1>
      <p className="intro">
        Émission et révocation des diplômes. Chaque opération est signée avec le portefeuille MetaMask de l'université.
      </p>

      {!session ? (
        <div className="carte">
          <button onClick={connecter}>Connecter MetaMask</button>
          {erreur && <p className="texte-erreur">{erreur}</p>}
        </div>
      ) : !session.estUniversite ? (
        <div className="encadre erreur">
          Le compte connecté <code>{session.compte}</code> n'est pas l'université propriétaire du contrat (
          <code>{session.owner}</code>). Les opérations d'écriture sont refusées par le contrat.
        </div>
      ) : (
        <>
          <p className="encadre ok-doux">
            Connecté en tant qu'université : <code>{session.compte}</code>
          </p>
          <div className="grille">
            <EmissionLot contrat={session.contrat} envoyer={envoyer} />
            <EmissionUnite contrat={session.contrat} envoyer={envoyer} />
            <RevocationDiplome contrat={session.contrat} envoyer={envoyer} />
            <RevocationPromotion contrat={session.contrat} envoyer={envoyer} version={version} />
          </div>
          {journal.length > 0 && (
            <div className="carte">
              <h2>Journal</h2>
              <ul className="journal">
                {journal.map((l) => (
                  <li key={l.t + l.texte} className={l.type}>
                    {l.texte}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <Historique version={version} />
    </section>
  );
}

/** Empreintes de plusieurs PDF, sans doublon. */
async function empreintesDe(fichiers) {
  const liste = await Promise.all(fichiers.map(sha256Fichier));
  return [...new Set(liste)];
}

function EmissionLot({ contrat, envoyer }) {
  const [fichiers, setFichiers] = useState([]);
  const [libelle, setLibelle] = useState("");
  const [lien, setLien] = useState(null);

  async function emettre() {
    const empreintes = (await empreintesDe(fichiers)).sort();
    const arbre = StandardMerkleTree.of(empreintes.map((e) => [e]), ["bytes32"]);
    const recu = await envoyer(`Émission du lot « ${libelle} »`, () => contrat.emettrePromotion(arbre.root, libelle));
    if (!recu) return;
    const evt = recu.logs.map((l) => { try { return contrat.interface.parseLog(l); } catch { return null; } }).find((e) => e?.name === "PromotionEmise");
    const idPromotion = Number(evt.args.idPromotion);
    // Même format que scripts/lib.js : aucun nom de fichier, empreintes triées.
    const donnees = {
      format: "diplochain-promotion-v1",
      idPromotion,
      libelle,
      racine: arbre.root,
      nombreDiplomes: empreintes.length,
      adresseContrat: CONFIG.adresse,
      chainId: CONFIG.chainId,
      transaction: recu.hash,
      feuille: "keccak256(bytes.concat(keccak256(abi.encode(empreinte)))) - StandardMerkleTree OpenZeppelin, type bytes32",
      empreintes,
    };
    const blob = new Blob([JSON.stringify(donnees, null, 2) + "\n"], { type: "application/json" });
    setLien({ url: URL.createObjectURL(blob), nom: `promotion-${idPromotion}.json` });
    setFichiers([]);
  }

  return (
    <div className="carte">
      <h2>Émettre une promotion</h2>
      <p className="petit">Une seule transaction pour tout le lot (racine de Merkle).</p>
      <label>
        Libellé de la promotion
        <input value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="Ingénierie Informatique 2026" />
      </label>
      <DepotPdf multiple onFichiers={setFichiers} texte="Déposer les PDF du lot" />
      {fichiers.length > 0 && <p>{fichiers.length} PDF sélectionné(s).</p>}
      <button disabled={!fichiers.length || !libelle.trim()} onClick={emettre}>
        Émettre le lot
      </button>
      {lien && (
        <p className="encadre ok-doux">
          <a href={lien.url} download={lien.nom}>
            Télécharger {lien.nom}
          </a>
          <br />
          <span className="petit">
            À publier dans <code>frontend/public/promotions/</code> pour que la page Vérifier trouve ces diplômes.
          </span>
        </p>
      )}
    </div>
  );
}

function ChoixEmpreinte({ onEmpreinte }) {
  const [texte, setTexte] = useState("");
  const [courante, setCourante] = useState("");
  const choisir = (e) => {
    setCourante(e || "");
    onEmpreinte(e);
  };
  return (
    <>
      <DepotPdf onFichiers={async ([f]) => choisir(await sha256Fichier(f))} />
      <label>
        ou empreinte SHA-256
        <input
          value={texte}
          placeholder="0x…"
          onChange={(e) => {
            setTexte(e.target.value);
            choisir(normaliserEmpreinte(e.target.value));
          }}
        />
      </label>
      {courante && (
        <p className="petit">
          Empreinte : <code>{abregee(courante)}</code>
        </p>
      )}
    </>
  );
}

function EmissionUnite({ contrat, envoyer }) {
  const [empreinte, setEmpreinte] = useState(null);
  return (
    <div className="carte">
      <h2>Émettre un diplôme à l'unité</h2>
      <ChoixEmpreinte onEmpreinte={setEmpreinte} />
      <button disabled={!empreinte} onClick={() => envoyer("Émission à l'unité", () => contrat.emettreDiplome(empreinte))}>
        Émettre
      </button>
    </div>
  );
}

function RevocationDiplome({ contrat, envoyer }) {
  const [empreinte, setEmpreinte] = useState(null);
  async function revoquer() {
    // Retrouve la promotion et la preuve, exigée par le contrat pour un diplôme de promotion.
    const { promotions } = await chargerPromotions();
    const { id, preuve } = localiser(promotions, empreinte);
    await envoyer(`Révocation du diplôme ${abregee(empreinte)}`, () => contrat.revoquerDiplome(empreinte, id, preuve));
  }
  return (
    <div className="carte">
      <h2>Révoquer un diplôme</h2>
      <ChoixEmpreinte onEmpreinte={setEmpreinte} />
      <button className="danger" disabled={!empreinte} onClick={revoquer}>
        Révoquer
      </button>
    </div>
  );
}

function RevocationPromotion({ contrat, envoyer, version }) {
  const [liste, setListe] = useState([]);
  const [id, setId] = useState("");
  useEffect(() => {
    (async () => {
      const { contrat: c } = lecteur();
      const n = Number(await c.nombrePromotions());
      const ps = [];
      for (let i = 1; i <= n; i++) ps.push({ id: i, ...(await c.promotion(i)).toObject() });
      setListe(ps);
    })().catch(() => setListe([]));
  }, [version]);
  const actives = liste.filter((p) => p.dateRevocation === 0n);
  return (
    <div className="carte">
      <h2>Révoquer une promotion</h2>
      <p className="petit">Pour une erreur de lot : tous les diplômes de la promotion deviennent révoqués.</p>
      <select value={id} onChange={(e) => setId(e.target.value)}>
        <option value="">Choisir une promotion</option>
        {actives.map((p) => (
          <option key={p.id} value={p.id}>
            n°{p.id} : {p.libelle}
          </option>
        ))}
      </select>
      <button className="danger" disabled={!id} onClick={() => envoyer(`Révocation de la promotion n°${id}`, () => contrat.revoquerPromotion(id))}>
        Révoquer la promotion
      </button>
    </div>
  );
}

const NOMS_EVENEMENTS = {
  PromotionEmise: "Promotion émise",
  DiplomeEmis: "Diplôme émis à l'unité",
  DiplomeRevoque: "Diplôme révoqué",
  PromotionRevoquee: "Promotion révoquée",
};

function Historique({ version }) {
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    (async () => {
      const { contrat, provider } = lecteur();
      const evts = (
        await Promise.all(Object.keys(NOMS_EVENEMENTS).map((n) => contrat.queryFilter(contrat.filters[n](), 0, "latest")))
      ).flat();
      evts.sort((a, b) => b.blockNumber - a.blockNumber || b.index - a.index);
      const dates = {};
      for (const e of evts) {
        if (!dates[e.blockNumber]) dates[e.blockNumber] = (await provider.getBlock(e.blockNumber)).timestamp;
      }
      setLignes(
        evts.map((e) => ({
          cle: `${e.transactionHash}-${e.index}`,
          date: dateLisible(dates[e.blockNumber]),
          type: NOMS_EVENEMENTS[e.eventName],
          detail:
            e.eventName === "PromotionEmise"
              ? `n°${e.args.idPromotion} « ${e.args.libelle} », racine ${abregee(e.args.racineMerkle)}`
              : e.eventName === "PromotionRevoquee"
              ? `n°${e.args.idPromotion}`
              : `empreinte ${abregee(e.args.empreinte)}`,
          tx: e.transactionHash,
        }))
      );
      setErreur("");
    })().catch((err) => setErreur(err.message || String(err)));
  }, [version]);

  return (
    <div className="carte">
      <h2>Historique du contrat</h2>
      {erreur && <p className="texte-erreur">Lecture impossible : {erreur}</p>}
      {!lignes && !erreur && <p>Chargement…</p>}
      {lignes && lignes.length === 0 && <p>Aucune opération pour l'instant.</p>}
      {lignes && lignes.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Opération</th>
              <th>Détail</th>
              <th>Transaction</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.cle}>
                <td>{l.date}</td>
                <td>{l.type}</td>
                <td>{l.detail}</td>
                <td>
                  <code>{abregee(l.tx)}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
