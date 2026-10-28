import type { PreparedNote } from "./prepare";

/** Curva de assentamento: as últimas palavras chegam mais perto do fim. */
export const REVEAL_EXPONENT = 1.35;

export function revealProgress(now: Date, revealStart: Date, releaseAt: Date): number {
  const total = releaseAt.getTime() - revealStart.getTime();
  if (now.getTime() >= releaseAt.getTime()) return 1;
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, (now.getTime() - revealStart.getTime()) / total));
}

/**
 * Menos palavras que isso não dá para embaralhar sem entregar o bilhete: com 1 palavra não há
 * o que trocar, e com 2 a garantia de "nunca na ordem certa" revela a ordem certa por eliminação.
 * Quem monta o que o ouvinte recebe só envia o `RevealPayload` se `canScramble(n)`.
 */
export const MIN_SCRAMBLE_WORDS = 3;

export function canScramble(n: number): boolean {
  return n >= MIN_SCRAMBLE_WORDS;
}

/** Quantas palavras estão assentadas. Antes de p = 1, nunca passa de n − 2. */
export function settledCount(n: number, progress: number): number {
  if (progress >= 1) return n;
  if (n < 2 || progress <= 0) return 0;
  return Math.min(n - 2, Math.floor(n * Math.pow(progress, REVEAL_EXPONENT)));
}

export interface RevealToken {
  id: string; // opaco
  t: string; // texto da palavra
  settled: boolean;
}

/** Palavras na ordem de exibição para um dado k. */
export function revealTokens(note: PreparedNote, k: number): RevealToken[] {
  const n = note.tokens.length;
  const settled = new Set(note.settleOrder.slice(0, k));
  const freePositions: number[] = [];
  for (let pos = 0; pos < n; pos++) if (!settled.has(pos)) freePositions.push(pos);

  const loose = note.initialOrder.filter((idx) => !settled.has(idx));
  const allRight = loose.length > 1 && loose.every((idx, j) => idx === freePositions[j]);
  if (allRight) loose.push(loose.shift()!); // rotação: nenhuma solta fica no lugar

  const out: RevealToken[] = [];
  let j = 0;
  for (let pos = 0; pos < n; pos++) {
    const idx = settled.has(pos) ? pos : loose[j++]!;
    out.push({ id: note.tokenIds[idx]!, t: note.tokens[idx]!, settled: settled.has(pos) });
  }
  return out;
}

/** Próximo instante em que k aumenta, ou null se já estiver completo. */
export function nextChangeAt(
  n: number,
  k: number,
  revealStart: Date,
  releaseAt: Date,
): Date | null {
  if (k >= n) return null;
  if (n < 2 || k >= n - 2) return releaseAt;
  const start = revealStart.getTime();
  const total = releaseAt.getTime() - start;
  const p = Math.pow((k + 1) / n, 1 / REVEAL_EXPONENT);
  let t = start + Math.ceil(p * total);
  // corrige arredondamento de ponto flutuante
  while (t < releaseAt.getTime() && settledCount(n, (t - start) / total) <= k) t += 1000;
  return new Date(Math.min(t, releaseAt.getTime()));
}

export interface RevealPayload {
  tokens: RevealToken[];
  settled: number;
  total: number;
  progress: number; // 0..1, arredondado a 3 casas
  nextChangeAt: string | null; // ISO
}

/** Tudo o que o cliente recebe sobre um bilhete em revelação. */
export function revealPayload(
  note: PreparedNote,
  now: Date,
  revealStart: Date,
  releaseAt: Date,
): RevealPayload {
  const progress = revealProgress(now, revealStart, releaseAt);
  const n = note.tokens.length;
  const k = settledCount(n, progress);
  const next = nextChangeAt(n, k, revealStart, releaseAt);
  return {
    tokens: revealTokens(note, k),
    settled: k,
    total: n,
    progress: Math.round(progress * 1000) / 1000,
    nextChangeAt: next ? next.toISOString() : null,
  };
}
