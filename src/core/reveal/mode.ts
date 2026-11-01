import { tokenize } from "./tokenize";

/**
 * Como um bilhete se embaralha: por palavras (4 ou mais), por letras (menos de 4 palavras) ou de jeito
 * nenhum (curto demais, ou sem letras diferentes): então só aparece inteiro na liberação (D-003, D-019).
 */
export type NoteMode = "words" | "letters" | "none";

/**
 * Menos palavras que isto e o bilhete se embaralha por letras. Até a liberação ficam sempre 3 peças
 * soltas (`LOOSE_AT_END`, D-021), e é preciso ao menos 2 assentando antes para a revelação andar.
 */
export const MIN_SCRAMBLE_WORDS = 5;

/** Menos letras que isto não dá para embaralhar sem entregar o bilhete (a mesma conta das palavras). */
export const MIN_SCRAMBLE_LETTERS = 5;

/** O que se embaralha num bilhete: as peças, na ordem certa, e como a tela as agrupa. */
export interface NotePlan {
  mode: NoteMode;
  /** As palavras (modo `words`), as letras (`letters`) ou as palavras de novo (`none`, sem uso). */
  tokens: string[];
  /** Modo `letters`: quantas letras tem cada palavra; nos outros, `null`. */
  groups: number[] | null;
}

/**
 * As letras do bilhete (cada caractere que não é espaço, com o acento junto da letra) e quantas tem
 * cada palavra. Todo `\s` conta como espaço, como em `tokenize` (D-011).
 */
export function splitLetters(body: string, lang = "pt"): { letters: string[]; groups: number[] } {
  const segmenter = new Intl.Segmenter(lang, { granularity: "grapheme" });
  const letters: string[] = [];
  const groups: number[] = [];
  for (const word of body.split(/\s+/)) {
    if (word === "") continue;
    const own = Array.from(segmenter.segment(word), (part) => part.segment);
    letters.push(...own);
    groups.push(own.length);
  }
  return { letters, groups };
}

/** Peças diferentes entre si: com todas iguais, embaralhar não muda o que se vê. */
const hasVariety = (tokens: string[]) => new Set(tokens).size >= 2;

/** Decide o modo do bilhete, sem sorteio: é o que o editor usa para avisar, e o que `prepareNote` parte. */
export function planNote(body: string, lang = "pt"): NotePlan {
  const words = tokenize(body, lang);
  if (words.length >= MIN_SCRAMBLE_WORDS) {
    return hasVariety(words)
      ? { mode: "words", tokens: words, groups: null }
      : { mode: "none", tokens: words, groups: null };
  }
  const { letters, groups } = splitLetters(body, lang);
  if (letters.length >= MIN_SCRAMBLE_LETTERS && hasVariety(letters)) {
    return { mode: "letters", tokens: letters, groups };
  }
  return { mode: "none", tokens: words, groups: null };
}
