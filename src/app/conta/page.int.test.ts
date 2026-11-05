import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { authIdentities } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as usersRepo from "@/server/repos/users";
import { hashPassword } from "@/server/security/password";
import { seedPlaylist } from "@/server/test/fixtures";

// A página `/conta` (T123) com uma sessão de verdade: o cookie vira a conta no banco, e a tela recebe só a view.
let jar: Record<string, string> = {};
let sent = new Headers();
vi.mock("next/headers", () => ({
  headers: async () => sent,
  cookies: async () => ({
    get: (name: string) => (name in jar ? { name, value: jar[name] } : undefined),
  }),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  usePathname: () => "/conta",
}));

import AccountPage, { generateMetadata } from "./page";

const NOW = new Date("2026-12-01T12:00:00Z");
const search = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });
const render = async (element: ReactElement | Promise<ReactElement>) =>
  renderToStaticMarkup(createElement("div", null, await element));
const redirectTarget = async (promise: Promise<unknown>) => {
  const error = (await promise.then(
    () => null,
    (e: unknown) => e,
  )) as { digest?: string } | null;
  expect(error?.digest ?? "").toMatch(/^NEXT_REDIRECT;/);
  return (error!.digest as string).split(";")[2];
};

beforeEach(() => {
  jar = {};
  sent = new Headers({ "x-sereno-now": NOW.toISOString() });
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("SERENO_FAKE_MAIL", "1");
  vi.stubEnv("SERENO_FAKE_OAUTH", undefined);
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function signedIn(
  over: Partial<typeof import("@/server/db/schema").users.$inferInsert> = {},
) {
  const user = await usersRepo.insert(db, {
    email: "ana@exemplo.com",
    passwordHash: await hashPassword("uma senha boa"),
    displayName: "Ana Souza",
    emailVerifiedAt: NOW,
    ...over,
  });
  jar = { sereno_session: await createSession(db, user.id, NOW) };
  return user;
}

describe("/conta", () => {
  it("sem sessão (ou com uma que não vale), vai a /entrar e volta para cá", async () => {
    expect(await redirectTarget(AccountPage(search()))).toBe("/entrar?next=%2Fconta");
    jar = { sereno_session: "k7Qx9mPz2LwRa1B2c3D4e5F6" };
    expect(await redirectTarget(AccountPage(search()))).toBe("/entrar?next=%2Fconta");
    jar = { sereno_session: "curto" };
    expect(await redirectTarget(AccountPage(search()))).toBe("/entrar?next=%2Fconta");
  });

  it("com sessão: um h1, as seções, o nome no cabeçalho e o nome e o e-mail na tela", async () => {
    await signedIn();
    const html = await render(AccountPage(search()));
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("Conta</h1>");
    expect(html).toContain('href="/conta">Ana Souza</a>'); // o nome no cabeçalho
    for (const title of ["Minhas playlists", "Recebidas", "Dados da conta", "Formas de entrar"]) {
      expect(html).toContain(`>${title}</h2>`);
    }
    expect(html).toContain("ana@exemplo.com");
    expect(html).toContain('class="app-footer"');
  });

  it("o que chega à tela é só a view: nem o hash da senha, nem o id, nem o token da sessão", async () => {
    const user = await signedIn();
    const html = await render(AccountPage(search()));
    for (const secret of [
      user.id,
      "scrypt",
      "passwordHash",
      "failedLoginCount",
      jar.sereno_session!,
    ]) {
      expect(html, secret).not.toContain(secret);
    }
  });

  it("mostra quantas playlists a conta criou na pergunta de apagar", async () => {
    const user = await signedIn();
    await seedPlaylist({ ownerUserId: user.id });
    await seedPlaylist({ ownerUserId: user.id });
    await seedPlaylist();
    expect(await render(AccountPage(search()))).toContain(
      "Apagar também as 2 playlists que eu criei",
    );
  });

  it("mostra o que a conta tem ligado, e “Ligar” para o que a instância oferece e a conta não tem", async () => {
    vi.stubEnv("SERENO_FAKE_OAUTH", "1");
    resetEnvForTests();
    const user = await signedIn();
    await db
      .insert(authIdentities)
      .values({ userId: user.id, provider: "google", providerUserId: "g-1" });
    const html = await render(AccountPage(search()));
    expect(html).toContain("· Ligado");
    expect(html).toMatch(/<button[^>]*>Desligar<\/button>/);
    expect(html).toContain('href="/api/auth/facebook/start?mode=link&amp;next=%2Fconta"');
  });

  it("?erro= com um código conhecido mostra o aviso traduzido; um código desconhecido não é refletido", async () => {
    await signedIn();
    const ok = await render(AccountPage(search({ erro: "identidade-em-uso", provedor: "google" })));
    expect(ok).toContain("Essa conta do Google já está ligada a outra conta do Sereno.");
    const hostile = await render(AccountPage(search({ erro: "<script>alert(1)</script>" })));
    expect(hostile).not.toContain("alert(1)");
  });

  it("na língua do navegador, e o título da aba fica fora dos buscadores", async () => {
    await signedIn();
    sent = new Headers({ "x-sereno-now": NOW.toISOString(), "accept-language": "en" });
    expect(await render(AccountPage(search()))).toContain("My playlists</h2>");
    expect(await generateMetadata()).toEqual({
      title: "Account · Sereno",
      robots: { index: false, follow: false },
    });
  });

  it("uma sessão vencida (31 dias parada) volta a pedir a entrada", async () => {
    await signedIn();
    sent = new Headers({ "x-sereno-now": new Date(NOW.getTime() + 31 * 86_400_000).toISOString() });
    expect(await redirectTarget(AccountPage(search()))).toBe("/entrar?next=%2Fconta");
  });
});
