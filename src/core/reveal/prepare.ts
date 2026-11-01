import { cryptoRandom, randomString, shuffledIndices, type RandomSource } from "../random";
import { planNote, type NoteMode } from "./mode";
import { needsRotation, showsAnswerEarly } from "./state";

export interface PreparedNote {
  mode: NoteMode;
  tokens: string[];
  initialOrder: number[];
  settleOrder: number[];
  tokenIds: string[];
  /** Modo `letters`: quantas letras tem cada palavra, para a tela agrupá-las. `null` nos outros. */
  groups: number[] | null;
}

const isIdentity = (a: number[]) => a.every((v, i) => v === i);

/** A ordem em que as peças assentam: as duas pontas (em ordem sorteada) e depois o meio, sorteado. */
function edgesFirst(n: number, rnd: RandomSource): number[] {
  if (n < 3) return shuffledIndices(n, rnd);
  const edges = shuffledIndices(2, rnd).map((i) => (i === 0 ? 0 : n - 1));
  const middle = shuffledIndices(n - 2, rnd).map((i) => i + 1);
  return [...edges, ...middle];
}

/** Sorteios de ordem até achar um que sirva (só falha com peças repetidas demais). */
const MAX_ATTEMPTS = 50;

/**
 * Chamar ao salvar o bilhete. O resultado vai para track_notes e NUNCA para o cliente.
 *
 * Peças repetidas (letras, ou palavras como em "la la na na") podem fazer um passo mostrar o texto
 * certo por acaso. Por isso o sorteio é conferido contra todos os passos antes da liberação
 * (`showsAnswerEarly`) e repetido; também é repetido o que precisaria girar as soltas em algum
 * passo (`needsRotation`, D-021). Se nenhum serve, o bilhete não se embaralha (`mode: "none"`).
 *
 * A primeira e a última peça assentam antes das outras: maiúscula no começo e pontuação no fim são
 * pistas, e assim nunca estão entre as soltas do fim (D-021).
 */
export function prepareNote(
  body: string,
  rnd: RandomSource = cryptoRandom,
  lang = "pt",
): PreparedNote {
  const plan = planNote(body, lang);
  const n = plan.tokens.length;

  const ids = () => {
    const seen = new Set<string>();
    return plan.tokens.map(() => {
      let id: string;
      do id = randomString(8, rnd);
      while (seen.has(id));
      seen.add(id);
      return id;
    });
  };

  let last: PreparedNote | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let initialOrder = shuffledIndices(n, rnd);
    for (let tries = 0; n >= 2 && isIdentity(initialOrder) && tries < 20; tries++) {
      initialOrder = shuffledIndices(n, rnd);
    }
    const settleOrder = edgesFirst(n, rnd);
    last = { ...plan, initialOrder, settleOrder, tokenIds: ids() };
    if (plan.mode === "none" || (!showsAnswerEarly(last) && !needsRotation(last))) return last;
  }
  // Nenhum sorteio escondeu a resposta: melhor não embaralhar do que entregá-la.
  return { ...last!, mode: "none", groups: null };
}
