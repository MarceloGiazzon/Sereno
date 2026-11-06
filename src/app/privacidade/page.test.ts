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
      expect(section.match(/<li>/g)).toHaveLength(5);
      // A âncora é única na página.
      expect(html.match(/id="apagar"/g)).toHaveLength(1);
    },
  );

  it("um h1 e as nove seções, na ordem, com o que se guarda e o que não se guarda", async () => {
    const html = await render(Privacy);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html.match(/<h2[ >]/g)).toHaveLength(9);
    expect(
      [...html.matchAll(/<h2 class="section-title" id="privacy-([a-z]+)"/g)].map((m) => m[1]),
    ).toEqual([
      "who",
      "server",
      "account",
      "invites",
      "device",
      "third",
      "time",
      "rights",
      "apagar",
    ]);
    expect(html).toContain("O Sereno não tem anúncio nem estatística de uso.");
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
      "Sereno no tiene anuncios ni estadísticas de uso.",
      "Actualizada el 5 de noviembre de 2026.",
    ],
    ["en", "en", "Sereno has no ads or usage statistics.", "Updated on November 5, 2026."],
    [
      "pt-BR",
      "pt-BR",
      "O Sereno não tem anúncio nem estatística de uso.",
      "Atualizada em 5 de novembro de 2026.",
    ],
  ])("em %s: texto e data na língua do pedido", async (_name, language, lead, updated) => {
    acceptLanguage = language;
    const html = await render(Privacy);
    expect(html).toContain(lead);
    expect(html).toContain(updated);
    expect(html).toContain(`<footer`);
  });

  // M9 (T132): a conta e os convites guardam dado pessoal, e a página não pode mais dizer que “não há conta”.
  const NEGATIONS = [
    "não tem conta",
    "Não há conta",
    "Como não há conta",
    "no tiene cuentas",
    "No hay cuenta,",
    "Como no hay cuentas",
    "has no accounts",
    "There is no account,",
    "Since there are no accounts",
  ];

  it.each([
    [
      "pt-BR",
      {
        account: "Conta (opcional)",
        invites: "Convites",
        phrases: [
          "só existe se a instância oferece entrar com Google, Facebook ou e-mail e senha",
          "Criar, publicar, ouvir e convidar funcionam sem ela",
          "A senha nunca é guardada: só uma impressão digital irreversível dela",
          "Sem IP e sem o modelo do aparelho",
          "30 dias sem uso, e nunca mais de um ano",
          "A foto do perfil não é guardada",
          "o “para quem” que quem criou escreveu (que pode ser o nome de outra pessoa)",
          "quem criou vê o nome da conta ao lado do convite",
          "o convite guarda também o seu ouvinte",
          "quem o tinha perde o acesso e os avisos",
          "Recebidas neste aparelho",
          "Entrar com o Google ou o Facebook",
          "O e-mail da conta sai pelo servidor de e-mail que o operador escolheu",
          "A conta fica até você apagá-la",
          "um cookie com o código da sessão",
          "Um cookie por convite aberto neste aparelho",
          "pede a quem criou que o revogue",
          "Quem tem conta vê e corrige o nome",
          "o convite pelo qual o aviso foi pedido",
          "Não há telefone, cookie de publicidade ou de estatística",
          "Limpar os dados do site no navegador apaga tudo isso",
        ],
      },
    ],
    [
      "es",
      {
        account: "Cuenta (opcional)",
        invites: "Invitaciones",
        phrases: [
          "solo existe si la instancia ofrece entrar con Google, Facebook o correo y contraseña",
          "Crear, publicar, escuchar e invitar funcionan sin ella",
          "La contraseña nunca se guarda: solo una huella irreversible de ella",
          "Sin IP y sin el modelo del dispositivo",
          "30 días sin uso, y nunca más de un año",
          "La foto de perfil no se guarda",
          "el «para quién» que escribió quien creó (que puede ser el nombre de otra persona)",
          "quien creó ve el nombre de la cuenta junto a la invitación",
          "la invitación guarda también a tu oyente",
          "quien la tenía pierde el acceso y los avisos",
          "Recibidas en este dispositivo",
          "Entrar con Google o Facebook",
          "El correo de la cuenta sale por el servidor de correo que eligió el operador",
          "La cuenta queda hasta que la borres",
          "una cookie con el código de la sesión",
          "Una cookie por cada invitación abierta en este dispositivo",
          "le pide a quien creó que la revoque",
          "Quien tiene cuenta ve y corrige el nombre",
          "la invitación por la que se pidió el aviso",
          "No hay teléfono ni cookies de publicidad o de estadística",
          "Borrar los datos del sitio en el navegador elimina todo esto",
        ],
      },
    ],
    [
      "en",
      {
        account: "Account (optional)",
        invites: "Invitations",
        phrases: [
          "exists only if the instance offers signing in with Google, Facebook or email and password",
          "Creating, publishing, listening and inviting all work without it",
          "The password is never kept: only an irreversible fingerprint of it",
          "No IP and no device model",
          "30 days without use, and never more than a year",
          "The profile picture is not kept",
          "the “for whom” the creator wrote (which can be someone else",
          "the creator sees the account",
          "the invitation also keeps your listener",
          "whoever held it loses access and notifications",
          "Received on this device",
          "Signing in with Google or Facebook",
          "email goes out through the mail server the operator chose",
          "The account stays until you delete it",
          "one cookie with the session code",
          "One cookie for each invitation opened on this device",
          "asks the creator to revoke it",
          "Whoever has an account sees and corrects the name",
          "the invitation the notification was requested through",
          "There is no phone number, or advertising or statistics cookie",
          "in the browser removes all of this",
        ],
      },
    ],
  ])(
    "em %s: descreve a conta (opcional) e os convites, e já não diz que não há conta",
    async (language, expected) => {
      acceptLanguage = language;
      const html = await render(Privacy);
      expect(html).toContain(
        `<h2 class="section-title" id="privacy-account">${expected.account}</h2>`,
      );
      expect(html).toContain(
        `<h2 class="section-title" id="privacy-invites">${expected.invites}</h2>`,
      );
      for (const phrase of expected.phrases) expect(html, phrase).toContain(phrase);
      for (const negation of NEGATIONS) expect(html, negation).not.toContain(negation);
      // As seções novas são listas: seis itens na conta, cinco nos convites.
      const section = (id: string) =>
        html.match(
          new RegExp(`<section[^>]*aria-labelledby="privacy-${id}"[\\s\\S]*?</section>`),
        )![0];
      expect(section("account").match(/<li>/g)).toHaveLength(6);
      expect(section("invites").match(/<li>/g)).toHaveLength(5);
    },
  );

  it("o texto antigo não sobrou em nenhuma língua", async () => {
    for (const language of ["pt-BR", "es", "en"]) {
      acceptLanguage = language;
      const html = await render(Privacy);
      for (const negation of NEGATIONS)
        expect(html, `${language}: ${negation}`).not.toContain(negation);
    }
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
