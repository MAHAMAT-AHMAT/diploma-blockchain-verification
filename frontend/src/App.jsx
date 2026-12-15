import { useEffect, useState } from "react";
import Verifier from "./pages/Verifier.jsx";
import Universite from "./pages/Universite.jsx";
import Confiance from "./pages/Confiance.jsx";
import { CONFIG, CHAIN_ID_ATTENDU } from "./reglages.js";

const PAGES = {
  verifier: { titre: "Vérifier un diplôme", composant: Verifier },
  universite: { titre: "Université", composant: Universite },
  confiance: { titre: "Confiance", composant: Confiance },
};

function pageCourante() {
  const p = window.location.hash.replace("#/", "");
  return PAGES[p] ? p : "verifier";
}

export default function App() {
  const [page, setPage] = useState(pageCourante);
  useEffect(() => {
    const f = () => setPage(pageCourante());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  const Page = PAGES[page].composant;

  return (
    <>
      <header className="entete">
        <div className="marque">
          <span className="logo" aria-hidden="true">◆</span>
          <div>
            <strong>DiploChain Mundiapolis</strong>
            <small>Vérification des diplômes sur blockchain</small>
          </div>
        </div>
        <nav>
          {Object.entries(PAGES).map(([cle, { titre }]) => (
            <a key={cle} href={`#/${cle}`} className={cle === page ? "actif" : ""}>
              {titre}
            </a>
          ))}
        </nav>
      </header>
      <main>
        {!CONFIG ? (
          <div className="encadre erreur">
            <strong>Contrat non configuré.</strong> Le fichier <code>src/config/contrat.json</code> est absent.
            Lancer <code>npx hardhat run scripts/deploy.js --network ganache</code> à la racine du projet, puis relancer
            l'interface.
          </div>
        ) : (
          <>
            {CONFIG.chainId !== CHAIN_ID_ATTENDU && (
              <div className="encadre alerte">
                Le contrat configuré a été déployé sur le réseau {CONFIG.chainId} ({CONFIG.reseau}), alors que l'interface lit
                le réseau {CHAIN_ID_ATTENDU}. Relancer <code>deploy.js --network ganache</code>.
              </div>
            )}
            <Page />
          </>
        )}
      </main>
      <footer>
        Seule l'empreinte SHA-256 des diplômes est inscrite sur la blockchain. Aucune donnée personnelle (loi 09-08).
      </footer>
    </>
  );
}
