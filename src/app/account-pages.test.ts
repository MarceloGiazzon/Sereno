import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";

// As telas de conta (T120) fora do Next: o que `headers()` e a sessão devolvem é trocado. O que cada uma faz
// depois de um toque está em e2e/account-password.spec.ts.
let acceptLanguage: string | null = null;
let signedIn = false;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(acceptLanguage ? { "accept-language": acceptLanguage } : {}),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: () => {}, refresh: () => {} }),
  usePathname: () => "/",
}));
vi.mock("@/app/_lib/session", () => ({
  currentUser: async () => (signedIn ? { id: "u1", displayName: "Ana" } : null),
  currentAccount: async () => ({ account: null, authEnabled: false }),
}));

import LoginPage, { generateMetadata as loginMeta } from "./entrar/page";
import SignupPage from "./criar-conta/page";
import VerifyPage from "./verificar-email/page";
import ForgotPage from "./esqueci-senha/page";
import ResetPage from "./redefinir-senha/page";

const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";
const notFoundError = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

const KEYS = [
  "SERENO_FAKE_MAIL",
  "SERENO_FAKE_OAUTH",
  "SMTP_URL",
  "MAIL_FROM",
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "AUTH_FACEBOOK_ID",
  "AUTH_FACEBOOK_SECRET",
];

function configure(vars: Record<string, string> = {}) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  for (const key of KEYS) vi.stubEnv(key, undefined);
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  resetEnvForTests();
}

beforeEach(() => {
  acceptLanguage = null;
  signedIn = false;
  configure({ SERENO_FAKE_MAIL: "1" });
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

type Params = Record<string, string | string[]>;
const search = (params: Params = {}) => ({
  searchParams: Promise.resolve(params),
});
const render = async (element: Promise<React.ReactElement> | React.ReactElement) =>
  renderToStaticMarkup(createElement("div", null, await element));
const redirectTarget = async (promise: Promise<unknown>) => {
  const error = (await promise.then(
    () => null,
    (e: unknown) => e,
  )) as { digest?: string } | null;
  const digest = error?.digest ?? "";
  expect(digest).toMatch(/^NEXT_REDIRECT;/);
  return digest.split(";")[2];
};

describe("sem nenhuma forma de entrar a instância não tem contas", () => {
  it.each([
    ["/entrar", () => LoginPage(search())],
    ["/criar-conta", () => SignupPage(search())],
    ["/verificar-email", () => VerifyPage(search({ token: TOKEN }))],
    ["/esqueci-senha", () => ForgotPage()],
    ["/redefinir-senha", () => ResetPage(search({ token: TOKEN }))],
  ])("%s é 404", async (_path, page) => {
    configure();
    await expect(page()).rejects.toMatchObject(notFoundError);
  });

  it("só o Google ou o Facebook ligados: /entrar existe, mas as telas de e-mail e senha são 404", async () => {
    configure({ AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "segredo" });
    const login = await render(LoginPage(search()));
    expect(login).toContain("<h1");
    expect(login).not.toContain('id="login-email"'); // sem o e-mail e senha ligado, não há o formulário
    await expect(SignupPage(search())).rejects.toMatchObject(notFoundError);
    await expect(VerifyPage(search({ token: TOKEN }))).rejects.toMatchObject(notFoundError);
    await expect(ForgotPage()).rejects.toMatchObject(notFoundError);
    await expect(ResetPage(search({ token: TOKEN }))).rejects.toMatchObject(notFoundError);
  });
});

describe("/entrar", () => {
  it("um h1, o formulário, o cabeçalho sem “Entrar” e o rodapé", async () => {
    const html = await render(LoginPage(search()));
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("Entrar</h1>");
    expect(html).toContain('id="login-email"');
    expect(html).toContain('class="app-footer"');
    expect(html).not.toContain('class="app-header__end"');
  });

  it("“Criar conta” leva o caminho de volta, e só se for um caminho deste site", async () => {
    expect(await render(LoginPage(search({ next: "/c/abc" })))).toContain(
      'href="/criar-conta?next=%2Fc%2Fabc"',
    );
    for (const next of ["//mal.com", "https://mal.com", "/a\nb", "javascript:x", ""]) {
      const html = await render(LoginPage(search({ next })));
      expect(html, next).toContain('href="/criar-conta"');
      expect(html, next).not.toContain("mal.com");
    }
  });

  it("quem já entrou vai direto para o `next` seguro", async () => {
    signedIn = true;
    expect(await redirectTarget(LoginPage(search({ next: "/p/doze" })))).toBe("/p/doze");
    expect(await redirectTarget(LoginPage(search({ next: "//mal.com" })))).toBe("/conta");
    expect(await redirectTarget(LoginPage(search()))).toBe("/conta");
  });

  it("?erro= com um código conhecido mostra o aviso traduzido", async () => {
    const html = await render(LoginPage(search({ erro: "cancelado" })));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Você cancelou a entrada.");
    const es = ((acceptLanguage = "es"), await render(LoginPage(search({ erro: "state" }))));
    expect(es).toContain("La solicitud de entrada venció");
  });

  it("email-em-uso diz de qual provedor; sem provedor válido, o texto genérico", async () => {
    expect(
      await render(LoginPage(search({ erro: "email-em-uso", provedor: "facebook" }))),
    ).toContain("Já existe uma conta com o e-mail do Facebook.");
    expect(await render(LoginPage(search({ erro: "email-em-uso", provedor: "google" })))).toContain(
      "do Google",
    );
    expect(
      await render(LoginPage(search({ erro: "email-em-uso", provedor: "<script>" }))),
    ).toContain("Algo deu errado.");
  });

  it("um código desconhecido nunca é mostrado (nada do que veio na URL é refletido)", async () => {
    const html = await render(
      LoginPage(search({ erro: "<script>alert(1)</script>", provedor: "x" })),
    );
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain('role="alert"');
  });

  it("o título da aba é “Entrar · Sereno” e fica fora dos buscadores", async () => {
    expect(await loginMeta()).toEqual({
      title: "Entrar · Sereno",
      robots: { index: false, follow: false },
    });
  });

  it("na língua do navegador", async () => {
    acceptLanguage = "en";
    const html = await render(LoginPage(search()));
    expect(html).toContain("Sign in</h1>");
    expect(html).toContain("Forgot password");
  });
});

describe("/entrar: os botões de Google e Facebook", () => {
  const buttons = (html: string) => [
    ...html.matchAll(/<a class="btn btn--block" href="(\/api\/auth\/[^"]+)">([^<]+)<\/a>/g),
  ];

  it("sem nenhum provedor, nenhum botão (só o e-mail e a senha)", async () => {
    const html = await render(LoginPage(search()));
    expect(buttons(html)).toHaveLength(0);
    expect(html).not.toContain("Continuar com");
  });

  it("com o provedor falso (dev e teste), os dois botões e o “ou” entre eles e o formulário", async () => {
    configure({ SERENO_FAKE_MAIL: "1", SERENO_FAKE_OAUTH: "1" });
    const html = await render(LoginPage(search({ next: "/p/doze" })));
    expect(buttons(html).map((m) => [m[1], m[2]])).toEqual([
      ["/api/auth/google/start?mode=login&amp;next=%2Fp%2Fdoze", "Continuar com Google"],
      ["/api/auth/facebook/start?mode=login&amp;next=%2Fp%2Fdoze", "Continuar com Facebook"],
    ]);
    expect(html.indexOf("Continuar com Google")).toBeLessThan(
      html.indexOf('<p class="muted">ou</p>'),
    );
    expect(html.indexOf('<p class="muted">ou</p>')).toBeLessThan(html.indexOf('id="login-email"'));
  });

  it("só o Google configurado, sem SMTP: um botão, sem formulário e sem “ou”", async () => {
    configure({ AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "segredo" });
    const html = await render(LoginPage(search()));
    expect(buttons(html).map((m) => m[2])).toEqual(["Continuar com Google"]);
    expect(html).not.toContain('id="login-email"');
    expect(html).not.toContain(">ou</p>");
  });

  it("só o Facebook configurado, sem SMTP: um botão do Facebook, sem formulário", async () => {
    configure({ AUTH_FACEBOOK_ID: "id", AUTH_FACEBOOK_SECRET: "segredo" });
    const html = await render(LoginPage(search()));
    expect(buttons(html).map((m) => m[2])).toEqual(["Continuar com Facebook"]);
    expect(html).not.toContain('id="login-email"');
  });

  it("o `next` que não presta não vai ao botão", async () => {
    configure({ SERENO_FAKE_OAUTH: "1" });
    const html = await render(LoginPage(search({ next: "//mal.com" })));
    expect(html).not.toContain("mal.com");
    expect(buttons(html)[0]![1]).toBe("/api/auth/google/start?mode=login&amp;next=%2Fconta");
  });

  it("sem o formulário, o aviso de uma volta que falhou ainda aparece", async () => {
    configure({ AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "segredo" });
    const html = await render(LoginPage(search({ erro: "cancelado" })));
    expect(html).toContain("Você cancelou a entrada.");
  });

  it("em espanhol e inglês", async () => {
    configure({ SERENO_FAKE_OAUTH: "1" });
    acceptLanguage = "es";
    expect(await render(LoginPage(search()))).toContain("Continuar con Google");
    acceptLanguage = "en";
    expect(await render(LoginPage(search()))).toContain("Continue with Facebook");
  });
});

describe("/criar-conta", () => {
  it("um h1 e o formulário; o link “Já tenho conta” leva o caminho de volta", async () => {
    const html = await render(SignupPage(search({ next: "/c/abc" })));
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain('id="signup-email"');
    expect(html).toContain('href="/entrar?next=%2Fc%2Fabc"');
    expect(await render(SignupPage(search({ next: "//mal.com" })))).toContain('href="/entrar"');
  });

  it("quem já entrou vai direto para o `next`", async () => {
    signedIn = true;
    expect(await redirectTarget(SignupPage(search({ next: "/c/abc" })))).toBe("/c/abc");
  });
});

describe("/verificar-email (D10: abrir o link não gasta nada)", () => {
  it("com um token no formato certo mostra o botão, sem formulário que envie sozinho", async () => {
    const html = await render(VerifyPage(search({ token: TOKEN })));
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("Confirmar o e-mail</h1>");
    expect(html).toContain("Confirmar meu e-mail</button>");
    expect(html).not.toContain("<form");
  });

  it("sem token, com token fora do formato ou repetido: a mensagem de link vencido, sem botão", async () => {
    for (const params of [
      {},
      { token: "curto" },
      { token: `${TOKEN}x` },
      { token: "' or 1=1 --" },
    ] as Params[]) {
      const html = await render(VerifyPage(search(params)));
      expect(html, JSON.stringify(params)).toContain("Este link venceu ou já foi usado.");
      expect(html).not.toContain("Confirmar meu e-mail</button>");
    }
  });

  it("o `next` do link leva ao “Ir para Entrar” só se for um caminho deste site", async () => {
    const html = await render(VerifyPage(search({ token: "curto", next: "/c/abc" })));
    expect(html).toContain('href="/entrar?next=%2Fc%2Fabc"');
    expect(await render(VerifyPage(search({ token: "curto", next: "https://mal.com" })))).toContain(
      'href="/entrar"',
    );
  });
});

describe("/esqueci-senha e /redefinir-senha", () => {
  it("/esqueci-senha: um h1, o campo de e-mail e o caminho de volta", async () => {
    const html = await render(ForgotPage());
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain('id="forgot-email"');
    expect(html).toContain('href="/entrar"');
  });

  it("/redefinir-senha: com token no formato, as duas senhas; sem, a mensagem e o caminho para pedir outro", async () => {
    const ok = await render(ResetPage(search({ token: TOKEN })));
    expect(ok).toContain('id="reset-password"');
    expect(ok).toContain('id="reset-repeat"');
    for (const params of [{}, { token: "curto" }, { token: ["a", "b"] }] as Params[]) {
      const html = await render(ResetPage(search(params)));
      expect(html, JSON.stringify(params)).not.toContain('id="reset-password"');
      expect(html).toContain("Este link venceu ou já foi usado.");
      expect(html).toContain('href="/esqueci-senha"');
    }
  });
});
