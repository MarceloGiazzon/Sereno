import { cryptoRandom, randomString, shuffledIndices, type RandomSource } from "../random";
import { tokenize } from "./tokenize";

export interface PreparedNote {
  tokens: string[];
  initialOrder: number[];
  settleOrder: number[];
  tokenIds: string[];
}

const isIdentity = (a: number[]) => a.every((v, i) => v === i);

/** Chamar ao salvar o bilhete. O resultado vai para track_notes e NUNCA para o cliente. */
export function prepareNote(
  body: string,
  rnd: RandomSource = cryptoRandom,
  lang = "pt",
): PreparedNote {
  const tokens = tokenize(body, lang);
  const n = tokens.length;

  let initialOrder = shuffledIndices(n, rnd);
  for (let tries = 0; n >= 2 && isIdentity(initialOrder) && tries < 20; tries++) {
    initialOrder = shuffledIndices(n, rnd);
  }
  const settleOrder = shuffledIndices(n, rnd);

  const seen = new Set<string>();
  const tokenIds = tokens.map(() => {
    let id: string;
    do id = randomString(8, rnd);
    while (seen.has(id));
    seen.add(id);
    return id;
  });

  return { tokens, initialOrder, settleOrder, tokenIds };
}
