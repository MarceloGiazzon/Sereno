// A cifra (ChordPro) do ouvinte, sem React: lê o texto, transpõe e devolve linhas simples para a tela
// desenhar como elementos. O `chordsheetjs` é grande, então só `ChordsView` o importa, e só quando a
// aba "Cifra" abre (import dinâmico).

import { Chord, ChordLyricsPair, ChordProParser, Tag, type Song } from "chordsheetjs";
import { clampSemitones } from "./transpose";

export interface ChordSegment {
  /** Vazio quando o trecho de letra não tem acorde sobre ele. */
  chord: string;
  text: string;
}

export type ChordLine =
  | { kind: "pairs"; segments: ChordSegment[] }
  | { kind: "comment"; text: string }
  | { kind: "blank" };

/** Uma cifra lida; `null` no lugar dela quer dizer "mostre o texto puro". */
export interface ChordSheet {
  song: Song;
}

/**
 * Lê o texto como ChordPro. Devolve `null` (texto puro) quando o ChordPro é inválido, por exemplo um
 * colchete que não fecha, ou quando não há nenhum acorde nele: então transpor não teria o que mudar.
 */
export function parseChordSheet(body: string): ChordSheet | null {
  let song: Song;
  try {
    song = new ChordProParser().parse(body);
  } catch {
    return null;
  }
  const hasChord = song.lines.some((line) =>
    line.items.some((item) => item instanceof ChordLyricsPair && item.chords.trim() !== ""),
  );
  return hasChord ? { song } : null;
}

/**
 * Um acorde `semitones` acima ou abaixo. A transposição da biblioteca deixa escritas como "Fb" e "B#"
 * (Si♭ seis semitons abaixo, Lá♯ dois acima), então a nota é normalizada ("E", "C"); o sufixo não
 * (`Cmaj7` continua `maj7`, como o autor escreveu). O que a biblioteca não lê como acorde de letra ou
 * de solfejo (`N.C.`, `*`, graus como `1`) volta igual.
 */
function transposeChord(symbol: string, semitones: number): string {
  try {
    const chord = Chord.parse(symbol);
    if (!chord || !(chord.isChordSymbol() || chord.isChordSolfege())) return symbol;
    return chord.transpose(semitones).normalize(null, { normalizeSuffix: false }).toString();
  } catch {
    return symbol;
  }
}

/**
 * As linhas da cifra transposta em `semitones`. Só a letra, os acordes e o comentário `{comment: ...}`
 * aparecem; as outras diretivas (título, tom, início de refrão) não.
 */
export function chordLines(sheet: ChordSheet, semitones: number): ChordLine[] {
  const shift = clampSemitones(semitones);
  const lines: ChordLine[] = [];
  for (const line of sheet.song.lines) {
    const segments: ChordSegment[] = [];
    let comment = "";
    for (const item of line.items) {
      if (item instanceof ChordLyricsPair) {
        const symbol = item.chords.trim();
        segments.push({
          chord: shift === 0 || symbol === "" ? symbol : transposeChord(symbol, shift),
          text: item.lyrics ?? "",
        });
      } else if (item instanceof Tag && item.name === "comment") {
        comment = item.value;
      }
    }
    if (segments.length > 0) lines.push({ kind: "pairs", segments });
    else if (comment !== "") lines.push({ kind: "comment", text: comment });
    else if (line.items.length === 0) lines.push({ kind: "blank" });
  }
  return lines;
}
