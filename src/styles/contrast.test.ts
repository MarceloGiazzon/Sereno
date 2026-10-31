import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// 06, "Acessibilidade": o contraste vem dos tokens. A T51 achou `--c-ink-3` a 3,2:1 sobre o fundo
// (o Lighthouse reprovava todas as telas); este teste impede a volta disso.

const css = readFileSync(path.join(__dirname, "tokens.css"), "utf8");

/** As variáveis `--c-*` do bloco que começa em `selector` (até a `}` que o fecha). */
function tokens(selector: string, from = 0): Record<string, string> {
  const start = css.indexOf(selector, from);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--(c-[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1]!, m[2]!]));
}

const themes: Record<string, Record<string, string>> = {
  claro: tokens(":root {"),
  "escuro (automático)": tokens(':root:not([data-theme="light"])'),
  "escuro (escolhido)": tokens(':root[data-theme="dark"]'),
};

const channel = (hex: string, i: number) => {
  const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) =>
  0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const surfaces = ["c-bg", "c-surface", "c-surface-2", "c-accent-soft"];

describe("contraste dos tokens (WCAG AA, 4,5:1 para texto)", () => {
  it("a fórmula confere com valores conhecidos", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  describe.each(Object.entries(themes))("tema %s", (_, t) => {
    it.each(["c-ink", "c-ink-2", "c-ink-3"])("%s lê-se sobre todas as superfícies", (ink) => {
      for (const surface of surfaces)
        expect(contrast(t[ink]!, t[surface]!), `${ink} sobre ${surface}`).toBeGreaterThanOrEqual(4.5);
    });

    it("o texto do botão primário", () => {
      expect(contrast(t["c-accent-ink"]!, t["c-accent"]!)).toBeGreaterThanOrEqual(4.5);
    });

    // O selo de aviso, o erro do campo e o "não salvou" usam `--c-warn` como cor de texto.
    it("c-warn lê-se sobre o fundo, as superfícies e o próprio fundo de aviso", () => {
      for (const surface of [...surfaces, "c-warn-soft"])
        expect(contrast(t["c-warn"]!, t[surface]!), `c-warn sobre ${surface}`).toBeGreaterThanOrEqual(4.5);
    });
  });
});
