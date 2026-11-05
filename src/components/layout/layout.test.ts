import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import { AppFooter } from "./AppFooter";
import { AppHeader, shortName } from "./AppHeader";
import { signInHref } from "./SignInLink";

let pathname = "/";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  usePathname: () => pathname,
}));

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

describe("AppHeader com conta (M9)", () => {
  const plain = render(createElement(AppHeader, { t }));

  it("sem conta e sem formas de entrar, o HTML é idêntico ao de antes do M9", () => {
    expect(render(createElement(AppHeader, { t, account: null, authEnabled: false }))).toBe(plain);
    expect(render(createElement(AppHeader, { t, authEnabled: false }))).toBe(plain);
    const badge = createElement("span", { className: "badge" }, "Dia 5 de 12");
    expect(render(createElement(AppHeader, { t, account: null }, badge))).toBe(
      render(createElement(AppHeader, { t }, badge)),
    );
  });

  it("com formas de entrar e sem conta, mostra “Entrar” com o caminho de volta", () => {
    pathname = "/p/doze-cancoes-k7qx9m2p";
    const html = render(createElement(AppHeader, { t, authEnabled: true }));
    expect(html).toContain(
      '<div class="app-header__end"><a class="btn btn--ghost btn--sm" href="/entrar?next=%2Fp%2Fdoze-cancoes-k7qx9m2p">Entrar</a></div>',
    );
    expect(html).not.toContain("/conta");
  });

  it("com conta, mostra o nome num link para /conta, ao lado do selo da página", () => {
    const badge = createElement("span", { className: "badge" }, "Dia 5 de 12");
    const html = render(
      createElement(
        AppHeader,
        { t, account: { displayName: "Ana Souza" }, authEnabled: true },
        badge,
      ),
    );
    expect(html).toContain(
      '<div class="app-header__end"><span class="badge">Dia 5 de 12</span>' +
        '<a class="btn btn--ghost btn--sm app-header__account" href="/conta">Ana Souza</a></div>',
    );
    expect(html).not.toContain("Entrar");
  });

  it("com conta, o “Entrar” some mesmo que as formas de entrar estejam ligadas", () => {
    const html = render(
      createElement(AppHeader, { t, account: { displayName: "Ana" }, authEnabled: true }),
    );
    expect(html).not.toContain("/entrar");
  });

  it("conta sem nome mostra “Conta”; o nome é escapado", () => {
    expect(render(createElement(AppHeader, { t, account: { displayName: "  " } }))).toContain(
      ">Conta</a>",
    );
    const html = render(createElement(AppHeader, { t, account: { displayName: '<b>"Ana"</b>' } }));
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;&quot;Ana&quot;&lt;/b&gt;");
  });

  it("em espanhol e inglês os rótulos acompanham a língua", () => {
    expect(render(createElement(AppHeader, { t: createT("es"), authEnabled: true }))).toContain(
      "Iniciar sesión",
    );
    expect(render(createElement(AppHeader, { t: createT("en"), authEnabled: true }))).toContain(
      ">Sign in<",
    );
    expect(
      render(createElement(AppHeader, { t: createT("en"), account: { displayName: "" } })),
    ).toContain(">Account<");
  });
});

describe("shortName", () => {
  it("corta em 20 caracteres, com reticências", () => {
    expect(shortName("Ana")).toBe("Ana");
    expect(shortName("a".repeat(20))).toBe("a".repeat(20));
    expect(shortName("a".repeat(21))).toBe("a".repeat(19) + "…");
    expect(shortName("a".repeat(60))).toHaveLength(20);
  });

  it("conta caracteres, não pedaços do UTF-16 (um emoji não é cortado ao meio)", () => {
    const name = "🎵".repeat(25);
    expect(Array.from(shortName(name))).toHaveLength(20);
    expect(shortName(name)).toBe("🎵".repeat(19) + "…");
  });

  it("tira os espaços das pontas", () => {
    expect(shortName("  Ana  ")).toBe("Ana");
    expect(shortName("   ")).toBe("");
  });
});

describe("signInHref", () => {
  it("volta à página de onde a pessoa veio", () => {
    expect(signInHref("/p/doze-cancoes")).toBe("/entrar?next=%2Fp%2Fdoze-cancoes");
    expect(signInHref("/privacidade")).toBe("/entrar?next=%2Fprivacidade");
    expect(signInHref("/nova")).toBe("/entrar?next=%2Fnova");
    expect(signInHref("/")).toBe("/entrar?next=%2F");
  });

  it("nunca leva um segredo para a URL de /entrar: token de edição, código de convite, moderação", () => {
    for (const path of [
      "/e/k7Qx9mPz2LwRa1B2c3D4e5F6",
      "/e/k7Qx9mPz2LwRa1B2c3D4e5F6/previa",
      "/c/k7Qx9mPz2LwRa1B2c3D4e5F6",
      "/admin",
    ]) {
      expect(signInHref(path), path).toBe("/entrar");
    }
  });

  it("nas telas da própria conta, vai ao padrão", () => {
    for (const path of [
      "/entrar",
      "/criar-conta",
      "/conta",
      "/conta/algo",
      "/esqueci-senha",
      "/redefinir-senha",
      "/verificar-email",
    ]) {
      expect(signInHref(path), path).toBe("/entrar");
    }
  });

  it("um nome que só começa igual não conta: /contato e /entrada voltam", () => {
    expect(signInHref("/contato")).toBe("/entrar?next=%2Fcontato");
    expect(signInHref("/entrada")).toBe("/entrar?next=%2Fentrada");
    expect(signInHref("/cartas")).toBe("/entrar?next=%2Fcartas");
  });

  it("caminho que não presta (ausente, de fora do site) cai em /entrar", () => {
    for (const path of [null, "", "//mal.com", "https://mal.com", "/a\nb"]) {
      expect(signInHref(path), String(path)).toBe("/entrar");
    }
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
