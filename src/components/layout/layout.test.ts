import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import { AppFooter } from "./AppFooter";
import { AppHeader } from "./AppHeader";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const t = createT("pt-BR");
const render = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);

describe("AppHeader", () => {
  it("segue a marcação do protótipo: marca com bolinha e link para a página inicial", () => {
    const html = render(createElement(AppHeader, { t }));
    expect(html).toBe(
      '<header class="app-header"><div class="app-header__inner">' +
        '<a class="brand" href="/"><span class="brand__mark" aria-hidden="true"></span>sereno</a>' +
        "</div></header>",
    );
  });

  it("recebe um selo à direita", () => {
    const html = render(
      createElement(AppHeader, { t }, createElement("span", { className: "badge" }, "Dia 5 de 12")),
    );
    expect(html).toContain('</a><span class="badge">Dia 5 de 12</span></div></header>');
  });

  it("wide acrescenta a variante larga", () => {
    expect(render(createElement(AppHeader, { t, wide: true }))).toContain(
      'class="app-header app-header--wide"',
    );
  });
});

describe("AppFooter", () => {
  const html = render(createElement(AppFooter, { t }));
  const select = html.match(/<select[\s\S]*?<\/select>/)?.[0] ?? "";

  it("traz o texto do rodapé e o botão de tema, em dois grupos", () => {
    expect(html).toContain('<footer class="app-footer"><div class="app-footer__meta">');
    expect(html).toContain("<span>Sereno · código aberto</span>");
    expect(html).toContain('<div class="app-footer__controls">');
    expect(html).toContain(
      '<button class="btn btn--ghost btn--sm" type="button" data-theme-toggle="" title="Tema automático">',
    );
    expect(html).toContain('<use href="#i-contrast"></use>');
  });

  it("“Privacidade” é um link com a classe do rodapé", () => {
    expect(html).toMatch(/<a class="app-footer__link" href="\/privacidade">Privacidade<\/a>/);
  });

  it("a língua é um select com nome acessível, três opções com lang e a atual escolhida", () => {
    expect(html).toContain('<label class="app-footer__locale">');
    expect(html).toContain('<span class="visually-hidden">Idioma</span>');
    expect(select.match(/<option/g)).toHaveLength(3);
    expect(select).toContain('<option value="pt-BR" lang="pt-BR" selected="">Português</option>');
    expect(select).toContain('<option value="es" lang="es">Español</option>');
    expect(select).toContain('<option value="en" lang="en">English</option>');
    expect(html).not.toContain("aria-pressed");
  });

  it("em outra língua, o rodapé sai nela e a escolhida é a marcada", () => {
    const en = render(createElement(AppFooter, { t: createT("en") }));
    expect(en).toContain("Sereno · open source");
    expect(en).toContain('<span class="visually-hidden">Language</span>');
    expect(en).toContain('<option value="en" lang="en" selected="">English</option>');
    expect(en).not.toContain('value="pt-BR" lang="pt-BR" selected');
  });

  it("os children (o Denunciar) ficam dentro dos controles, antes da língua e do tema", () => {
    const withChild = render(
      createElement(AppFooter, { t }, createElement("button", { id: "report" }, "Denunciar")),
    );
    const controls = withChild.slice(withChild.indexOf('class="app-footer__controls"'));
    expect(controls.indexOf('id="report"')).toBeGreaterThan(-1);
    expect(controls.indexOf('id="report"')).toBeLessThan(controls.indexOf("<select"));
    expect(controls.indexOf("<select")).toBeLessThan(controls.indexOf("data-theme-toggle"));
    expect(withChild.slice(0, withChild.indexOf('class="app-footer__controls"'))).not.toContain(
      'id="report"',
    );
  });

  it("nasce no tema automático (o servidor não sabe o que a pessoa salvou)", () => {
    expect(html).toContain('<span class="app-footer__theme-label">Tema automático</span>');
    expect(html).not.toContain("Tema claro");
    expect(html).not.toContain("Tema escuro");
  });
});
