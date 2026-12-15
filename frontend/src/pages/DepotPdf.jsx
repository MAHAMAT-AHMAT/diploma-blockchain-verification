import { useRef, useState } from "react";

/** Zone de dépôt de fichiers PDF (glisser-déposer ou clic). */
export default function DepotPdf({ multiple = false, onFichiers, texte }) {
  const input = useRef(null);
  const [survol, setSurvol] = useState(false);

  const prendre = (liste) => {
    const pdfs = [...liste].filter((f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
    if (pdfs.length) onFichiers(multiple ? pdfs : [pdfs[0]]);
  };

  return (
    <div
      className={`depot ${survol ? "survol" : ""}`}
      onClick={() => input.current.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setSurvol(true);
      }}
      onDragLeave={() => setSurvol(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSurvol(false);
        prendre(e.dataTransfer.files);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current.click()}
    >
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple={multiple}
        hidden
        onChange={(e) => {
          prendre(e.target.files);
          e.target.value = "";
        }}
      />
      <span>{texte || (multiple ? "Déposer les PDF ici, ou cliquer pour choisir" : "Déposer le PDF ici, ou cliquer pour choisir")}</span>
      <small>Le fichier reste sur ce poste : seule son empreinte est calculée.</small>
    </div>
  );
}
