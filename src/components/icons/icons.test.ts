import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Icon, type IconName } from "./Icon";
import { IconSprite } from "./IconSprite";

// A lista de 06 ("Ícones"): ouvinte, criador e o `bell` novo.
const NAMES: IconName[] = [
  "play",
  "globe",
  "copy",
  "calendar",
  "lock",
  "chevron",
  "check",
  "info",
  "arrow",
  "contrast",
  "grip",
  "up",
  "trash",
  "plus",
  "send",
  "key",
  "bell",
  "share",
];

const sprite = renderToStaticMarkup(createElement(IconSprite));

describe("IconSprite", () => {
  it("tem um <symbol> para cada ícone, sem repetir id", () => {
    const ids = [...sprite.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.sort()).toEqual(NAMES.map((name) => `i-${name}`).sort());
  });

  it("é invisível e escondido de leitores de tela", () => {
    expect(sprite).toMatch(
      /^<svg width="0" height="0" style="position:absolute" aria-hidden="true">/,
    );
  });

  it("todo símbolo tem o viewBox 24 do protótipo e algum desenho", () => {
    const symbols = sprite.match(/<symbol [^>]*>.*?<\/symbol>/g) ?? [];
    expect(symbols).toHaveLength(NAMES.length);
    for (const symbol of symbols) {
      expect(symbol).toContain('viewBox="0 0 24 24"');
      expect(symbol).toMatch(/<(path|circle|rect)\b/);
    }
  });

  it("mantém o desenho do protótipo (amostras)", () => {
    expect(sprite).toContain(
      '<symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3"></path></symbol>',
    );
    expect(sprite).toContain(
      '<symbol id="i-bell" viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"></path></symbol>',
    );
    // O play é preenchido, não traçado.
    expect(sprite).toContain(
      '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"></path>',
    );
  });
});

describe("Icon", () => {
  it("é decorativo sem rótulo", () => {
    const html = renderToStaticMarkup(createElement(Icon, { name: "play" }));
    expect(html).toBe('<svg class="icon" aria-hidden="true"><use href="#i-play"></use></svg>');
  });

  it("com rótulo vira imagem para leitores de tela", () => {
    const html = renderToStaticMarkup(createElement(Icon, { name: "lock", label: "Fechada" }));
    expect(html).toBe(
      '<svg class="icon" role="img" aria-label="Fechada"><use href="#i-lock"></use></svg>',
    );
  });

  it("junta a classe extra e aponta para o símbolo do nome", () => {
    const html = renderToStaticMarkup(createElement(Icon, { name: "bell", className: "x" }));
    expect(html).toContain('class="icon x"');
    expect(html).toContain('href="#i-bell"');
  });

  it("todo nome aponta para um símbolo que existe no sprite", () => {
    for (const name of NAMES) {
      const html = renderToStaticMarkup(createElement(Icon, { name }));
      expect(html).toContain(`href="#i-${name}"`);
      expect(sprite).toContain(`<symbol id="i-${name}"`);
    }
  });
});
