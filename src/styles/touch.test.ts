import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// 06, "Acessibilidade": campo com 16 px ou mais com qualquer ponteiro (o iOS dá zoom abaixo disso, e
// Android com caneta e iPad com trackpad não casam com `pointer: coarse`) e alvo de `--tap-min` com
// o dedo. A T80 achou `.input--mono` a 14 px fora do `coarse` e `.transpose__step` com 36 px de
// largura; este teste impede a volta disso.

const read = (...segments: string[]) =>
  readFileSync(path.join(__dirname, ...segments), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const app = read("components.css");
const mockup = read("..", "..", "mockup", "assets", "css", "components.css");

type Rule = { selectors: string[]; body: string };

/** As regras `seletor { corpo }` de um trecho de CSS; um `@media` aninhado dá as regras de dentro. */
function rules(source: string): Rule[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1]!.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
    body: m[2]!,
  }));
}

/** O interior do bloco `@media (pointer: coarse) { ... }`, com as chaves aninhadas casadas. */
function coarse(source: string): string {
  const start = source.indexOf("@media (pointer: coarse)");
  expect(start, "bloco @media (pointer: coarse)").toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error("bloco @media (pointer: coarse) sem fechamento");
}

/** O valor da declaração `property` de um corpo de regra, ou `undefined`. */
function declaration(body: string, property: string): string | undefined {
  return new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`).exec(body)?.[1]?.trim();
}

/** Tamanho em px de um `font-size` em `rem` ou `px`; `NaN` para o que o teste não sabe medir. */
function pixels(value: string): number {
  const match = /^([\d.]+)(rem|px)$/.exec(value);
  if (!match) return Number.NaN;
  return match[2] === "rem" ? Number(match[1]) * 16 : Number(match[1]);
}

const isField = (selector: string) => /\.(input|textarea|select)(--[\w-]+)?(?![\w-])/.test(selector);

describe.each([
  ["app", app],
  ["protótipo", mockup],
])("campos (%s)", (_name, source) => {
  const fields = rules(source).filter((rule) => rule.selectors.some(isField));

  it("acha as regras dos campos", () => {
    expect(fields.length).toBeGreaterThan(0);
  });

  it("nenhuma regra de campo tem font-size abaixo de 1rem", () => {
    for (const rule of fields) {
      const size = declaration(rule.body, "font-size");
      if (size === undefined) continue;
      expect(pixels(size), `${rule.selectors.join(", ")} { font-size: ${size} }`).toBeGreaterThanOrEqual(16);
    }
  });
});

it("o .input--mono do protótipo e o do app têm o mesmo font-size, e fora do bloco coarse", () => {
  const size = (source: string) =>
    rules(source.replace(coarse(source), ""))
      .filter((rule) => rule.selectors.includes(".input--mono"))
      .map((rule) => declaration(rule.body, "font-size"));
  expect(size(app)).toEqual(["1rem"]);
  expect(size(mockup)).toEqual(size(app));
});

describe("alvos de toque com pointer: coarse", () => {
  const withTapMin = (source: string, property: string) =>
    new Set(
      rules(coarse(source))
        .filter((rule) => declaration(rule.body, property) === "var(--tap-min)")
        .flatMap((rule) => rule.selectors),
    );

  it("app: altura mínima nos alvos compactos", () => {
    const heights = withTapMin(app, "min-height");
    for (const selector of [".btn--sm", ".tabs__tab", ".brand", ".disclosure > summary", ".transpose__step", ".tap-link"]) {
      expect(heights, selector).toContain(selector);
    }
  });

  it("app: .transpose__step também sobe a largura", () => {
    expect(withTapMin(app, "min-width")).toContain(".transpose__step");
  });

  it("app: .icon-btn tem largura e altura", () => {
    expect(withTapMin(app, "width")).toContain(".icon-btn");
    expect(withTapMin(app, "height")).toContain(".icon-btn");
  });

  it("protótipo: o que ele mostra tem o mesmo alvo", () => {
    const heights = withTapMin(mockup, "min-height");
    for (const selector of [".btn--sm", ".tabs__tab", ".brand", ".disclosure > summary"]) {
      expect(heights, selector).toContain(selector);
    }
    expect(withTapMin(mockup, "width")).toContain(".icon-btn");
    expect(withTapMin(mockup, "height")).toContain(".icon-btn");
  });

  it(".tap-link é inline-flex, para a caixa medir 48 px, e devolve o espaço com margem negativa", () => {
    const rule = rules(coarse(app)).find((r) => r.selectors.includes(".tap-link") && declaration(r.body, "display"));
    expect(rule).toBeDefined();
    expect(declaration(rule!.body, "display")).toBe("inline-flex");
    expect(declaration(rule!.body, "margin-block")).toMatch(/^calc\(.*-2\)$/);
  });
});
