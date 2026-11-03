import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { THEME_SCHEME, THEMES } from "@/core/themes";

// 06, "Acessibilidade": o contraste vem dos tokens. A T51 achou `--c-ink-3` a 3,2:1 sobre o fundo
// (o Lighthouse reprovava todas as telas); este teste impede a volta disso. Desde a T79 ele vale
// também para cada tema da playlist (`themes.css`), nas duas variantes.

const css = readFileSync(path.join(__dirname, "tokens.css"), "utf8");
const themesCss = readFileSync(path.join(__dirname, "themes.css"), "utf8");

/** O bloco cujo seletor é exatamente `selector` (no começo da linha), ou `undefined`. */
function block(source: string, selector: string): string | undefined {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^\\s*${escaped}\\s*\\{`, "m").exec(source);
  if (!match) return undefined;
  const start = match.index + match[0].length;
  return source.slice(start, source.indexOf("}", start));
}

/** As variáveis `--c-*` de um bloco. */
function vars(body: string | undefined): Record<string, string> {
  return Object.fromEntries([...(body ?? "").matchAll(/--(c-[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1]!, m[2]!]));
}

/** As variáveis `--c-*` do bloco que começa em `selector` em tokens.css. */
function tokens(selector: string): Record<string, string> {
  const body = block(css, selector);
  expect(body, selector).toBeDefined();
  return vars(body);
}

const light = tokens(":root");
const dark = tokens(':root[data-theme="dark"]');
const sereno: Record<string, Record<string, string>> = {
  claro: light,
  "escuro (automático)": tokens(':root:not([data-theme="light"])'),
  "escuro (escolhido)": dark,
};

const palette = (id: string) => `[data-palette="${id}"]`;

/**
 * Onde um tema pode estar: o sistema e o botão de tema de quem ouve (`data-theme` no <html>).
 * `base` são as cores do sereno que ele herda do :root; `root`, o bloco de variante que vale.
 */
const variants = {
  "claro (automático)": { base: light, root: undefined },
  "claro (escolhido)": { base: light, root: ':root[data-theme="light"]' },
  "escuro (automático)": { base: sereno["escuro (automático)"]!, root: ':root:not([data-theme="light"])' },
  "escuro (escolhido)": { base: dark, root: ':root[data-theme="dark"]' },
};
type Variant = keyof typeof variants;
const variantNames = Object.keys(variants) as Variant[];

/** As cores de um tema numa variante, como o navegador as resolve: herança, tema, variante. */
function themeTokens(id: string, variant: Variant): Record<string, string> {
  const { base, root } = variants[variant];
  return {
    ...base,
    ...vars(block(themesCss, palette(id))),
    ...vars(root ? block(themesCss, `${root} ${palette(id)}`) : undefined),
  };
}

const themes: Record<string, Record<string, string>> = { ...sereno };
for (const id of THEMES) for (const variant of variantNames) themes[`${id}, ${variant}`] = themeTokens(id, variant);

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

    // A cor de destaque também é texto: o selo "Liberada às…" (`.badge--accent`, sobre `c-accent-soft`),
    // links e rótulos sobre o fundo e os cartões (M8, T104).
    it("c-accent lê-se como texto sobre todas as superfícies", () => {
      const failing = surfaces
        .map((surface) => [surface, contrast(t["c-accent"]!, t[surface]!)] as const)
        .filter(([, ratio]) => ratio < 4.5)
        .map(([surface, ratio]) => `${surface} ${ratio.toFixed(2)}:1`);
      expect(failing, `c-accent ${t["c-accent"]} sobre`).toEqual([]);
    });

    // O selo de aviso, o erro do campo e o "não salvou" usam `--c-warn` como cor de texto.
    it("c-warn lê-se sobre o fundo, as superfícies e o próprio fundo de aviso", () => {
      for (const surface of [...surfaces, "c-warn-soft"])
        expect(contrast(t["c-warn"]!, t[surface]!), `c-warn sobre ${surface}`).toBeGreaterThanOrEqual(4.5);
    });
  });
});

describe("temas da playlist (T79)", () => {
  it.each(THEMES)("%s tem bloco em themes.css", (id) => {
    expect(block(themesCss, palette(id)), id).toBeDefined();
  });

  it.each(THEMES.filter((id) => id !== "sereno" && !THEME_SCHEME[id]))(
    "%s tem variante escura (automática e escolhida)",
    (id) => {
      for (const root of [':root:not([data-theme="light"])', ':root[data-theme="dark"]'])
        expect(Object.keys(vars(block(themesCss, `${root} ${palette(id)}`))), `${root} ${id}`).toHaveLength(13);
    },
  );

  it("claro e escuro são as cores do sereno com o esquema fixo, e o botão de quem ouve manda", () => {
    for (const variant of variantNames) {
      expect(themeTokens("claro", variant), `claro, ${variant}`).toEqual(variant === "escuro (escolhido)" ? dark : light);
      expect(themeTokens("escuro", variant), `escuro, ${variant}`).toEqual(variant === "claro (escolhido)" ? light : dark);
    }
  });
});

