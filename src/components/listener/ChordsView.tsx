"use client";

import { useEffect, useMemo, useState } from "react";
import { stackGap } from "../shared/css";
import { clampSemitones, MAX_SEMITONES, MIN_SEMITONES, shiftLabel } from "./transpose";

export interface ChordsLabels {
  transpose: string;
  down: string;
  up: string;
  reset: string;
  /** "Tom original" quando não há transposição. */
  original: string;
  /** Com `{n}` no lugar do número com sinal ("{n} semitons"); texto, porque o servidor não manda função. */
  shifted: string;
  /** O singular ("+1 semitom"): usado quando o deslocamento é de um só semitom. */
  shiftedOne: string;
}

/**
 * A cifra em ChordPro com os acordes sobre as sílabas, e botões para transpor de −6 a +6 semitons.
 * Tudo vira elemento React (nada de `innerHTML`). O texto puro aparece enquanto a biblioteca
 * carrega e quando o ChordPro é inválido ou não tem acordes.
 *
 * `chordsheetjs` é grande: o `import()` abaixo faz dele um pedaço à parte, baixado só quando alguém
 * abre uma cifra.
 */
export function ChordsView({ body, labels }: { body: string; labels: ChordsLabels }) {
  const [chords, setChords] = useState<typeof import("./chords") | null>(null);
  const [semitones, setSemitones] = useState(0);

  useEffect(() => {
    let current = true;
    import("./chords").then(
      (module) => {
        if (current) setChords(module);
      },
      () => {
        // Sem rede para baixar o pedaço: fica o texto puro.
      },
    );
    return () => {
      current = false;
    };
  }, []);

  const sheet = useMemo(() => chords?.parseChordSheet(body) ?? null, [chords, body]);

  if (!chords || !sheet) {
    return <p className="lyrics">{body}</p>;
  }

  const shift = clampSemitones(semitones);
  const change = (by: number) => setSemitones(clampSemitones(shift + by));

  return (
    <div className="stack" style={stackGap(3)}>
      <div className="transpose" role="group" aria-label={labels.transpose}>
        <span className="transpose__label" aria-hidden="true">
          {labels.transpose}
        </span>
        <button
          type="button"
          className="btn btn--sm transpose__step"
          aria-label={labels.down}
          disabled={shift <= MIN_SEMITONES}
          onClick={() => change(-1)}
        >
          −
        </button>
        <output className="transpose__value" aria-live="polite">
          {shiftLabel(shift, labels)}
        </output>
        <button
          type="button"
          className="btn btn--sm transpose__step"
          aria-label={labels.up}
          disabled={shift >= MAX_SEMITONES}
          onClick={() => change(1)}
        >
          +
        </button>
        {shift !== 0 ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSemitones(0)}>
            {labels.reset}
          </button>
        ) : null}
      </div>
      <div className="chords">
        {chords.chordLines(sheet, shift).map((line, i) =>
          line.kind === "blank" ? (
            <div key={i} className="chords__line chords__line--blank" aria-hidden="true" />
          ) : line.kind === "comment" ? (
            <p key={i} className="chords__comment">
              {line.text}
            </p>
          ) : (
            <div key={i} className="chords__line">
              {line.segments.map((segment, j) => (
                <span key={j} className="chords__pair">
                  <span className="chords__chord" aria-hidden={segment.chord === "" || undefined}>
                    {segment.chord || " "}
                  </span>
                  <span className="chords__text">{segment.text || " "}</span>
                </span>
              ))}
            </div>
          ),
        )}
      </div>
    </div>
  );
}
