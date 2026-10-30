import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { tokenize } from "./tokenize";

const withoutSpaces = (s: string) => s.replace(/\s+/g, "");

describe("tokenize", () => {
  it.each([
    ["Olá, mundo!", ["Olá,", "mundo!"]],
    ["“Aspas” no início", ["“Aspas”", "no", "início"]],
    ["linha um\n\nlinha dois", ["linha", "um", "linha", "dois"]],
    ["  espaços   extras  ", ["espaços", "extras"]],
    ["", []],
    ["...!", ["...!"]],
  ])("%j → %j", (input, expected) => {
    expect(tokenize(input)).toEqual(expected);
  });

  it("qualquer espaço do JS separa palavras, mesmo o que o segmentador cola (D-011)", () => {
    // O U+202F (espaço fino sem quebra, comum em horários do macOS e do iOS) e o U+FEFF.
    for (const gap of ["\u202f", "\ufeff", "\u00a0", "\u2003", "\u3000", "\u2028", "\t"]) {
      expect(tokenize(`12${gap}h`), JSON.stringify(gap)).toEqual(["12", "h"]);
      expect(tokenize(`${gap}0`), JSON.stringify(gap)).toEqual(["0"]);
      expect(tokenize(`a${gap}b${gap}`, "ja"), JSON.stringify(gap)).toEqual(["a", "b"]);
    }
  });

  it("nenhum caractere \\s, de nenhum ponto de código, fica dentro de um token", () => {
    for (let code = 0; code <= 0xffff; code++) {
      const char = String.fromCharCode(code);
      if (!/\s/.test(char)) continue;
      for (const sample of [`0${char}0`, `a${char}b`, `${char}0`, `0${char}`]) {
        for (const token of tokenize(sample)) {
          expect(token, `U+${code.toString(16)} em ${JSON.stringify(sample)}`).not.toMatch(/\s/);
        }
      }
    }
  });

  it("não perde caracteres com hífen: guarda-chuva e pré-estreia", () => {
    const text = "guarda-chuva e pré-estreia";
    const tokens = tokenize(text);
    expect(tokens.join("")).toBe(withoutSpaces(text));
    expect(tokens.length).toBeGreaterThanOrEqual(3);
  });

  it("separa texto em japonês (lang ja)", () => {
    expect(tokenize("日本語のテキストです", "ja").length).toBeGreaterThanOrEqual(2);
  });

  it("cola a pontuação de abertura na palavra seguinte e a de fechamento na anterior", () => {
    expect(tokenize("¿Quién eres? ¡Hola!", "es")).toEqual(["¿Quién", "eres?", "¡Hola!"]);
    expect(tokenize("(entre parênteses) e “aspas”.")).toEqual([
      "(entre",
      "parênteses)",
      "e",
      "“aspas”.",
    ]);
  });

  it("uma pontuação solta entre espaços vira o início da próxima palavra", () => {
    expect(tokenize("a — b")).toEqual(["a", "—b"]);
  });

  it("trata tabulação, NBSP e quebras de linha como espaço", () => {
    expect(tokenize("um\tdois três\r\nquatro")).toEqual(["um", "dois", "três", "quatro"]);
  });

  it("mantém emojis e números", () => {
    const tokens = tokenize("Só 2 minutos 🎵 e acabou!");
    expect(tokens.join("")).toBe(withoutSpaces("Só 2 minutos 🎵 e acabou!"));
    expect(tokens).toContain("2");
  });

  it("nenhum token sai vazio nem com espaço", () => {
    for (const text of ["  ,  ", "a , b", "\n\n", "“ ”", "x  ,  y"]) {
      for (const token of tokenize(text)) {
        expect(token).not.toBe("");
        expect(token).not.toMatch(/\s/);
      }
    }
  });
});

describe("tokenize: propriedade", () => {
  // Texto em que a pontuação, os espaços e as quebras de linha aparecem muito.
  const noisy = fc
    .array(
      fc.oneof(
        fc.constantFrom(" ", "  ", "\n", "\t", " ", ",", ".", "!", "?", "“", "”", "—", "-", "…"),
        fc.constantFrom("olá", "mundo", "é", "ñ", "日本", "テキスト", "42", "🎵"),
      ),
      { maxLength: 40 },
    )
    .map((parts) => parts.join(""));

  it.each([
    ["texto qualquer", fc.string({ maxLength: 120 })],
    ["unicode completo", fc.string({ unit: "binary", maxLength: 80 })],
    ["grafemas", fc.string({ unit: "grapheme", maxLength: 80 })],
    ["pontuação e espaços", noisy],
  ])('tokenize(s).join("") é s sem espaços em branco (%s)', (_name, arbitrary) => {
    fc.assert(
      fc.property(arbitrary, fc.constantFrom("pt", "es", "en", "ja"), (s, lang) => {
        expect(tokenize(s, lang).join("")).toBe(withoutSpaces(s));
      }),
      { numRuns: 500 },
    );
  });

  it("nenhum token é vazio nem contém espaço", () => {
    fc.assert(
      fc.property(noisy, (s) => {
        for (const token of tokenize(s)) {
          expect(token).not.toBe("");
          expect(token).not.toMatch(/\s/);
        }
      }),
      { numRuns: 500 },
    );
  });
});
