import { MIN_SCRAMBLE_LETTERS, MIN_SCRAMBLE_WORDS } from "./mode";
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
 * O bilhete se embaralha? Só com o modo `words` ou `letters` e peças suficientes (D-003, D-019); senão
 * ele só aparece na liberação. Quem monta o que o ouvinte recebe só envia o `RevealPayload` se sim.
 * O número mínimo conferido aqui também vale para linhas gravadas antes de o mínimo subir.
 */
export function canScramble(note: Pick<PreparedNote, "mode" | "tokens">): boolean {
  if (note.mode === "none") return false;
  const min = note.mode === "letters" ? MIN_SCRAMBLE_LETTERS : MIN_SCRAMBLE_WORDS;
  return note.tokens.length >= min;
}

/**
 * Algum passo antes da liberação (k de 0 a n − 2) mostra o bilhete na ordem certa? Com peças iguais
 * (letras repetidas) isso pode acontecer sem que nenhuma peça esteja no lugar dela.
 */
export function showsAnswerEarly(note: PreparedNote): boolean {
  const n = note.tokens.length;
  for (let k = 0; k <= Math.max(0, n - 2); k++) {
    const shown = revealTokens(note, k);
    if (shown.every((token, i) => token.t === note.tokens[i])) return true;
  }
  return false;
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
  /** Modo letras: quantas letras tem cada palavra, para a tela agrupá-las. `null` no modo palavras. */
  groups: number[] | null;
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
    groups: note.groups,
    settled: k,
    total: n,
    progress: Math.round(progress * 1000) / 1000,
    nextChangeAt: next ? next.toISOString() : null,
  };
}
