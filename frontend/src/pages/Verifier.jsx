import { useState } from "react";
import DepotPdf from "./DepotPdf.jsx";
import { normaliserEmpreinte, sha256Fichier } from "../lib/empreinte.js";
import { dateLisible, verifierEmpreinte } from "../lib/chaine.js";

const CLASSES = { Authentique: "ok", "Révoqué": "revoque", Inconnu: "inconnu" };

export default function Verifier() {
  const [etat, setEtat] = useState({ phase: "attente" });
  const [texte, setTexte] = useState("");

  // Vérification à partir d'une empreinte saisie (sans fichier).
  async function verifierTexte(valeur) {
    setTexte(valeur);
    const empreinte = normaliserEmpreinte(valeur);
    if (!empreinte) {
      setEtat({ phase: "attente" });
      return;
    }
    setEtat({ phase: "lecture", nom: "empreinte saisie", empreinte });
    try {
      const resultat = await verifierEmpreinte(empreinte);
      setEtat({ phase: "fini", nom: "empreinte saisie", empreinte, ...resultat });
    } catch (err) {
      setEtat((e) => ({ ...e, phase: "erreur", erreur: err.message || String(err) }));
    }
  }

  async function verifier([fichier]) {
    setTexte("");
    setEtat({ phase: "calcul", nom: fichier.name });
    try {
      const empreinte = await sha256Fichier(fichier);
      setEtat({ phase: "lecture", nom: fichier.name, empreinte });
      const resultat = await verifierEmpreinte(empreinte);
      setEtat({ phase: "fini", nom: fichier.name, ...resultat });
    } catch (err) {
      setEtat((e) => ({ ...e, phase: "erreur", erreur: err.message || String(err) }));
    }
  }

  return (
    <section>
      <h1>Vérifier un diplôme</h1>
      <p className="intro">
        Déposez le PDF reçu. Son empreinte SHA-256 est calculée dans ce navigateur, puis comparée à celles inscrites par
        l'université. Aucun portefeuille n'est nécessaire.
      </p>
      <DepotPdf onFichiers={verifier} />
      <label className="saisie-empreinte">
        ou empreinte SHA-256
        <input value={texte} placeholder="0x…" onChange={(e) => verifierTexte(e.target.value)} />
      </label>

      {etat.phase !== "attente" && (
        <div className="resultat">
          <p className="fichier">Fichier : {etat.nom}</p>
          {etat.empreinte && (
            <p>
              Empreinte SHA-256 : <code className="empreinte">{etat.empreinte}</code>
            </p>
          )}
          {etat.phase === "calcul" && <p>Calcul de l'empreinte…</p>}
          {etat.phase === "lecture" && <p>Lecture du contrat…</p>}
          {etat.phase === "erreur" && (
            <div className="encadre erreur">
              Vérification impossible : {etat.erreur}
              <br />
              Le nœud Ganache est-il lancé ?
            </div>
          )}
          {etat.phase === "fini" && <Verdict r={etat} />}
        </div>
      )}
    </section>
  );
}

function Verdict({ r }) {
  return (
    <div className={`verdict ${CLASSES[r.statut]}`}>
      <div className="titre-verdict">{r.statut}</div>
      {r.statut === "Authentique" && (
        <ul>
          <li>Émis le {dateLisible(r.dateEmission)}</li>
          <li>{r.libellePromotion ? `Promotion : ${r.libellePromotion} (n°${r.idPromotion})` : "Diplôme émis à l'unité"}</li>
        </ul>
      )}
      {r.statut === "Révoqué" && (
        <ul>
          <li>
            Révoqué le {dateLisible(r.dateRevocation)}
            {r.revocationDePromotion ? " (révocation de toute la promotion)" : ""}
          </li>
          {r.libellePromotion && <li>Promotion : {r.libellePromotion} (n°{r.idPromotion})</li>}
        </ul>
      )}
      {r.statut === "Inconnu" && (
        <p>Cette empreinte n'a pas été inscrite par l'université. Le document a pu être modifié, ou ne provient pas d'elle.</p>
      )}
      {r.listesEcartees.length > 0 && (
        <p className="petit">
          Listes de promotion écartées car différentes de la racine inscrite : n°{r.listesEcartees.join(", ")}.
        </p>
      )}
    </div>
  );
}
