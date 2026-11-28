import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";

// A página de não encontrado (T143) e o 404 de `/conta` sem forma de entrar, fora do Next: o que `headers()` e a
// sessão devolvem é trocado. O banco não é tocado (sem sessão, `/conta` para antes dele).
let acceptLanguage: string | null = null;
let signedIn: { id: string; displayName: string } | null = null;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(acceptLanguage ? { "accept-language": acceptLanguage } : {}),
}));
vi.mock("@/app/_lib/session", () => ({
  currentUser: async () => signedIn,
  currentAccount: async () => ({
    account: signedIn ? { displayName: signedIn.displayName } : null,
    authEnabled: false,
  }),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: () => {}, refresh: () => {} }),
  usePathname: () => "/",
}));
vi.mock("@/server/db/client", () => ({ db: {} }));

import NotFound, { generateMetadata } from "./not-found";
import AccountPage from "./conta/page";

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
  signedIn = null;
  configure();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const render = async () => renderToStaticMarkup(createElement("div", null, await NotFound()));

describe("a página de não encontrado", () => {
  it.each([
    [null, "Página não encontrada</h1>", "O link pode estar errado", "Ir para o início</a>"],
    ["en", "Page not found</h1>", "The link may be wrong", "Go to the home page</a>"],
    ["es", "Página no encontrada</h1>", "Puede que el enlace esté mal", "Ir al inicio</a>"],
  ])("na língua do navegador (%s)", async (lang, title, lead, back) => {
    acceptLanguage = lang;
    const html = await render();
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain(title);
    expect(html).toContain(lead);
    expect(html).toContain(back);
  });

  it("o cabeçalho, o rodapé e o botão de volta para o início", async () => {
    const html = await render();
    expect(html).toContain('class="app-header');
    expect(html).toContain('class="app-footer"');
    expect(html).toContain('<a class="btn btn--primary" href="/">');
  });

  it("com sessão, o cabeçalho mostra a conta", async () => {
    signedIn = { id: "u1", displayName: "Ana" };
    expect(await render()).toContain('href="/conta"');
  });

  it("o título da aba e fora dos buscadores", async () => {
    expect(await generateMetadata()).toEqual({
      title: "Página não encontrada · Sereno",
      robots: { index: false, follow: false },
    });
    acceptLanguage = "es";
    expect((await generateMetadata()).title).toBe("Página no encontrada · Sereno");
  });
});

describe("/conta sem sessão", () => {
  const page = () => AccountPage({ searchParams: Promise.resolve({}) });

  it("sem nenhuma forma de entrar, é 404 (não manda a um /entrar que também seria 404)", async () => {
    await expect(page()).rejects.toMatchObject(notFoundError);
  });

  it.each([
    ["e-mail e senha", { SERENO_FAKE_MAIL: "1" }],
    ["Google", { AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "segredo" }],
    ["Facebook", { AUTH_FACEBOOK_ID: "id", AUTH_FACEBOOK_SECRET: "segredo" }],
  ])("com %s, vai a /entrar e volta para cá", async (_name, vars) => {
    configure(vars);
    await expect(page()).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;[^;]+;\/entrar\?next=%2Fconta;/),
    });
  });
});
