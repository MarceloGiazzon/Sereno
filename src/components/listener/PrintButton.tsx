"use client";

/** "Imprimir", no encarte: abre a impressão do navegador (que também salva em PDF). */
export function PrintButton({ label }: { label: string }) {
  return (
    <button className="btn btn--sm" type="button" onClick={() => window.print()}>
      {label}
    </button>
  );
}
