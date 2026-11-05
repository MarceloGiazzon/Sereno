import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, resolveSession } from "@/server/auth/sessions";
import { readOauthCookie, type OAuthCookie } from "@/server/auth/oauth";
import { db } from "@/server/db/client";
import { authIdentities, invites, sessions, users } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as usersRepo from "@/server/repos/users";
import { hashToken, newToken } from "@/server/security/tokens";
import { seedPlaylist } from "@/server/test/fixtures";
import { GET as approve } from "./auth/fake/approve/route";
import { GET as authorize } from "./auth/fake/authorize/route";
import { GET as callback } from "./auth/[provider]/callback/route";
import { GET as start } from "./auth/[provider]/start/route";

// Entrar com Google e Facebook (T121), de ponta a ponta, com o provedor falso: a ida (`start`), a "tela do provedor"
// (`fake/authorize` e `fake/approve`) e a volta (`callback`). Nenhuma chamada sai da máquina.
const BASE = "http://127.0.0.1:3000";
const NOW = new Date("2026-12-01T12:00:00Z");

let ipCounter = 0;
const freshIp = () => `10.40.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
const ctx = (provider: string) => ({ params: Promise.resolve({ provider }) });
const headersOf = (extra: Record<string, string> = {}) => ({
  "x-forwarded-for": freshIp(),
  "x-sereno-now": NOW.toISOString(),
  ...extra,
});

const get = (
  route: typeof start,
  provider: string,
  path: string,
  extra: Record<string, string> = {},
) => route(new Request(`${BASE}${path}`, { headers: headersOf(extra) }), ctx(provider));
const getPlain = (route: typeof authorize, path: string, extra: Record<string, string> = {}) =>
  route(new Request(`${BASE}${path}`, { headers: headersOf(extra) }));

const location = (response: Response) => response.headers.get("location")!;
const cookiesOf = (response: Response) => response.headers.getSetCookie();
const cookieNamed = (response: Response, name: string) =>
  cookiesOf(response).find((c) => c.startsWith(`${name}=`));
const valueOf = (setCookie: string | undefined) =>
  setCookie!.split(";")[0]!.split("=").slice(1).join("=");

beforeEach(() => {
  vi.stubEnv("SERENO_FAKE_OAUTH", "1");
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", undefined);
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetEnvForTests();
});

/** Faz a ida, preenche a "tela do provedor" e devolve o que o navegador mandaria na volta. */
async function authorizeAndApprove(
  provider: "google" | "facebook",
  profile: { sub?: string; email?: string; name?: string; verified?: boolean } = {},
  opts: { mode?: "login" | "link"; next?: string; cookie?: string } = {},
) {
  const query = new URLSearchParams({ mode: opts.mode ?? "login" });
  if (opts.next !== undefined) query.set("next", opts.next);
  const started = await get(
    start,
    provider,
    `/api/auth/${provider}/start?${query}`,
    opts.cookie ? { cookie: opts.cookie } : {},
  );
  expect(started.status).toBe(302);
  const oauthCookie = cookieNamed(started, "sereno_oauth");
  const to = new URL(location(started));
  expect(`${to.origin}${to.pathname}`).toBe(`${BASE}/api/auth/fake/authorize`);

  const form = new URLSearchParams({
    provider: to.searchParams.get("provider")!,
    state: to.searchParams.get("state")!,
    sub: profile.sub ?? "fake-1",
    email: profile.email ?? "",
    name: profile.name ?? "Pessoa Falsa",
  });
  if (profile.verified ?? true) form.set("verified", "on");
  const approved = await getPlain(approve, `/api/auth/fake/approve?${form}`);
  expect(approved.status).toBe(302);
  return { started, oauthCookie, state: to.searchParams.get("state")!, backTo: location(approved) };
}

/** A volta: o navegador segue o redirecionamento do `approve` levando o cookie da ida. */
const comeBack = (provider: string, backTo: string, cookies: (string | undefined)[]) =>
  get(callback, provider, backTo, {
    cookie: cookies
      .filter(Boolean)
      .map((c) => `sereno_oauth=${valueOf(c)}`)
      .join("; "),
  });

describe("sem o provedor configurado", () => {
  it.each(["google", "facebook", "github", "fake"])(
    "/api/auth/%s/start e /callback são 404",
    async (provider) => {
      vi.stubEnv("SERENO_FAKE_OAUTH", undefined);
      resetEnvForTests();
      expect((await get(start, provider, `/api/auth/${provider}/start`)).status).toBe(404);
      expect(
        (await get(callback, provider, `/api/auth/${provider}/callback?code=x&state=y`)).status,
      ).toBe(404);
    },
  );

  it("com o falso ligado, um nome que não é provedor continua 404", async () => {
    for (const provider of ["github", "fake", "GOOGLE", "google%20"]) {
      expect((await get(start, provider, "/api/auth/x/start")).status, provider).toBe(404);
    }
  });

  it("as telas do provedor falso são 404 sem SERENO_FAKE_OAUTH, e em produção", async () => {
    for (const env of [
      { SERENO_FAKE_OAUTH: undefined },
      { SERENO_FAKE_OAUTH: "1", NODE_ENV: "production" },
    ]) {
      vi.stubEnv("SERENO_FAKE_OAUTH", env.SERENO_FAKE_OAUTH);
      vi.stubEnv("NODE_ENV", (env as { NODE_ENV?: string }).NODE_ENV ?? "test");
      resetEnvForTests();
      expect(
        (await getPlain(authorize, "/api/auth/fake/authorize?provider=google&state=abc")).status,
      ).toBe(404);
      expect(
        (await getPlain(approve, "/api/auth/fake/approve?provider=google&state=abc&sub=1")).status,
      ).toBe(404);
    }
  });
});

describe("GET /api/auth/:provider/start", () => {
  it("302 para o provedor e o cookie da ida e volta: HttpOnly, 10 minutos, só em /api/auth", async () => {
    const { started } = await authorizeAndApprove("google", {}, { next: "/p/doze" });
    expect(started.headers.get("cache-control")).toBe("private, no-store");
    const set = cookieNamed(started, "sereno_oauth")!;
    expect(set).toMatch(/Path=\/api\/auth; Max-Age=600; HttpOnly; SameSite=Lax$/);
    const saved = readOauthCookie(new Headers({ cookie: `sereno_oauth=${valueOf(set)}` }))!;
    expect(saved).toMatchObject({ provider: "google", mode: "login", next: "/p/doze" });
    expect(saved.state).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(saved.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("um `next` que não é um caminho deste site vira /conta, e o modo desconhecido vira login", async () => {
    for (const next of ["https://mal.com", "//mal.com", "/a\nb", "javascript:x"]) {
      const response = await get(
        start,
        "google",
        `/api/auth/google/start?next=${encodeURIComponent(next)}&mode=admin`,
      );
      const saved = readOauthCookie(
        new Headers({ cookie: `sereno_oauth=${valueOf(cookieNamed(response, "sereno_oauth"))}` }),
      )!;
      expect(saved, next).toMatchObject({ next: "/conta", mode: "login" });
    }
  });

  it("cada ida tem um `state` e um `verifier` novos", async () => {
    const a = await get(start, "google", "/api/auth/google/start");
    const b = await get(start, "google", "/api/auth/google/start");
    const read = (r: Response) =>
      readOauthCookie(
        new Headers({ cookie: `sereno_oauth=${valueOf(cookieNamed(r, "sereno_oauth"))}` }),
      )!;
    expect(read(a).state).not.toBe(read(b).state);
    expect(read(a).verifier).not.toBe(read(b).verifier);
  });

  it("o modo `link` sem sessão volta para /entrar, sem cookie nenhum", async () => {
    const response = await get(start, "google", "/api/auth/google/start?mode=link");
    expect(response.status).toBe(302);
    expect(location(response)).toBe("/entrar");
    expect(cookieNamed(response, "sereno_oauth")).toBeUndefined();
  });

  it("o modo `link` com sessão segue para o provedor, com o modo gravado no cookie", async () => {
    const user = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    const token = await createSession(db, user.id, NOW);
    const response = await get(start, "google", "/api/auth/google/start?mode=link", {
      cookie: `sereno_session=${token}`,
    });
    expect(location(response)).toContain("/api/auth/fake/authorize");
    const saved = readOauthCookie(
      new Headers({ cookie: `sereno_oauth=${valueOf(cookieNamed(response, "sereno_oauth"))}` }),
    )!;
    expect(saved.mode).toBe("link");
  });

  it("30 por hora por IP", async () => {
    const ip = freshIp();
    for (let i = 0; i < 30; i++) {
      expect(
        (await get(start, "google", "/api/auth/google/start", { "x-forwarded-for": ip })).status,
      ).toBe(302);
    }
    const blocked = await get(start, "google", "/api/auth/google/start", { "x-forwarded-for": ip });
    expect(blocked.status).toBe(429);
  });
});

describe("a tela do provedor falso", () => {
  it("authorize mostra um formulário GET para approve, com o provedor e o state em campos ocultos", async () => {
    const response = await getPlain(
      authorize,
      "/api/auth/fake/authorize?provider=facebook&state=abc123",
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain('<form method="get" action="/api/auth/fake/approve">');
    expect(html).toContain('<input type="hidden" name="provider" value="facebook">');
    expect(html).toContain('<input type="hidden" name="state" value="abc123">');
    for (const field of ['name="sub"', 'name="email"', 'name="name"', 'name="verified"'])
      expect(html).toContain(field);
  });

  it("escapa o que veio na URL (um state com marcação não vira HTML)", async () => {
    const hostile = '"><script>alert(1)</script>';
    const html = await (
      await getPlain(
        authorize,
        `/api/auth/fake/authorize?provider=google&state=${encodeURIComponent(hostile)}`,
      )
    ).text();
    expect(html).not.toContain("<script>");
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("provedor desconhecido, state ausente ou enorme: 404", async () => {
    for (const q of [
      "provider=github&state=x",
      "provider=google",
      "provider=google&state=",
      `provider=google&state=${"a".repeat(201)}`,
    ]) {
      expect((await getPlain(authorize, `/api/auth/fake/authorize?${q}`)).status, q).toBe(404);
    }
  });

  it("approve monta o código e volta ao callback **da própria instância**, com o state", async () => {
    const response = await getPlain(
      approve,
      "/api/auth/fake/approve?provider=google&state=est%26ado%3D1%23x&sub=g-9&email=a%40b.com&name=Ana&verified=on",
    );
    expect(response.status).toBe(302);
    const to = new URL(location(response), BASE);
    expect(to.pathname).toBe("/api/auth/google/callback");
    expect(to.origin).toBe(BASE);
    expect(to.searchParams.get("state")).toBe("est&ado=1#x"); // &, = e # não quebram a URL de volta
    expect(JSON.parse(Buffer.from(to.searchParams.get("code")!, "base64url").toString())).toEqual({
      sub: "g-9",
      email: "a@b.com",
      verified: true,
      name: "Ana",
    });
  });

  it("approve ignora um redirect_uri do pedido (não é um redirecionamento aberto)", async () => {
    const response = await getPlain(
      approve,
      "/api/auth/fake/approve?provider=google&state=x&sub=1&redirect_uri=https%3A%2F%2Fmal.com&next=https%3A%2F%2Fmal.com",
    );
    expect(location(response)).toMatch(/^\/api\/auth\/google\/callback\?/);
    expect(location(response)).not.toContain("mal.com");
  });

  it("approve recusa o que falta ou não presta (400)", async () => {
    for (const q of [
      "provider=github&state=x&sub=1",
      "provider=google&sub=1",
      "provider=google&state=x",
      `provider=google&state=x&sub=${"a".repeat(101)}`,
    ]) {
      expect((await getPlain(approve, `/api/auth/fake/approve?${q}`)).status, q).toBe(400);
    }
  });
});

describe("a volta com sucesso (modo login)", () => {
  it("Google novo: cria a conta, abre a sessão, apaga o cookie da ida e vai para o `next`", async () => {
    const { oauthCookie, backTo } = await authorizeAndApprove(
      "google",
      { sub: "g-1", email: "Ana@Exemplo.com", name: "Ana Souza" },
      { next: "/p/doze" },
    );
    const response = await comeBack("google", backTo, [oauthCookie]);

    expect(response.status).toBe(302);
    expect(location(response)).toBe("/p/doze");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(cookieNamed(response, "sereno_oauth")).toBe(
      "sereno_oauth=; Path=/api/auth; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    const session = cookieNamed(response, "sereno_session")!;
    expect(session).toMatch(
      /^sereno_session=[0-9a-zA-Z]{24}; Path=\/; Max-Age=34560000; HttpOnly; SameSite=Lax$/,
    );

    const found = await resolveSession(db, valueOf(session), NOW);
    expect(found?.user).toMatchObject({ email: "ana@exemplo.com", displayName: "Ana Souza" });
    expect(await db.select().from(authIdentities)).toMatchObject([
      { provider: "google", providerUserId: "g-1" },
    ]);
  });

  it("os dois Set-Cookie chegam (a sessão e o que apaga o cookie da ida)", async () => {
    const { oauthCookie, backTo } = await authorizeAndApprove("google", {
      email: "ana@exemplo.com",
    });
    const response = await comeBack("google", backTo, [oauthCookie]);
    expect(
      cookiesOf(response)
        .map((c) => c.split("=")[0])
        .sort(),
    ).toEqual(["sereno_oauth", "sereno_session"]);
  });

  it("voltar de novo com a mesma pessoa entra na mesma conta", async () => {
    const first = await authorizeAndApprove("google", { sub: "g-1", email: "ana@exemplo.com" });
    await comeBack("google", first.backTo, [first.oauthCookie]);
    const second = await authorizeAndApprove("google", { sub: "g-1", email: "ana@exemplo.com" });
    const response = await comeBack("google", second.backTo, [second.oauthCookie]);
    expect(location(response)).toBe("/conta");
    expect(await db.select().from(users)).toHaveLength(1);
    expect(await db.select().from(sessions)).toHaveLength(2);
  });

  it("Google com o e-mail de uma conta verificada liga a ela; sem a caixa de verificado, cria outra conta", async () => {
    const existing = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    const linked = await authorizeAndApprove("google", { sub: "g-1", email: "ana@exemplo.com" });
    const ok = await comeBack("google", linked.backTo, [linked.oauthCookie]);
    expect(
      (await resolveSession(db, valueOf(cookieNamed(ok, "sereno_session")), NOW))?.user.id,
    ).toBe(existing.id);

    const unproven = await authorizeAndApprove("google", {
      sub: "g-2",
      email: "ana@exemplo.com",
      verified: false,
    });
    const other = await comeBack("google", unproven.backTo, [unproven.oauthCookie]);
    expect(
      (await resolveSession(db, valueOf(cookieNamed(other, "sereno_session")), NOW))?.user.id,
    ).not.toBe(existing.id);
  });

  it("o `next` forjado no cookie não vira um redirecionamento para fora", async () => {
    const { oauthCookie, backTo } = await authorizeAndApprove("google", {
      email: "ana@exemplo.com",
    });
    const saved = readOauthCookie(new Headers({ cookie: `sereno_oauth=${valueOf(oauthCookie)}` }))!;
    const forged: OAuthCookie = { ...saved, next: "//mal.com" };
    const cookie = `sereno_oauth=${Buffer.from(JSON.stringify(forged)).toString("base64url")}`;
    const response = await get(callback, "google", backTo, { cookie });
    expect(location(response)).toBe("/conta");
  });

  it("anexa à conta os convites que o aparelho resgatou sem conta (cookies sereno_i_*)", async () => {
    const playlist = await seedPlaylist({ audience: "invite" });
    const deviceToken = newToken();
    const [invite] = await db
      .insert(invites)
      .values({
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: NOW,
        claimTokenHash: hashToken(deviceToken),
      })
      .returning();
    const { oauthCookie, backTo } = await authorizeAndApprove("google", {
      email: "ana@exemplo.com",
    });
    const response = await get(callback, "google", backTo, {
      cookie: `sereno_oauth=${valueOf(oauthCookie)}; sereno_i_uma-playlist=${deviceToken}`,
    });
    expect(response.status).toBe(302);
    const user = (await db.select().from(users))[0]!;
    const row = (await db.select().from(invites).where(eq(invites.id, invite!.id)))[0]!;
    expect(row.claimedUserId).toBe(user.id);
  });
});

describe("a volta que dá errado: sempre um redirecionamento com ?erro=, e o cookie da ida apagado", () => {
  const expectError = (response: Response, to: string) => {
    expect(response.status).toBe(302);
    expect(location(response)).toBe(to);
    expect(cookieNamed(response, "sereno_oauth")).toContain("Max-Age=0");
    expect(cookieNamed(response, "sereno_session")).toBeUndefined();
  };

  it("sem o cookie da ida: erro=state (um pedido forjado, ou outra janela)", async () => {
    const { backTo } = await authorizeAndApprove("google", { email: "ana@exemplo.com" });
    expectError(await comeBack("google", backTo, []), "/entrar?erro=state");
    expect(await db.select().from(users)).toHaveLength(0);
  });

  it("com o state da URL diferente do cookie: erro=state, e nada é criado", async () => {
    const { oauthCookie, backTo } = await authorizeAndApprove("google", {
      email: "ana@exemplo.com",
    });
    const tampered = backTo.replace(/state=[^&]+/, "state=AAAAAAAAAAAAAAAAAAAAAA");
    expectError(await comeBack("google", tampered, [oauthCookie]), "/entrar?erro=state");
    expect(await db.select().from(users)).toHaveLength(0);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("sem state na URL, ou sem code: erro=state", async () => {
    const { oauthCookie, backTo } = await authorizeAndApprove("google", {
      email: "ana@exemplo.com",
    });
    const url = new URL(backTo, BASE);
    expectError(
      await comeBack("google", `${url.pathname}?code=${url.searchParams.get("code")}`, [
        oauthCookie,
      ]),
      "/entrar?erro=state",
    );
    expectError(
      await comeBack("google", `${url.pathname}?state=${url.searchParams.get("state")}`, [
        oauthCookie,
      ]),
      "/entrar?erro=state",
    );
    expectError(await comeBack("google", url.pathname, [oauthCookie]), "/entrar?erro=state");
  });

  it("o cookie de um provedor não vale na volta de outro", async () => {
    const { oauthCookie, backTo } = await authorizeAndApprove("google", {
      email: "ana@exemplo.com",
    });
    expectError(
      await comeBack("facebook", backTo.replace("/google/", "/facebook/"), [oauthCookie]),
      "/entrar?erro=state",
    );
  });

  it("um cookie adulterado ou fora da forma: erro=state", async () => {
    const { backTo } = await authorizeAndApprove("google", { email: "ana@exemplo.com" });
    const response = await get(callback, "google", backTo, { cookie: "sereno_oauth=%%%nada" });
    expectError(response, "/entrar?erro=state");
  });

  it("a pessoa cancelou no provedor: erro=cancelado (até sem cookie)", async () => {
    expectError(
      await get(callback, "google", "/api/auth/google/callback?error=access_denied&state=x"),
      "/entrar?erro=cancelado",
    );
  });

  it("o provedor falhou (código que não vale): erro=provedor com o provedor, sem registrar o código", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const { oauthCookie, state } = await authorizeAndApprove("google", {
      email: "ana@exemplo.com",
    });
    const response = await comeBack(
      "google",
      `/api/auth/google/callback?code=codigo-que-nao-vale&state=${state}`,
      [oauthCookie],
    );
    expectError(response, "/entrar?erro=provedor&provedor=google");
    expect(spies.flatMap((s) => s.mock.calls)).toEqual([["oauth: falhou", { provider: "google" }]]);
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain("codigo-que-nao-vale");
  });

  it("Facebook com o e-mail de uma conta que já existe: erro=email-em-uso, sem ligar nem entrar", async () => {
    const existing = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    const { oauthCookie, backTo } = await authorizeAndApprove("facebook", {
      sub: "f-1",
      email: "ana@exemplo.com",
    });
    expectError(
      await comeBack("facebook", backTo, [oauthCookie]),
      "/entrar?erro=email-em-uso&provedor=facebook",
    );
    expect(await db.select().from(authIdentities)).toHaveLength(0);
    expect((await usersRepo.findById(db, existing.id))!.emailVerifiedAt).toEqual(NOW);
  });

  it("Facebook novo: a conta nasce sem e-mail", async () => {
    const { oauthCookie, backTo } = await authorizeAndApprove("facebook", {
      sub: "f-1",
      email: "ana@exemplo.com",
      name: "Ana F.",
    });
    const response = await comeBack("facebook", backTo, [oauthCookie]);
    expect(location(response)).toBe("/conta");
    expect((await db.select().from(users))[0]).toMatchObject({
      email: null,
      displayName: "Ana F.",
    });
  });
});

describe("a volta no modo `link` (Ligar o Google em Conta)", () => {
  async function loggedIn(email = "ana@exemplo.com") {
    const user = await usersRepo.insert(db, { email, displayName: "Ana", emailVerifiedAt: NOW });
    const token = await createSession(db, user.id, NOW);
    return { user, session: `sereno_session=${token}` };
  }
  const back = (
    provider: string,
    backTo: string,
    oauthCookie: string | undefined,
    session: string,
  ) =>
    get(callback, provider, backTo, { cookie: `sereno_oauth=${valueOf(oauthCookie)}; ${session}` });

  it("liga a identidade à conta da sessão e volta a /conta, sem abrir outra sessão", async () => {
    const { user, session } = await loggedIn();
    const { oauthCookie, backTo } = await authorizeAndApprove(
      "google",
      { sub: "g-1" },
      { mode: "link", cookie: session },
    );
    const response = await back("google", backTo, oauthCookie, session);
    expect(location(response)).toBe("/conta");
    expect(cookieNamed(response, "sereno_session")).toBeUndefined();
    expect(await db.select().from(authIdentities)).toMatchObject([
      { userId: user.id, provider: "google", providerUserId: "g-1" },
    ]);
    expect(await db.select().from(sessions)).toHaveLength(1);
  });

  it("identidade que já é de outra conta: /conta?erro=identidade-em-uso, e nada muda", async () => {
    const other = await usersRepo.insert(db, {
      email: "bia@exemplo.com",
      displayName: "Bia",
      emailVerifiedAt: NOW,
    });
    await db
      .insert(authIdentities)
      .values({ userId: other.id, provider: "google", providerUserId: "g-1" });
    const { session } = await loggedIn();
    const { oauthCookie, backTo } = await authorizeAndApprove(
      "google",
      { sub: "g-1" },
      { mode: "link", cookie: session },
    );
    const response = await back("google", backTo, oauthCookie, session);
    expect(location(response)).toBe("/conta?erro=identidade-em-uso&provedor=google");
    expect(await db.select().from(authIdentities)).toHaveLength(1);
  });

  it("a conta que já tem outro Google: /conta?erro=provedor-ja-ligado", async () => {
    const { user, session } = await loggedIn();
    await db
      .insert(authIdentities)
      .values({ userId: user.id, provider: "google", providerUserId: "g-antigo" });
    const { oauthCookie, backTo } = await authorizeAndApprove(
      "google",
      { sub: "g-2" },
      { mode: "link", cookie: session },
    );
    expect(location(await back("google", backTo, oauthCookie, session))).toBe(
      "/conta?erro=provedor-ja-ligado&provedor=google",
    );
  });

  it("a sessão que caiu no meio: vai para /entrar, sem ligar nada", async () => {
    const { session } = await loggedIn();
    const { oauthCookie, backTo } = await authorizeAndApprove(
      "google",
      { sub: "g-1" },
      { mode: "link", cookie: session },
    );
    const response = await get(callback, "google", backTo, {
      cookie: `sereno_oauth=${valueOf(oauthCookie)}`,
    }); // sem a sessão
    expect(location(response)).toBe("/entrar");
    expect(await db.select().from(authIdentities)).toHaveLength(0);
  });

  it("o erro no modo `link` volta a /conta, não a /entrar", async () => {
    const { session } = await loggedIn();
    const { oauthCookie, backTo } = await authorizeAndApprove(
      "google",
      { sub: "g-1" },
      { mode: "link", cookie: session },
    );
    const tampered = backTo.replace(/state=[^&]+/, "state=AAAAAAAAAAAAAAAAAAAAAA");
    expect(location(await back("google", tampered, oauthCookie, session))).toBe(
      "/conta?erro=state",
    );
    const cancelled = await get(
      callback,
      "google",
      "/api/auth/google/callback?error=access_denied",
      {
        cookie: `sereno_oauth=${valueOf(oauthCookie)}`,
      },
    );
    expect(location(cancelled)).toBe("/conta?erro=cancelado");
  });
});
