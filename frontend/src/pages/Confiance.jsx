import { useEffect, useState } from "react";
import { lecteur } from "../lib/chaine.js";
import { CONFIG, RPC_LECTURE } from "../reglages.js";

/**
 * Page Confiance : permet au recruteur de vérifier que le contrat interrogé est bien celui de l'université.
 * Les valeurs "publiées" sont celles de contrat.json, destinées à être affichées sur le site officiel.
 */
export default function Confiance() {
  const [etat, setEtat] = useState({ chargement: true });

  useEffect(() => {
    (async () => {
      const { contrat, provider } = lecteur();
      const code = await provider.getCode(CONFIG.adresse);
      if (code === "0x") return setEtat({ absent: true });
      const [owner, nom, recu] = await Promise.all([
        contrat.owner(),
        contrat.nomEtablissement(),
        provider.getTransactionReceipt(CONFIG.transactionDeploiement),
      ]);
      setEtat({
        owner,
        nom,
        ownerOk: owner.toLowerCase() === CONFIG.universite.toLowerCase(),
        nomOk: nom === CONFIG.nomEtablissement,
        txOk: !!recu && recu.contractAddress?.toLowerCase() === CONFIG.adresse.toLowerCase(),
        txBloc: recu?.blockNumber,
      });
    })().catch((err) => setEtat({ erreur: err.message || String(err) }));
  }, []);

  const site = `https://${CONFIG.DOMAINE_OFFICIEL}`;

  return (
    <section>
      <h1>Confiance</h1>
      <p className="intro">
        N'importe qui peut déployer un contrat identique. Ce qui prouve qu'un contrat est celui de l'université, c'est son
        adresse et l'adresse de son propriétaire, publiées par l'université sur son site officiel{" "}
        <a href={site} target="_blank" rel="noreferrer">
          {CONFIG.DOMAINE_OFFICIEL}
        </a>
        . Comparez-les aux valeurs ci-dessous.
      </p>

      <div className="carte">
        <h2>Valeurs publiées</h2>
        <dl>
          <dt>Adresse du contrat</dt>
          <dd><code>{CONFIG.adresse}</code></dd>
          <dt>Adresse de l'université</dt>
          <dd><code>{CONFIG.universite}</code></dd>
          <dt>Domaine officiel</dt>
          <dd>{CONFIG.DOMAINE_OFFICIEL}</dd>
          <dt>Transaction de déploiement</dt>
          <dd><code>{CONFIG.transactionDeploiement}</code></dd>
          <dt>Réseau</dt>
          <dd>chainId {CONFIG.chainId}, lu via {RPC_LECTURE}</dd>
        </dl>
      </div>

      <div className="carte">
        <h2>Lu dans le contrat</h2>
        {etat.chargement && <p>Lecture…</p>}
        {etat.erreur && <p className="texte-erreur">Lecture impossible : {etat.erreur}. Le nœud Ganache est-il lancé ?</p>}
        {etat.absent && (
          <div className="encadre erreur">
            Aucun contrat à l'adresse publiée sur ce réseau. Ne vous fiez à aucun verdict de cette page.
          </div>
        )}
        {etat.owner && (
          <>
            <ul className="controles">
              <Controle ok={etat.ownerOk} texte={<>owner() = <code>{etat.owner}</code></>} />
              <Controle ok={etat.nomOk} texte={<>nomEtablissement() = « {etat.nom} »</>} />
              <Controle
                ok={etat.txOk}
                texte={
                  etat.txOk
                    ? `La transaction de déploiement (bloc ${etat.txBloc}) a bien créé ce contrat`
                    : "La transaction de déploiement publiée n'a pas créé ce contrat"
                }
              />
            </ul>
            {etat.ownerOk && etat.nomOk && etat.txOk ? (
              <div className="encadre ok-doux">Le contrat correspond aux valeurs publiées par l'université.</div>
            ) : (
              <div className="encadre erreur">
                <strong>Attention :</strong>{" "}
                {!etat.ownerOk
                  ? "le propriétaire du contrat ne correspond pas à l'adresse publiée par l'université. "
                  : ""}
                Ce contrat n'est peut-être pas celui de l'université : ne vous fiez pas à ses verdicts.
              </div>
            )}
          </>
        )}
      </div>

      <div className="carte">
        <h2>Vérifier sans cette page</h2>
        <p>
          Cette page n'est qu'un confort. Avec n'importe quel outil (Remix, console ethers, explorateur de blocs), appelez{" "}
          <code>owner()</code> et <code>nomEtablissement()</code> à l'adresse publiée sur le site officiel : le résultat doit
          être le même.
        </p>
      </div>
    </section>
  );
}

function Controle({ ok, texte }) {
  return (
    <li className={ok ? "ok" : "ko"}>
      <span aria-hidden="true">{ok ? "✓" : "✗"}</span> {texte}
    </li>
  );
}
