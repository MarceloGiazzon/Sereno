import { expect, type BrowserContext, type Page } from "@playwright/test";
import { waitForMailTo } from "./mail";

// Apoio dos E2E que precisam de uma conta: cadastro e entrada pela API (o contexto fica com o cookie da sessão) e
// rascunhos criados por ela. Os e-mails vêm do e-mail falso (`SERENO_FAKE_MAIL=1`, ver `e2e/mail.ts`).

export const ORIGIN = "http://127.0.0.1:3000";
export const PASSWORD = "uma senha boa";

const jsonHeaders = (ip: string) => ({ "x-forwarded-for": ip, "content-type": "application/json" });

/** Cadastra e confirma pela API: o contexto fica **com a sessão aberta**. */
export async function makeAccount(
  context: BrowserContext,
  email: string,
  ip: string,
  displayName = "Dona",
) {
  const before = Date.now();
  const signup = await context.request.post(`${ORIGIN}/api/auth/signup`, {
    headers: jsonHeaders(ip),
    data: { email, password: PASSWORD, displayName },
  });
  expect(signup.status()).toBe(202);
  const mail = await waitForMailTo(email, { after: before });
  const token = new URL(mail.link!).searchParams.get("token");
  const verify = await context.request.post(`${ORIGIN}/api/auth/verify`, {
    headers: jsonHeaders(ip),
    data: { token },
  });
  expect(verify.status()).toBe(200);
}

/** Entra pela API: o contexto passa a ter a sessão. */
export async function loginIn(context: BrowserContext, email: string, ip: string) {
  const response = await context.request.post(`${ORIGIN}/api/auth/login`, {
    headers: jsonHeaders(ip),
    data: { email, password: PASSWORD },
  });
  expect(response.status()).toBe(200);
}

/**
 * Cria um rascunho pela API, com a sessão do contexto se houver (então nasce da conta), e devolve o token de edição,
 * o id e o slug. Com `title`, já dá o título.
 */
export async function createDraft(context: BrowserContext, ip: string, title?: string) {
  const created = await context.request.post(`${ORIGIN}/api/playlists`, {
    headers: jsonHeaders(ip),
    data: { timezone: "UTC" },
  });
  expect(created.status()).toBe(201);
  const { editToken } = (await created.json()) as { editToken: string };
  if (title) {
    const patched = await context.request.patch(`${ORIGIN}/api/edit/${editToken}`, {
      headers: jsonHeaders(ip),
      data: { title },
    });
    expect(patched.status()).toBe(200);
  }
  const view = await context.request.get(`${ORIGIN}/api/edit/${editToken}`, {
    headers: { "x-forwarded-for": ip },
  });
  const { playlist } = (await view.json()) as { playlist: { id: string; slug: string } };
  return { editToken, id: playlist.id, slug: playlist.slug };
}

/** O `next dev` hidrata tarde: um campo controlado preenchido antes disso volta a ficar vazio. */
export async function waitHydrated(page: Page, selector: string) {
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Object.keys(el).some((key) => key.startsWith("__reactProps$"));
    },
    selector,
    { timeout: 30_000 },
  );
}
