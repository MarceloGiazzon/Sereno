import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LyricsTabs } from "./LyricsTabs";

const chordsView = {
  transpose: "Transpor",
  down: "Descer um semitom",
  up: "Subir um semitom",
  reset: "Tom original",
  original: "Tom original",
  shifted: "{n} semitons",
  shiftedOne: "{n} semitom",
};
const labels = {
  list: "Letra da música",
  original: "Original · ES",
  translation: "Tradução · PT",
  chords: "Cifra",
  chordsView,
};
const es = { lang: "es", body: "Se fue la lluvia\npor la ventana" };
const pt = { lang: "pt-BR", body: "A chuva foi embora\npela janela" };

const sheet = { body: "[C]Se fue la [G]lluvia" };

const render = (
  lyrics: typeof es | null,
  translation: typeof pt | null,
  chords: typeof sheet | null = null,
) => renderToStaticMarkup(createElement(LyricsTabs, { lyrics, translation, chords, labels }));

describe("LyricsTabs com letra e tradução", () => {
  const html = render(es, pt);

  it("uma lista de abas rotulada, com a original selecionada e a tradução fora da ordem do Tab", () => {
    expect(html).toContain('role="tablist" aria-label="Letra da música"');
    const tabs = html.match(/<button[^>]*role="tab"[^>]*>[^<]*<\/button>/g) ?? [];
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toContain('aria-selected="true"');
    expect(tabs[0]).toContain('tabindex="0"');
    expect(tabs[0]).toContain("Original · ES");
    expect(tabs[1]).toContain('aria-selected="false"');
    expect(tabs[1]).toContain('tabindex="-1"');
    expect(tabs[1]).toContain("Tradução · PT");
  });

  it("cada aba aponta para o seu painel, e o painel de volta para a aba", () => {
    const controls = [...html.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]);
    const tabIds = [...html.matchAll(/<button[^>]* id="([^"]+)"/g)].map((m) => m[1]);
    const panels = [
      ...html.matchAll(/<div[^>]* id="([^"]+)"[^>]*role="tabpanel"[^>]*aria-labelledby="([^"]+)"/g),
    ];
    expect(controls).toHaveLength(2);
    expect(new Set(controls).size).toBe(2);
    expect(panels.map((m) => m[1])).toEqual(controls);
    expect(panels.map((m) => m[2])).toEqual(tabIds);
  });

  it("só o painel da aba selecionada está visível", () => {
    const panels = html.match(/<div[^>]*role="tabpanel"[^>]*>/g) ?? [];
    expect(panels).toHaveLength(2);
    expect(panels[0]).not.toContain("hidden");
    expect(panels[1]).toContain('hidden=""');
  });

  it("a língua de cada texto vai no `lang` e as quebras de linha ficam no texto", () => {
    expect(html).toContain('<p class="lyrics" lang="es">Se fue la lluvia\npor la ventana</p>');
    expect(html).toContain('<p class="lyrics" lang="pt-BR">A chuva foi embora\npela janela</p>');
  });

  it("dois componentes na mesma página não repartem ids", () => {
    const ids = (markup: string) => [...markup.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    const both = renderToStaticMarkup(
      createElement(
        "div",
        null,
        createElement(LyricsTabs, { lyrics: es, translation: pt, chords: null, labels }),
        createElement(LyricsTabs, { lyrics: es, translation: pt, chords: null, labels }),
      ),
    );
    expect(new Set(ids(both)).size).toBe(ids(both).length);
  });
});

describe("LyricsTabs com um texto só ou nenhum", () => {
  it("só a letra: mostra o texto com o título, sem abas", () => {
    const html = render(es, null);
    expect(html).not.toContain("tablist");
    expect(html).not.toContain("tabpanel");
    expect(html).toContain('<p class="eyebrow">Original · ES</p>');
    expect(html).toContain("Se fue la lluvia");
  });

  it("só a tradução: idem, com o rótulo da tradução", () => {
    const html = render(null, pt);
    expect(html).not.toContain("tablist");
    expect(html).toContain('<p class="eyebrow">Tradução · PT</p>');
    expect(html).toContain("A chuva foi embora");
  });

  it("nenhum texto: não desenha nada", () => {
    expect(render(null, null)).toBe("");
  });

  it("o texto da letra é escapado", () => {
    const html = render({ lang: "es", body: "<script>alert(1)</script>" }, null);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("LyricsTabs com cifra", () => {
  it("a cifra é a terceira aba, depois da letra e da tradução", () => {
    const html = render(es, pt, sheet);
    const tabs = html.match(/<button[^>]*role="tab"[^>]*>[^<]*<\/button>/g) ?? [];
    expect(tabs).toHaveLength(3);
    expect(tabs[2]).toContain("Cifra");
    expect(tabs[2]).toContain('aria-selected="false"');
  });

  it("a cifra fechada não vira texto no HTML: só aparece quando a aba abre", () => {
    const html = render(es, pt, sheet);
    expect(html).not.toContain("[C]Se fue");
    expect(html).not.toContain("Transpor");
  });

  it("a cifra pode ser a única: aparece com o título e o texto puro até a biblioteca carregar", () => {
    const html = render(null, null, sheet);
    expect(html).not.toContain('role="tablist"');
    expect(html).toContain("Cifra");
    expect(html).toContain("[C]Se fue la [G]lluvia");
  });

  it("a cifra não leva atributo lang", () => {
    expect(render(null, null, sheet)).not.toContain("lang=");
  });

  it("sem letra, sem tradução e sem cifra não há nada", () => {
    expect(render(null, null, null)).toBe("");
  });
});
