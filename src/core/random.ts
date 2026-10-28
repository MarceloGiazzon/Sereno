export interface RandomSource {
  /** Inteiro uniforme em [0, maxExclusive). */
  int(maxExclusive: number): number;
}

const UINT32_RANGE = 0x1_0000_0000;

/** Fonte criptográfica (Node 24 e navegadores expõem globalThis.crypto). */
export const cryptoRandom: RandomSource = {
  int(maxExclusive) {
    // Acima de 2^32 o `limit` seria 0 e o laço abaixo nunca terminaria.
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > UINT32_RANGE) {
      throw new RangeError("maxExclusive inválido");
    }
    const limit = Math.floor(UINT32_RANGE / maxExclusive) * maxExclusive; // evita viés do módulo
    const buf = new Uint32Array(1);
    let x: number;
    do {
      globalThis.crypto.getRandomValues(buf);
      x = buf[0]!;
    } while (x >= limit);
    return x % maxExclusive;
  },
};

/** Fonte determinística (mulberry32). SOMENTE para testes. */
export function seededRandom(seed: number): RandomSource {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (max) => Math.floor(next() * max) };
}

/** Fisher–Yates sobre [0..n-1]. */
export function shuffledIndices(n: number, rnd: RandomSource): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = rnd.int(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function randomString(length: number, rnd: RandomSource, alphabet = BASE62): string {
  let s = "";
  for (let i = 0; i < length; i++) s += alphabet[rnd.int(alphabet.length)];
  return s;
}
