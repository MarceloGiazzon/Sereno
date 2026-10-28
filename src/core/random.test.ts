import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cryptoRandom, randomString, seededRandom, shuffledIndices } from "./random";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("cryptoRandom.int", () => {
  it("int(1) devolve sempre 0", () => {
    for (let i = 0; i < 100; i++) expect(cryptoRandom.int(1)).toBe(0);
  });

  it("int(6) é uniforme: cada valor sai entre 800 e 1200 vezes em 6000", () => {
    const counts = new Array<number>(6).fill(0);
    for (let i = 0; i < 6000; i++) counts[cryptoRandom.int(6)]!++;
    for (const count of counts) {
      expect(count).toBeGreaterThanOrEqual(800);
      expect(count).toBeLessThanOrEqual(1200);
    }
  });

  it("lança RangeError para 0, negativos, fracionários e NaN", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => cryptoRandom.int(bad)).toThrow(RangeError);
    }
  });

  it("lança RangeError acima de 2^32 em vez de travar", () => {
    expect(() => cryptoRandom.int(2 ** 32 + 1)).toThrow(RangeError);
    expect(cryptoRandom.int(2 ** 32)).toBeLessThan(2 ** 32);
  });

  it("descarta valores que enviesariam o módulo", () => {
    // max = 3: limit = 4294967295, então 0xFFFFFFFF deve ser descartado.
    const draws = [0xffffffff, 0xffffffff, 7];
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation(((
      buf: Uint32Array,
    ) => {
      buf[0] = draws.shift()!;
      return buf;
    }) as typeof globalThis.crypto.getRandomValues);
    expect(cryptoRandom.int(3)).toBe(1); // 7 % 3
    expect(spy).toHaveBeenCalledTimes(3);
  });
});

describe("seededRandom", () => {
  const sequence = (seed: number) => {
    const rnd = seededRandom(seed);
    return Array.from({ length: 20 }, () => rnd.int(1000));
  };

  it("a mesma semente dá a mesma sequência", () => {
    expect(sequence(42)).toEqual(sequence(42));
  });

  it("sementes diferentes dão sequências diferentes", () => {
    expect(sequence(42)).not.toEqual(sequence(43));
  });

  it("respeita o intervalo [0, max)", () => {
    const rnd = seededRandom(7);
    for (let i = 0; i < 1000; i++) {
      const v = rnd.int(5);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(5);
    }
  });
});

describe("shuffledIndices", () => {
  it("shuffledIndices(10, seededRandom(1)) é uma permutação de 0..9", () => {
    const result = shuffledIndices(10, seededRandom(1));
    expect(result).toHaveLength(10);
    expect([...result].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("n = 0 e n = 1 não precisam de sorteio", () => {
    expect(shuffledIndices(0, seededRandom(1))).toEqual([]);
    expect(shuffledIndices(1, seededRandom(1))).toEqual([0]);
  });

  it("é determinística para a mesma semente", () => {
    expect(shuffledIndices(30, seededRandom(9))).toEqual(shuffledIndices(30, seededRandom(9)));
  });

  it("propriedade: é sempre uma permutação de 0..n-1", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200 }), fc.integer(), (n, seed) => {
        const result = shuffledIndices(n, seededRandom(seed));
        expect([...result].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      }),
      { numRuns: 300 },
    );
  });

  it("com a fonte criptográfica também devolve uma permutação", () => {
    const result = shuffledIndices(50, cryptoRandom);
    expect([...result].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i));
  });
});

describe("randomString", () => {
  it("tem o tamanho pedido e só usa o alfabeto base62", () => {
    const s = randomString(200, cryptoRandom);
    expect(s).toHaveLength(200);
    expect(s).toMatch(/^[0-9a-zA-Z]+$/);
  });

  it("respeita um alfabeto próprio", () => {
    const s = randomString(100, seededRandom(3), "abc");
    expect(s).toMatch(/^[abc]{100}$/);
  });

  it("tamanho 0 devolve texto vazio", () => {
    expect(randomString(0, cryptoRandom)).toBe("");
  });
});
