import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";

// `headers()` só existe dentro de um pedido.
let acceptLanguage: string | null = null;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(acceptLanguage ? { "accept-language": acceptLanguage } : {}),
}));

// A conta do pedido vem do banco e do cookie; estes testes são da página, e sem sessão o cabeçalho é o de sempre.
let signedIn: { id: string; displayName: string } | null = null;
let ownedRows: unknown[] = [];
vi.mock("@/app/_lib/session", () => ({
  currentAccount: async () => ({
    account: signedIn ? { displayName: signedIn.displayName } : null,
    authEnabled: false,
  }),
  currentUser: async () => signedIn,
}));
// A lista da conta vem do banco; estes testes são da página.
vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@/server/services/accounts", () => ({ listOwned: async () => ownedRows }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

import Privacy, { dynamic, generateMetadata } from "./page";
import Home from "../page";

beforeEach(() => {
  acceptLanguage = null;
  signedIn = null;
  ownedRows = [];
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("OPERATOR_NAME", undefined);
  vi.stubEnv("CONTACT_EMAIL", undefined);
  vi.stubEnv("VERCEL", undefined);
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const render = async (page: () => Promise<React.ReactElement>) =>
  renderToStaticMarkup(createElement("div", null, await page()));
const configure = (name: string, value: string | undefined) => {
  vi.stubEnv(name, value);
  resetEnvForTests();
};

describe("/privacidade", () => {
  it("é dinâmica: o operador é lido do ambiente a cada pedido, não no build", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it.each([
    ["pt-BR", "Como apagar seus dados", "Apagar a conta"],
    ["es", "Cómo borrar tus datos", "Borrar la cuenta"],
    ["en", "How to delete your data", "Delete account"],
  ])(
    "/privacidade#apagar existe em %s: a seção que o Facebook pede como instruções de exclusão",
    async (locale, title, account) => {
      acceptLanguage = locale;
      const html = await render(Privacy);
      expect(html).toMatch(/<section id="apagar"[^>]*aria-labelledby="privacy-apagar"/);
      expect(html).toContain(`<h2 class="section-title" id="privacy-apagar">${title}</h2>`);
      const section = html.match(/<section id="apagar"[\s\S]*?<\/section>/)![0];
      expect(section).toContain(account);
      expect(section.match(/<li>/g)).toHaveLength(4);
      // A âncora é única na página.
      expect(html.match(/id="apagar"/g)).toHaveLength(1);
    },
  );

  it("um h1 e as sete seções, com o que se guarda e o que não se guarda", async () => {
    const html = await render(Privacy);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html.match(/<h2[ >]/g)).toHaveLength(7);
    expect(html).toContain("O Sereno não tem conta, anúncio nem estatística de uso.");
    expect(html).toContain("impressão digital irreversível, nunca o próprio link");
    expect(html).toContain("Não guardam quem denunciou.");
    expect(html).toContain(
      "Das respostas ao bilhete, quando quem criou as liga: só o texto e a hora.",
    );
    expect(html).toContain("não há aviso de cookies");
    expect(html).toContain("Não há apagamento automático");
    expect(html).toContain("Lei 13.709/2018");
    expect(html).toContain('class="app-header"');
    expect(html).toContain('class="app-footer"');
  });

  it("sem operador configurado diz que ele não se identificou nem deu contato, e não há mailto", async () => {
    const html = await render(Privacy);
    expect(html).toContain("O operador desta ainda não se identificou.");
    expect(html).toContain("O operador ainda não informou um contato.");
    expect(html).not.toContain("mailto:");
  });

  it("variável vazia vale como ausente (é o que o .env.example traz)", async () => {
    configure("OPERATOR_NAME", "");
    configure("CONTACT_EMAIL", "");
    const html = await render(Privacy);
    expect(html).toContain("ainda não se identificou");
    expect(html).not.toContain("mailto:");
  });

  it("com nome e e-mail: nomeia o operador e o e-mail vira link, no meio da frase", async () => {
    configure("OPERATOR_NAME", "Ana Souza");
    configure("CONTACT_EMAIL", "oi@exemplo.com.br");
    const html = await render(Privacy);
    expect(html).toContain("Ana Souza opera esta instância do Sereno");
    expect(html).toContain(
      'Para dúvidas e pedidos sobre os seus dados, escreva para <a href="mailto:oi@exemplo.com.br">oi@exemplo.com.br</a>.',
    );
    expect(html).not.toContain("ainda não se identificou");
  });

  it("a frase do contato sai na língua do pedido, com o e-mail no lugar certo", async () => {
    configure("CONTACT_EMAIL", "oi@exemplo.com.br");
    acceptLanguage = "en";
    expect(await render(Privacy)).toContain(
      'For questions and requests about your data, write to <a href="mailto:oi@exemplo.com.br">',
    );
    acceptLanguage = "es";
    expect(await render(Privacy)).toContain(
      'Para dudas y solicitudes sobre tus datos, escribe a <a href="mailto:oi@exemplo.com.br">',
    );
  });

  it("o que não tem forma de e-mail aparece como texto e nunca como link", async () => {
    configure("CONTACT_EMAIL", "javascript:alert(1)");
    const html = await render(Privacy);
    expect(html).toContain("javascript:alert(1)");
    expect(html).not.toContain('href="javascript');
    expect(html).not.toContain("mailto:");
  });

  it("nome e e-mail com HTML saem escapados", async () => {
    configure("OPERATOR_NAME", "<script>alert(1)</script>");
    configure("CONTACT_EMAIL", 'a@b.co"><img src=x onerror=alert(1)>');
    const html = await render(Privacy);
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
  });

  it("na Vercel nomeia a Vercel e a Neon; fora dela, só diz que há um provedor", async () => {
    expect(await render(Privacy)).toContain("num provedor de hospedagem escolhido pelo operador");
    configure("VERCEL", "1");
    const html = await render(Privacy);
    expect(html).toContain("roda na Vercel, com o banco de dados na Neon");
    expect(html).not.toContain("provedor de hospedagem escolhido");
  });

  it.each([
    [
      "es",
      "es",
      "Sereno no tiene cuentas, anuncios ni estadísticas de uso.",
      "Actualizada el 5 de noviembre de 2026.",
    ],
    [
      "en",
      "en",
      "Sereno has no accounts, ads or usage statistics.",
      "Updated on November 5, 2026.",
    ],
    ["pt-BR", "pt-BR", "O Sereno não tem conta", "Atualizada em 5 de novembro de 2026."],
  ])("em %s: texto e data na língua do pedido", async (_name, language, lead, updated) => {
    acceptLanguage = language;
    const html = await render(Privacy);
    expect(html).toContain(lead);
    expect(html).toContain(updated);
    expect(html).toContain(`<footer`);
  });

  it("o título da aba leva o nome da página na língua do pedido", async () => {
    expect((await generateMetadata()).title).toBe("Privacidade · Sereno");
    acceptLanguage = "en";
    expect((await generateMetadata()).title).toBe("Privacy · Sereno");
  });

  it("o rodapé de outras páginas leva até ela", async () => {
    const html = await render(Home);
    expect(html).toMatch(/<a[^>]*href="\/privacidade"[^>]*>Privacidade<\/a>/);
  });
});
