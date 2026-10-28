import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../random";
import { prepareNote, type PreparedNote } from "./prepare";
import {
  MIN_SCRAMBLE_WORDS,
  canScramble,
  nextChangeAt,
  revealPayload,
  revealProgress,
  revealTokens,
  settledCount,
} from "./state";

const HOUR = 3_600_000;
const REVEAL_START = new Date("2026-12-01T00:00:00.000Z");
const RELEASE_AT = new Date(REVEAL_START.getTime() + 24 * HOUR);

const isIdentity = (a: number[]) => a.every((v, i) => v === i);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Índices (posição final) das palavras na ordem em que são exibidas. */
function displayedIndices(note: PreparedNote, k: number): number[] {
  return revealTokens(note, k).map((token) => note.tokenIds.indexOf(token.id));
}

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  return permutations(n - 1).flatMap((p) =>
    range(n).map((at) => [...p.slice(0, at), n - 1, ...p.slice(at)]),
  );
}

function handMadeNote(initialOrder: number[], settleOrder: number[]): PreparedNote {
  const n = initialOrder.length;
  return {
    tokens: range(n).map((i) => `w${i}`),
    tokenIds: range(n).map((i) => `id${i}`),
    initialOrder,
    settleOrder,
  };
}

// Texto com 2 a 80 palavras, como em 08-testes.md.
const noteText = fc
  .array(fc.stringMatching(/^[a-z]{1,8}$/), { minLength: 2, maxLength: 80 })
  .map((words) => words.join(" "));
const seed = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const progressBelowOne = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });
const windowMs = fc.integer({ min: 60_000, max: 86_400_000 });
const runs = { numRuns: 300 };

describe("settledCount", () => {
  it.each([
    [10, 0, 0],
    [10, 0.5, 3], // floor(10 × 0.5^1.35)
    [10, 0.999999, 8], // limite n − 2
    [10, 1, 10],
    [1, 0.9, 0],
    [2, 0.9, 0],
    [0, 0.5, 0],
    [10, -0.5, 0],
  ])("settledCount(%d, %d) = %d", (n, progress, expected) => {
    expect(settledCount(n, progress)).toBe(expected);
  });
});

describe("canScramble", () => {
  it("só embaralha a partir de 3 palavras", () => {
    expect(MIN_SCRAMBLE_WORDS).toBe(3);
    expect([0, 1, 2, 3, 4, 60].map(canScramble)).toEqual([false, false, false, true, true, true]);
  });

  it("com 2 palavras, a ordem mostrada entrega a certa: é sempre a invertida", () => {
    // É a razão do limite: o motor nunca mostra a ordem certa, e só há uma outra com 2 palavras.
    for (let seed = 1; seed <= 50; seed++) {
      const note = prepareNote("um dois", seededRandom(seed));
      expect(displayedIndices(note, 0)).toEqual([1, 0]);
    }
  });
});

describe("revealProgress", () => {
  const at = (ms: number) => new Date(REVEAL_START.getTime() + ms);

  it("vai de 0 a 1 ao longo da janela", () => {
    expect(revealProgress(at(-HOUR), REVEAL_START, RELEASE_AT)).toBe(0);
    expect(revealProgress(REVEAL_START, REVEAL_START, RELEASE_AT)).toBe(0);
    expect(revealProgress(at(12 * HOUR), REVEAL_START, RELEASE_AT)).toBe(0.5);
    expect(revealProgress(RELEASE_AT, REVEAL_START, RELEASE_AT)).toBe(1);
    expect(revealProgress(at(30 * HOUR), REVEAL_START, RELEASE_AT)).toBe(1);
  });

  it("janela vazia ou invertida vale 1", () => {
    expect(revealProgress(REVEAL_START, REVEAL_START, REVEAL_START)).toBe(1);
    expect(revealProgress(REVEAL_START, RELEASE_AT, REVEAL_START)).toBe(1);
  });
});

describe("nextChangeAt", () => {
  it("devolve null quando já está completo", () => {
    expect(nextChangeAt(10, 10, REVEAL_START, RELEASE_AT)).toBeNull();
    expect(nextChangeAt(0, 0, REVEAL_START, RELEASE_AT)).toBeNull();
  });

  it("nas duas últimas soltas, o próximo passo é a liberação", () => {
    expect(nextChangeAt(10, 8, REVEAL_START, RELEASE_AT)).toBe(RELEASE_AT);
    expect(nextChangeAt(10, 9, REVEAL_START, RELEASE_AT)).toBe(RELEASE_AT);
    expect(nextChangeAt(2, 0, REVEAL_START, RELEASE_AT)).toBe(RELEASE_AT);
    expect(nextChangeAt(1, 0, REVEAL_START, RELEASE_AT)).toBe(RELEASE_AT);
  });

  it("acerta o instante em que k passa de 0 para 1", () => {
    const next = nextChangeAt(10, 0, REVEAL_START, RELEASE_AT)!;
    const total = RELEASE_AT.getTime() - REVEAL_START.getTime();
    const progressAt = (ms: number) => (ms - REVEAL_START.getTime()) / total;
    expect(settledCount(10, progressAt(next.getTime()))).toBe(1);
    expect(settledCount(10, progressAt(next.getTime() - 1))).toBe(0);
  });
});

describe("prepareNote", () => {
  it('"a b c d e": ordem inicial fora da identidade e 5 IDs distintos de 8 caracteres', () => {
    const note = prepareNote("a b c d e", seededRandom(1));
    expect(note.tokens).toEqual(["a", "b", "c", "d", "e"]);
    expect(isIdentity(note.initialOrder)).toBe(false);
    expect(new Set(note.tokenIds).size).toBe(5);
    for (const id of note.tokenIds) expect(id).toMatch(/^[0-9a-zA-Z]{8}$/);
  });

  it("initialOrder e settleOrder são permutações de 0..n-1", () => {
    const note = prepareNote("um dois três quatro cinco seis", seededRandom(5));
    expect([...note.initialOrder].sort((a, b) => a - b)).toEqual(range(6));
    expect([...note.settleOrder].sort((a, b) => a - b)).toEqual(range(6));
  });

  it("funciona com a fonte criptográfica padrão e com texto vazio", () => {
    expect(prepareNote("um dois três").tokens).toEqual(["um", "dois", "três"]);
    expect(prepareNote("")).toEqual({
      tokens: [],
      initialOrder: [],
      settleOrder: [],
      tokenIds: [],
    });
  });

  it("nunca deixa a ordem inicial na identidade para 2 ou mais palavras", () => {
    fc.assert(
      fc.property(noteText, seed, (text, s) => {
        expect(isIdentity(prepareNote(text, seededRandom(s)).initialOrder)).toBe(false);
      }),
      runs,
    );
  });
});

describe("revealPayload", () => {
  const note = prepareNote("quem canta seus males espanta", seededRandom(7));

  it("na liberação: tudo assentado, na ordem original, sem próximo passo", () => {
    const payload = revealPayload(note, RELEASE_AT, REVEAL_START, RELEASE_AT);
    expect(payload.tokens.every((token) => token.settled)).toBe(true);
    expect(payload.tokens.map((token) => token.t)).toEqual(note.tokens);
    expect(payload.tokens.map((token) => token.id)).toEqual(note.tokenIds);
    expect(payload).toMatchObject({ settled: 5, total: 5, progress: 1, nextChangeAt: null });
  });

  it("no início da janela: nada assentado, na ordem inicial", () => {
    const payload = revealPayload(note, REVEAL_START, REVEAL_START, RELEASE_AT);
    expect(payload.settled).toBe(0);
    expect(payload.progress).toBe(0);
    expect(payload.tokens.every((token) => !token.settled)).toBe(true);
    expect(payload.tokens.map((token) => token.id)).toEqual(
      note.initialOrder.map((i) => note.tokenIds[i]),
    );
  });

  it("no meio: progress arredondado a 3 casas e próximo passo no futuro", () => {
    const now = new Date(REVEAL_START.getTime() + 7 * HOUR + 123_456);
    const payload = revealPayload(note, now, REVEAL_START, RELEASE_AT);
    expect(payload.progress).toBe(Math.round(payload.progress * 1000) / 1000);
    expect(new Date(payload.nextChangeAt!).getTime()).toBeGreaterThan(now.getTime());
    expect(new Date(payload.nextChangeAt!).getTime()).toBeLessThanOrEqual(RELEASE_AT.getTime());
  });

  it("um milissegundo antes da liberação o texto ainda não está completo", () => {
    const now = new Date(RELEASE_AT.getTime() - 1);
    const payload = revealPayload(note, now, REVEAL_START, RELEASE_AT);
    expect(payload.tokens.map((token) => token.t)).not.toEqual(note.tokens);
    expect(payload.nextChangeAt).toBe(RELEASE_AT.toISOString());
  });

  it("bilhete vazio não quebra", () => {
    const empty = prepareNote("");
    const payload = revealPayload(empty, REVEAL_START, REVEAL_START, RELEASE_AT);
    expect(payload).toMatchObject({ tokens: [], settled: 0, total: 0, nextChangeAt: null });
  });
});

describe("revealTokens: rotação das palavras soltas", () => {
  it("se todas as soltas caíssem no lugar, a ordem é rotacionada", () => {
    // ordem inicial = identidade: sem a rotação, o texto sairia completo em k = 0.
    const note = handMadeNote([0, 1, 2, 3], [0, 1, 2, 3]);
    expect(displayedIndices(note, 0)).toEqual([1, 2, 3, 0]);
    expect(displayedIndices(note, 2)).toEqual([0, 1, 3, 2]);
  });

  it("não rotaciona quando pelo menos uma solta já está fora do lugar", () => {
    const note = handMadeNote([2, 0, 1, 3], [3, 1, 0, 2]);
    expect(displayedIndices(note, 0)).toEqual([2, 0, 1, 3]);
  });
});

describe("revealTokens: invariante exaustivo para 2 a 5 palavras", () => {
  it.each([2, 3, 4, 5])(
    "n = %d: toda ordem inicial, toda ordem de assentamento, todo k ≤ n − 2",
    (n) => {
      const orders = permutations(n);
      expect(orders).toHaveLength(range(n).reduce((product, i) => product * (i + 1), 1)); // n!
      expect(new Set(orders.map((order) => order.join(","))).size).toBe(orders.length);
      // Sem `expect` dentro dos laços (são dezenas de milhares de combinações):
      // as violações vão para a lista e a asserção é uma só, no fim.
      const violations: string[] = [];
      for (const initialOrder of orders) {
        for (const settleOrder of orders) {
          const note = handMadeNote(initialOrder, settleOrder);
          for (let k = 0; k <= n - 2; k++) {
            const where = `initial=${initialOrder} settle=${settleOrder} k=${k}`;
            const tokens = revealTokens(note, k);
            const shown = tokens.map((token) => note.tokenIds.indexOf(token.id));
            // nunca completo
            if (isIdentity(shown)) violations.push(`completo: ${where}`);
            // todas as palavras, uma vez cada
            if (new Set(shown).size !== n || shown.includes(-1)) {
              violations.push(`ids repetidos ou ausentes: ${where}`);
            }
            // exatamente k assentadas, e cada uma no lugar certo
            const settled = new Set(settleOrder.slice(0, k));
            if (tokens.filter((token) => token.settled).length !== k) {
              violations.push(`quantidade de assentadas: ${where}`);
            }
            tokens.forEach((token, pos) => {
              if (token.settled && !(settled.has(pos) && shown[pos] === pos)) {
                violations.push(`assentada fora do lugar (pos ${pos}): ${where}`);
              }
            });
          }
        }
      }
      expect(violations.slice(0, 5)).toEqual([]);
    },
  );
});

describe("propriedades do motor de revelação", () => {
  it("1. devolve todos os IDs, cada um uma vez", () => {
    fc.assert(
      fc.property(noteText, seed, progressBelowOne, (text, s, p) => {
        const note = prepareNote(text, seededRandom(s));
        const k = settledCount(note.tokens.length, p);
        const ids = revealTokens(note, k).map((token) => token.id);
        expect([...ids].sort()).toEqual([...note.tokenIds].sort());
      }),
      runs,
    );
  });

  it("2. toda palavra settled: true está na sua posição final", () => {
    fc.assert(
      fc.property(noteText, seed, progressBelowOne, (text, s, p) => {
        const note = prepareNote(text, seededRandom(s));
        const k = settledCount(note.tokens.length, p);
        const tokens = revealTokens(note, k);
        expect(tokens.filter((token) => token.settled)).toHaveLength(k);
        tokens.forEach((token, pos) => {
          if (token.settled) {
            expect(token.id).toBe(note.tokenIds[pos]);
            expect(token.t).toBe(note.tokens[pos]);
          }
        });
      }),
      runs,
    );
  });

  it("3. a sequência exibida não é a identidade antes de p = 1", () => {
    fc.assert(
      fc.property(noteText, seed, progressBelowOne, (text, s, p) => {
        const note = prepareNote(text, seededRandom(s));
        const k = settledCount(note.tokens.length, p);
        expect(isIdentity(displayedIndices(note, k))).toBe(false);
      }),
      runs,
    );
  });

  it("4. settledCount é monotônico em p", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 120 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (n, a, b) => {
          const [p1, p2] = a <= b ? [a, b] : [b, a];
          expect(settledCount(n, p1)).toBeLessThanOrEqual(settledCount(n, p2));
        },
      ),
      runs,
    );
  });

  it("5. nextChangeAt está no futuro e k realmente aumenta nele (ou é a liberação)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 80 }), windowMs, progressBelowOne, (n, total, p) => {
        const releaseAt = new Date(REVEAL_START.getTime() + total);
        const now = new Date(REVEAL_START.getTime() + Math.floor(p * total));
        const k = settledCount(n, revealProgress(now, REVEAL_START, releaseAt));
        const next = nextChangeAt(n, k, REVEAL_START, releaseAt);
        expect(next).not.toBeNull();
        expect(next!.getTime()).toBeGreaterThan(now.getTime());
        expect(next!.getTime()).toBeLessThanOrEqual(releaseAt.getTime());
        if (next!.getTime() !== releaseAt.getTime()) {
          const progressAtNext = revealProgress(next!, REVEAL_START, releaseAt);
          expect(settledCount(n, progressAtNext)).toBeGreaterThan(k);
        }
      }),
      runs,
    );
  });

  it("6. os IDs não são derivados do índice: sementes diferentes dão IDs diferentes", () => {
    fc.assert(
      fc.property(noteText, fc.uniqueArray(seed, { minLength: 2, maxLength: 2 }), (text, seeds) => {
        const [a, b] = seeds as [number, number];
        expect(prepareNote(text, seededRandom(a)).tokenIds).not.toEqual(
          prepareNote(text, seededRandom(b)).tokenIds,
        );
      }),
      runs,
    );
  });

  it("6b. ordenar as palavras por ID não reproduz o texto (50 sementes, no máximo 1 acerto)", () => {
    const text = "uma frase com doze palavras para conferir que o id é opaco de verdade";
    let reproduced = 0;
    for (let s = 1; s <= 50; s++) {
      const note = prepareNote(text, seededRandom(s));
      const byId = range(note.tokens.length).sort((a, b) =>
        note.tokenIds[a]!.localeCompare(note.tokenIds[b]!),
      );
      if (isIdentity(byId)) reproduced++;
    }
    expect(reproduced).toBeLessThanOrEqual(1);
  });

  it("7. com janelas curtas (demo de 5 minutos) o payload segue válido do início ao fim", () => {
    fc.assert(
      fc.property(noteText, seed, windowMs, progressBelowOne, (text, s, total, p) => {
        const releaseAt = new Date(REVEAL_START.getTime() + total);
        const now = new Date(REVEAL_START.getTime() + Math.floor(p * total));
        const note = prepareNote(text, seededRandom(s));
        const payload = revealPayload(note, now, REVEAL_START, releaseAt);
        expect(payload.total).toBe(note.tokens.length);
        expect(payload.settled).toBeLessThanOrEqual(payload.total - 2);
        expect(payload.progress).toBeGreaterThanOrEqual(0);
        expect(payload.progress).toBeLessThan(1 + 1e-9);
        expect(new Date(payload.nextChangeAt!).getTime()).toBeGreaterThan(now.getTime());
      }),
      runs,
    );
  });
});
