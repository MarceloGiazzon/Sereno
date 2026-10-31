import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../random";
import { prepareNote, type PreparedNote } from "./prepare";
import { MIN_SCRAMBLE_LETTERS, MIN_SCRAMBLE_WORDS, planNote, splitLetters } from "./mode";
import {
  canScramble,
  nextChangeAt,
  revealPayload,
  revealProgress,
  revealTokens,
  settledCount,
  showsAnswerEarly,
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
    mode: "words",
    groups: null,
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
  const words = (n: number) => ({ mode: "words" as const, tokens: range(n).map(String) });
  const letters = (n: number) => ({ mode: "letters" as const, tokens: range(n).map(String) });

  it("por palavras só a partir de 4; por letras, só a partir de 4 letras (D-003, D-019)", () => {
    expect(MIN_SCRAMBLE_WORDS).toBe(4);
    expect(MIN_SCRAMBLE_LETTERS).toBe(4);
    expect([0, 1, 2, 3, 4, 60].map((n) => canScramble(words(n)))).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
    expect([0, 1, 2, 3, 4, 60].map((n) => canScramble(letters(n)))).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
  });

  it("o modo none nunca embaralha, com quantas peças tiver", () => {
    expect(canScramble({ mode: "none", tokens: range(50).map(String) })).toBe(false);
  });

  it("linha de antes do modo letras (words com 3 palavras) não se embaralha mais", () => {
    expect(canScramble(words(3))).toBe(false);
  });

  it("com 2 peças a ordem mostrada entrega a certa: é sempre a invertida (por isso o mínimo)", () => {
    // O motor nunca mostra a ordem certa, e só há uma outra ordem com 2 peças.
    for (const settle of [
      [0, 1],
      [1, 0],
    ]) {
      expect(displayedIndices(handMadeNote([1, 0], settle), 0)).toEqual([1, 0]);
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
    expect(prepareNote("um dois três quatro").tokens).toEqual(["um", "dois", "três", "quatro"]);
    expect(prepareNote("")).toEqual({
      mode: "none",
      tokens: [],
      initialOrder: [],
      settleOrder: [],
      tokenIds: [],
      groups: null,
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

describe("planNote: o modo de cada bilhete (D-003, D-019)", () => {
  it("4 palavras ou mais, com variedade: por palavras", () => {
    const plan = planNote("Que dezembro comece devagar");
    expect(plan).toEqual({
      mode: "words",
      tokens: ["Que", "dezembro", "comece", "devagar"],
      groups: null,
    });
  });

  it("de 1 a 3 palavras: por letras, com o tamanho de cada palavra", () => {
    expect(planNote("Boa viagem")).toEqual({
      mode: "letters",
      tokens: ["B", "o", "a", "v", "i", "a", "g", "e", "m"],
      groups: [3, 6],
    });
    expect(planNote("Saudade.").mode).toBe("letters");
    expect(planNote("Boa viagem, amiga").groups).toEqual([3, 7, 5]);
  });

  it("o acento fica junto da letra, e o emoji é uma letra só", () => {
    expect(planNote("Coração 💛").tokens).toEqual(["C", "o", "r", "a", "ç", "ã", "o", "💛"]);
    // acento decomposto (e + U+0301): continua uma letra
    expect(planNote("cafe\u0301 ok").groups).toEqual([4, 2]);
  });

  it("quebras de linha e espaços estranhos separam palavras, sem virar letra", () => {
    const plan = planNote("  uma\n\nfrase\u202fcurta  ");
    expect(plan.groups).toEqual([3, 5, 5]);
    expect(plan.tokens.some((t) => /\s/.test(t))).toBe(false);
  });

  it("curto demais ou sem variedade: nada (só aparece na liberação)", () => {
    for (const text of ["", "   ", "Oi", "Sim", "Oi!", "aaaa", "a a a a a", "la la la la"]) {
      expect(planNote(text).mode, JSON.stringify(text)).toBe("none");
    }
    expect(planNote("Oi!!").mode).toBe("letters"); // 4 caracteres, 2 diferentes
    expect(planNote("aaab").mode).toBe("letters");
  });

  it("splitLetters e tokenize não discordam do que é espaço", () => {
    const { letters, groups } = splitLetters("a\u00a0b\tc\ufeffd");
    expect(letters).toEqual(["a", "b", "c", "d"]);
    expect(groups).toEqual([1, 1, 1, 1]);
  });
});

describe("prepareNote por letras", () => {
  it("guarda as letras, o tamanho das palavras e uma ordem de cada tipo válida", () => {
    const note = prepareNote("Boa noite", seededRandom(3));
    expect(note.mode).toBe("letters");
    expect(note.tokens.join("")).toBe("Boanoite");
    expect(note.groups).toEqual([3, 5]);
    expect([...note.initialOrder].sort((a, b) => a - b)).toEqual(range(8));
    expect([...note.settleOrder].sort((a, b) => a - b)).toEqual(range(8));
    expect(new Set(note.tokenIds).size).toBe(8);
  });

  it("bilhete curto demais vira none, e não leva grupos", () => {
    const note = prepareNote("Oi", seededRandom(1));
    expect(note.mode).toBe("none");
    expect(note.groups).toBeNull();
    expect(canScramble(note)).toBe(false);
  });

  it("o payload leva os grupos só no modo letras", () => {
    const letters = prepareNote("Boa noite", seededRandom(2));
    const words = prepareNote("quem canta seus males espanta", seededRandom(2));
    const at = (note: PreparedNote) =>
      revealPayload(note, new Date(REVEAL_START.getTime() + 6 * HOUR), REVEAL_START, RELEASE_AT);
    expect(at(letters).groups).toEqual([3, 5]);
    expect(at(words).groups).toBeNull();
  });
});

// Texto que repete peças: é onde um passo pode mostrar a ordem certa por acaso.
const repeatedWords = fc
  .array(fc.constantFrom("a", "b", "la", "na"), { minLength: 4, maxLength: 9 })
  .map((words) => words.join(" "));
const shortText = fc
  .array(fc.stringMatching(/^[a-c]{1,5}$/), { minLength: 1, maxLength: 3 })
  .map((words) => words.join(" "));

describe("nunca mostra a ordem certa antes da liberação (também com peças repetidas)", () => {
  /** O texto exibido em cada passo k ≤ n − 2, por inteiro. */
  const shownTexts = (note: PreparedNote) =>
    range(Math.max(1, note.tokens.length - 1)).map((k) =>
      revealTokens(note, k)
        .map((token) => token.t)
        .join(""),
    );

  it("por letras (1 a 3 palavras de a, b, c): nenhum passo reproduz o bilhete", () => {
    let scrambled = 0;
    fc.assert(
      fc.property(shortText, seed, (text, s) => {
        const note = prepareNote(text, seededRandom(s));
        if (note.mode === "none") return;
        scrambled += 1;
        expect(note.mode).toBe("letters");
        expect(canScramble(note)).toBe(true);
        const truth = note.tokens.join("");
        for (const shown of shownTexts(note)) expect(shown).not.toBe(truth);
      }),
      { numRuns: 500 },
    );
    expect(scrambled).toBeGreaterThan(50); // a propriedade não passou vazia
  });

  it('por palavras repetidas ("la la na na"): nenhum passo reproduz o bilhete', () => {
    fc.assert(
      fc.property(repeatedWords, seed, (text, s) => {
        const note = prepareNote(text, seededRandom(s));
        if (note.mode === "none") return;
        const truth = note.tokens.join(" ");
        const shown = range(Math.max(1, note.tokens.length - 1)).map((k) =>
          revealTokens(note, k)
            .map((token) => token.t)
            .join(" "),
        );
        for (const text of shown) expect(text).not.toBe(truth);
      }),
      { numRuns: 500 },
    );
  });

  it('o caso difícil, duas peças de cada: "a a b b" e "aabb"', () => {
    for (let s = 1; s <= 200; s++) {
      for (const text of ["a a b b", "aabb", "abab"]) {
        const note = prepareNote(text, seededRandom(s));
        expect(note.mode).not.toBe("none");
        const truth = note.tokens.join(note.mode === "words" ? " " : "");
        for (let k = 0; k <= note.tokens.length - 2; k++) {
          const shown = revealTokens(note, k)
            .map((token) => token.t)
            .join(note.mode === "words" ? " " : "");
          expect(shown, `${text} seed=${s} k=${k}`).not.toBe(truth);
        }
      }
    }
  });

  it("showsAnswerEarly pega o furo: letras repetidas trocadas entre si mostram o texto certo", () => {
    // "aab" com a e a trocadas: parece certo, embora nenhuma peça esteja no índice dela.
    const note: PreparedNote = {
      mode: "letters",
      groups: [3],
      tokens: ["a", "a", "b"],
      tokenIds: ["i0", "i1", "i2"],
      initialOrder: [1, 0, 2],
      settleOrder: [2, 0, 1],
    };
    expect(showsAnswerEarly(note)).toBe(true);
    const fixed: PreparedNote = { ...note, settleOrder: [0, 1, 2], initialOrder: [2, 0, 1] };
    expect(showsAnswerEarly(fixed)).toBe(false);
  });

  it("se nenhum sorteio esconde a resposta, o bilhete não se embaralha em vez de entregá-la", () => {
    // Uma fonte que repete sempre o mesmo embaralhamento (os IDs seguem variando, senão não haveria
    // IDs distintos): com "abaa" todo passo mostra o texto certo ou o deixa à vista.
    let id = 0;
    const stuck = { int: (max: number) => (max === 62 ? id++ % 62 : Math.min(0, max - 1)) };
    const note = prepareNote("abaa", stuck);
    expect(note.mode).toBe("none");
    expect(note.groups).toBeNull();
    expect(canScramble(note)).toBe(false);
  });

  it("um texto de peças todas iguais não se embaralha, em qualquer modo", () => {
    for (const text of ["aaaa", "a a a a", "la la la la la"]) {
      expect(prepareNote(text, seededRandom(1)).mode).toBe("none");
    }
  });
});
