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

  it("traz o texto do rodapé e o seletor de tema, como no protótipo", () => {
    expect(html).toContain('<footer class="app-footer"><span>Sereno · código aberto</span>');
    expect(html).toContain(
      '<button class="btn btn--ghost btn--sm" type="button" data-theme-toggle="">',
    );
    expect(html).toContain('<use href="#i-contrast"></use>');
  });

  it("oferece as três línguas, com a atual marcada e cada nome na própria língua", () => {
    expect(html).toContain('class="cluster" role="group" aria-label="Idioma"');
    expect(html).toContain(
      '<button type="button" lang="pt-BR" class="btn btn--sm" aria-pressed="true">Português</button>',
    );
    expect(html).toContain(
      'lang="es" class="btn btn--ghost btn--sm" aria-pressed="false">Español</button>',
    );
    expect(html).toContain(
      'lang="en" class="btn btn--ghost btn--sm" aria-pressed="false">English</button>',
    );
  });

  it("em outra língua, o rodapé sai nela e a escolhida é a marcada", () => {
    const en = render(createElement(AppFooter, { t: createT("en") }));
    expect(en).toContain("Sereno · open source");
    expect(en).toContain('aria-label="Language"');
    expect(en).toContain('lang="en" class="btn btn--sm" aria-pressed="true">English</button>');
    expect(en).toContain('lang="pt-BR" class="btn btn--ghost btn--sm" aria-pressed="false">');
  });

  it("nasce no tema automático (o servidor não sabe o que a pessoa salvou)", () => {
    expect(html).toContain("<span>Tema automático</span>");
    expect(html).not.toContain("Tema claro");
    expect(html).not.toContain("Tema escuro");
  });
});
