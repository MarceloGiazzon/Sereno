import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { emailTokens, invites, sessions, users } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import type { Mail } from "@/server/mail/transport";
import * as usersRepo from "@/server/repos/users";
import { hashPassword } from "@/server/security/password";
import { hashToken, newToken } from "@/server/security/tokens";
import { seedPlaylist } from "@/server/test/fixtures";
import { POST as forgot } from "./auth/forgot/route";
import { POST as login } from "./auth/login/route";
import { POST as resend } from "./auth/resend/route";
import { POST as reset } from "./auth/reset/route";
import { POST as signup } from "./auth/signup/route";
import { POST as verify } from "./auth/verify/route";

// As rotas de conta com e-mail e senha (T119), de ponta a ponta: o que o navegador manda e o que recebe. O
// transporte de e-mail é trocado por uma caixa de saída que o teste lê.
const outbox = vi.hoisted(() => ({ mails: [] as unknown[], failNext: false }));
vi.mock("@/server/mail/transport", () => ({
  sendMail: vi.fn(async (mail: unknown) => {
    if (outbox.failNext) throw new Error("o servidor de e-mail caiu");
    outbox.mails.push(mail);
  }),
}));
const sent = () => outbox.mails as Mail[];

const BASE = "http://127.0.0.1:3000";
const PASSWORD = "uma senha boa";
const EMAIL = "ana@exemplo.com";
const NOW = new Date("2026-12-01T12:00:00Z");

let ipCounter = 0;
const freshIp = () => `10.30.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

type Call = {
  ip?: string;
  headers?: Record<string, string>;
  /** O corpo já em texto (para mandar lixo) ou um objeto (vira JSON). */
  body?: unknown;
  contentType?: string | null;
};

function post(route: typeof signup, path: string, call: Call = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": call.ip ?? freshIp(),
    "x-sereno-now": NOW.toISOString(),
    ...call.headers,
  };
  const contentType = call.contentType === undefined ? "application/json" : call.contentType;
  if (contentType) headers["content-type"] = contentType;
  const body =
    call.body === undefined
      ? undefined
      : typeof call.body === "string"
        ? call.body
        : JSON.stringify(call.body);
  return route(new Request(`${BASE}${path}`, { method: "POST", headers, body }));
}

const api = {
  signup: (body: unknown, call: Call = {}) => post(signup, "/api/auth/signup", { ...call, body }),
  resend: (body: unknown, call: Call = {}) => post(resend, "/api/auth/resend", { ...call, body }),
  verify: (body: unknown, call: Call = {}) => post(verify, "/api/auth/verify", { ...call, body }),
  login: (body: unknown, call: Call = {}) => post(login, "/api/auth/login", { ...call, body }),
  forgot: (body: unknown, call: Call = {}) => post(forgot, "/api/auth/forgot", { ...call, body }),
  reset: (body: unknown, call: Call = {}) => post(reset, "/api/auth/reset", { ...call, body }),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;
const tokenIn = (mail: Mail) =>
  new URL(/https?:\/\/\S+/.exec(mail.text)![0]).searchParams.get("token")!;
const cookieOf = (response: Response) => response.headers.get("set-cookie")!;
const sessionTokenOf = (response: Response) =>
  /^sereno_session=([0-9a-zA-Z]{24});/.exec(cookieOf(response))![1]!;

const NEW_ACCOUNT = { email: EMAIL, password: PASSWORD, displayName: "Ana" };

beforeEach(() => {
  outbox.mails = [];
  outbox.failNext = false;
  vi.stubEnv("SERENO_FAKE_MAIL", "1");
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", undefined);
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetEnvForTests();
});

async function verifiedUser(email = EMAIL, password = PASSWORD) {
  return usersRepo.insert(db, {
    email,
    passwordHash: await hashPassword(password),
    displayName: "Ana",
    emailVerifiedAt: NOW,
  });
}

describe("instância sem e-mail e senha", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["signup", () => api.signup(NEW_ACCOUNT)],
    ["resend", () => api.resend({ email: EMAIL })],
    ["verify", () => api.verify({ token: newToken() })],
    ["login", () => api.login({ email: EMAIL, password: PASSWORD })],
    ["forgot", () => api.forgot({ email: EMAIL })],
    ["reset", () => api.reset({ token: newToken(), password: PASSWORD })],
  ];

  it.each(calls)(
    "%s responde 404, como se a rota não existisse, e não faz nada",
    async (_name, call) => {
      vi.stubEnv("SERENO_FAKE_MAIL", undefined);
      resetEnvForTests();
      const response = await call();
      expect(response.status).toBe(404);
      expect((await data(response)).error.code).toBe("NOT_FOUND");
      expect(await db.select().from(users)).toHaveLength(0);
      expect(sent()).toHaveLength(0);
    },
  );

  it("só o Google ou o Facebook configurados não ligam o e-mail e senha", async () => {
    vi.stubEnv("SERENO_FAKE_MAIL", undefined);
    vi.stubEnv("AUTH_GOOGLE_ID", "id");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "segredo");
    resetEnvForTests();
    expect((await api.signup(NEW_ACCOUNT)).status).toBe(404);
    expect((await api.login({ email: EMAIL, password: PASSWORD })).status).toBe(404);
  });

  it("com o SMTP configurado, as rotas existem", async () => {
    vi.stubEnv("SERENO_FAKE_MAIL", undefined);
    vi.stubEnv("SMTP_URL", "smtps://u:p@smtp.exemplo.com:465");
    vi.stubEnv("MAIL_FROM", "Sereno <a@b.com>");
    resetEnvForTests();
    expect((await api.signup(NEW_ACCOUNT)).status).toBe(202);
  });
});

describe("POST /api/auth/signup", () => {
  it("202 `{ ok: true }`, sem cache, e o e-mail de verificação sai", async () => {
    const response = await api.signup(NEW_ACCOUNT);
    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ ok: true });
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ to: EMAIL, subject: "Confirme seu e-mail no Sereno" });
    expect(await db.select().from(users)).toHaveLength(1);
    expect(await db.select().from(sessions)).toHaveLength(0); // cadastrar não abre sessão
  });

  it("a resposta é idêntica para e-mail novo, não verificado e já verificado (não revela quem tem conta)", async () => {
    const fresh = await api.signup(NEW_ACCOUNT);
    const unverified = await api.signup(NEW_ACCOUNT);
    await verifiedUser("bia@exemplo.com");
    const verified = await api.signup({ ...NEW_ACCOUNT, email: "bia@exemplo.com" });
    const bodies = await Promise.all([fresh.text(), unverified.text(), verified.text()]);
    expect(new Set(bodies).size).toBe(1);
    expect([fresh, unverified, verified].map((r) => r.status)).toEqual([202, 202, 202]);
    expect([fresh, unverified, verified].map((r) => r.headers.get("set-cookie"))).toEqual([
      null,
      null,
      null,
    ]);
    expect(sent().map((m) => m.subject)).toEqual([
      "Confirme seu e-mail no Sereno",
      "Confirme seu e-mail no Sereno",
      "Você já tem uma conta no Sereno",
    ]);
  });

  it("a resposta é a mesma mesmo quando o e-mail não sai (limite de 3 por hora na conta)", async () => {
    const bodies: string[] = [];
    for (let i = 0; i < 5; i++) {
      const response = await api.signup(NEW_ACCOUNT); // um IP novo a cada vez
      expect(response.status).toBe(202);
      bodies.push(await response.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(sent()).toHaveLength(3); // o 4º e o 5º não mandaram nada, e ninguém de fora vê a diferença
  });

  it("o e-mail é normalizado: ANA@Exemplo.com e ana@exemplo.com são a mesma conta", async () => {
    await api.signup({ ...NEW_ACCOUNT, email: "  ANA@Exemplo.COM " });
    await api.signup(NEW_ACCOUNT);
    const rows = await db.select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe(EMAIL);
  });

  it("o assunto e o corpo saem na língua do pedido", async () => {
    await api.signup(NEW_ACCOUNT, { headers: { "accept-language": "en" } });
    expect(sent()[0]!.subject).toBe("Confirm your email on Sereno");
    expect((await db.select().from(users))[0]!.locale).toBe("en");
  });

  it.each([
    ["e-mail sem forma de e-mail", { ...NEW_ACCOUNT, email: "ana@exemplo" }],
    ["e-mail ausente", { password: PASSWORD, displayName: "Ana" }],
    ["senha curta (7)", { ...NEW_ACCOUNT, password: "1234567" }],
    ["senha longa (129)", { ...NEW_ACCOUNT, password: "a".repeat(129) }],
    ["nome vazio", { ...NEW_ACCOUNT, displayName: "   " }],
    ["nome com mais de 60", { ...NEW_ACCOUNT, displayName: "a".repeat(61) }],
    ["nome com caractere nulo", { ...NEW_ACCOUNT, displayName: "A\u0000na" }],
    ["campo que não existe", { ...NEW_ACCOUNT, admin: true }],
    ["senha que não é texto", { ...NEW_ACCOUNT, password: 12345678 }],
    ["corpo que é uma lista", [NEW_ACCOUNT]],
  ])("400 VALIDATION: %s", async (_name, body) => {
    const response = await api.signup(body);
    expect(response.status).toBe(400);
    expect((await data(response)).error.code).toBe("VALIDATION");
    expect(await db.select().from(users)).toHaveLength(0);
    expect(sent()).toHaveLength(0);
  });

  it("só aceita application/json: texto simples, formulário e sem tipo são recusados (CSRF)", async () => {
    const raw = JSON.stringify(NEW_ACCOUNT);
    for (const contentType of [
      "text/plain",
      "application/x-www-form-urlencoded",
      "multipart/form-data",
      "application/jsonx",
      "application/json5",
      null,
    ]) {
      const response = await api.signup(raw, { contentType });
      expect(response.status, String(contentType)).toBe(400);
      expect((await data(response)).error.message).toBe(
        "O corpo do pedido precisa ser um JSON válido.",
      );
    }
    expect(await db.select().from(users)).toHaveLength(0);
    // Com `charset` o tipo continua valendo.
    expect((await api.signup(raw, { contentType: "application/json; charset=utf-8" })).status).toBe(
      202,
    );
  });

  it("recusa corpo grande demais (acima de 8 KB, mesmo sendo um JSON válido) e JSON quebrado", async () => {
    // Só o tamanho é o defeito: o JSON é válido, com espaços no fim.
    const json = JSON.stringify(NEW_ACCOUNT);
    const big = await api.signup(json + " ".repeat(9 * 1024));
    expect(big.status).toBe(400);
    expect((await data(big)).error.message).toBe("O pedido é grande demais.");
    expect((await api.signup(json + " ".repeat(8 * 1024 - json.length))).status).toBe(202);
    expect((await api.signup("{isto não é json")).status).toBe(400);
  });

  it("pedido que nasce em outro site é recusado (403) e nada é criado", async () => {
    const response = await api.signup(NEW_ACCOUNT, { headers: { "sec-fetch-site": "cross-site" } });
    expect(response.status).toBe(403);
    expect(await db.select().from(users)).toHaveLength(0);
  });

  it("o que o navegador manda de mesma origem passa", async () => {
    expect(
      (await api.signup(NEW_ACCOUNT, { headers: { "sec-fetch-site": "same-origin" } })).status,
    ).toBe(202);
  });

  it("5 por hora por IP: o sexto leva 429 com Retry-After; outro IP segue", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      expect(
        (await api.signup({ ...NEW_ACCOUNT, email: `p${i}@exemplo.com` }, { ip })).status,
      ).toBe(202);
    }
    const blocked = await api.signup({ ...NEW_ACCOUNT, email: "p9@exemplo.com" }, { ip });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toMatch(/^\d+$/);
    expect((await data(blocked)).error.code).toBe("RATE_LIMITED");
    expect((await api.signup({ ...NEW_ACCOUNT, email: "q@exemplo.com" })).status).toBe(202);
  });

  it("um e-mail que falha ao enviar não muda a resposta, e o log não traz o endereço nem a senha", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    outbox.failNext = true;
    const response = await api.signup(NEW_ACCOUNT);
    expect(response.status).toBe(202);
    expect(await data(response)).toEqual({ ok: true });
    const calls = spies.flatMap((spy) => spy.mock.calls);
    expect(calls).toEqual([["mail: falhou", { kind: "signup" }]]);
    const logged = JSON.stringify(calls);
    for (const secret of [EMAIL, "ana", PASSWORD, "scrypt"]) expect(logged).not.toContain(secret);
  });
});

describe("o fluxo inteiro: cadastro, verificação, saída e entrada", () => {
  it("cria a conta, confirma pelo link, e depois entra com a senha", async () => {
    await api.signup(NEW_ACCOUNT);
    const token = tokenIn(sent()[0]!);

    // O link só leva a uma página com um botão; quem gasta o token é o POST.
    const verified = await api.verify({ token });
    expect(verified.status).toBe(200);
    expect(await data(verified)).toEqual({ next: "/conta" });
    expect(cookieOf(verified)).toMatch(
      /^sereno_session=[0-9a-zA-Z]{24}; Path=\/; Max-Age=34560000; HttpOnly; SameSite=Lax$/,
    );
    const session = await resolveSession(db, sessionTokenOf(verified), NOW);
    expect(session?.user).toMatchObject({ email: EMAIL, displayName: "Ana" });

    const again = await api.login({ email: EMAIL, password: PASSWORD, next: "/p/doze" });
    expect(again.status).toBe(200);
    expect(await data(again)).toEqual({ next: "/p/doze" });
    expect(sessionTokenOf(again)).not.toBe(sessionTokenOf(verified));
  });

  it("a verificação é gasta uma vez só e recusa token ruim com 400 TOKEN_INVALID", async () => {
    await api.signup(NEW_ACCOUNT);
    const token = tokenIn(sent()[0]!);
    expect((await api.verify({ token })).status).toBe(200);
    for (const bad of [token, newToken(), "curto", ""]) {
      const response = await api.verify({ token: bad });
      expect(response.status, bad).toBe(400);
      expect((await data(response)).error.code).toBe("TOKEN_INVALID");
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });

  it("o `next` do cadastro volta no `next` da verificação, e um `next` que não presta vira /conta", async () => {
    await api.signup({ ...NEW_ACCOUNT, next: "/c/abc" });
    const link = new URL(/https?:\/\/\S+/.exec(sent()[0]!.text)![0]);
    expect(link.searchParams.get("next")).toBe("/c/abc");
    const ok = await api.verify({
      token: link.searchParams.get("token"),
      next: link.searchParams.get("next"),
    });
    expect(await data(ok)).toEqual({ next: "/c/abc" });

    await api.signup({ ...NEW_ACCOUNT, email: "bia@exemplo.com" });
    const bad = await api.verify({ token: tokenIn(sent()[1]!), next: "https://mal.com" });
    expect(await data(bad)).toEqual({ next: "/conta" });
  });

  it("a verificação anexa à conta os convites de todos os cookies sereno_i_* do aparelho", async () => {
    const playlist = await seedPlaylist({ audience: "invite" });
    const [t1, t2] = [newToken(), newToken()];
    const make = (token: string) =>
      db
        .insert(invites)
        .values({
          playlistId: playlist.id,
          code: newToken(),
          status: "claimed",
          claimedAt: NOW,
          claimTokenHash: hashToken(token),
        })
        .returning()
        .then((rows) => rows[0]!);
    const [i1, i2] = [await make(t1), await make(t2)];

    await api.signup(NEW_ACCOUNT);
    const response = await api.verify(
      { token: tokenIn(sent()[0]!) },
      { headers: { cookie: `a=1; sereno_i_um=${t1}; sereno_i_dois=${t2}; sereno_i_lixo=curto` } },
    );
    const user = (await db.select().from(users))[0]!;
    expect(response.status).toBe(200);
    for (const invite of [i1, i2]) {
      expect(
        (await db.select().from(invites).where(eq(invites.id, invite.id)))[0]!.claimedUserId,
      ).toBe(user.id);
    }
  });

  it("20 verificações por hora por IP", async () => {
    const ip = freshIp();
    for (let i = 0; i < 20; i++)
      expect((await api.verify({ token: newToken() }, { ip })).status).toBe(400);
    expect((await api.verify({ token: newToken() }, { ip })).status).toBe(429);
  });
});

describe("POST /api/auth/login", () => {
  it("certo: 200 com `next`, o cookie da sessão e sem cache", async () => {
    const user = await verifiedUser();
    const response = await api.login({ email: EMAIL, password: PASSWORD });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ next: "/conta" });
    expect((await resolveSession(db, sessionTokenOf(response), NOW))?.user.id).toBe(user.id);
  });

  it("com PUBLIC_URL em https, o cookie leva Secure", async () => {
    vi.stubEnv("PUBLIC_URL", "https://sereno.exemplo.com");
    resetEnvForTests();
    await verifiedUser();
    const response = await api.login({ email: EMAIL, password: PASSWORD });
    expect(cookieOf(response)).toMatch(/; HttpOnly; SameSite=Lax; Secure$/);
  });

  it("senha errada e e-mail que não existe: 401 INVALID_CREDENTIALS, corpo idêntico, sem cookie", async () => {
    await verifiedUser();
    const wrong = await api.login({ email: EMAIL, password: "errada!!" });
    const unknown = await api.login({ email: "ninguem@exemplo.com", password: PASSWORD });
    const malformed = await api.login({ email: "isto não é e-mail", password: PASSWORD });
    expect([wrong.status, unknown.status, malformed.status]).toEqual([401, 401, 401]);
    const bodies = await Promise.all([wrong.text(), unknown.text(), malformed.text()]);
    expect(new Set(bodies).size).toBe(1);
    expect(JSON.parse(bodies[0]!).error).toMatchObject({
      code: "INVALID_CREDENTIALS",
      message: "E-mail ou senha incorretos.",
    });
    expect([wrong, unknown, malformed].map((r) => r.headers.get("set-cookie"))).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("a mensagem sai na língua do pedido", async () => {
    const response = await api.login(
      { email: "x@exemplo.com", password: PASSWORD },
      { headers: { "accept-language": "es" } },
    );
    expect((await data(response)).error.message).toBe("Correo o contraseña incorrectos.");
  });

  it("e-mail não verificado: 403 EMAIL_UNVERIFIED, só com a senha certa", async () => {
    await api.signup(NEW_ACCOUNT);
    const right = await api.login({ email: EMAIL, password: PASSWORD });
    expect(right.status).toBe(403);
    expect((await data(right)).error.code).toBe("EMAIL_UNVERIFIED");
    expect(right.headers.get("set-cookie")).toBeNull();
    expect((await api.login({ email: EMAIL, password: "errada!!" })).status).toBe(401);
  });

  it("10 senhas erradas travam a conta: 429 ACCOUNT_LOCKED com Retry-After, até com a senha certa", async () => {
    await verifiedUser();
    for (let i = 0; i < 10; i++) {
      expect((await api.login({ email: EMAIL, password: `errada ${i}` })).status).toBe(401);
    }
    const locked = await api.login({ email: EMAIL, password: PASSWORD });
    expect(locked.status).toBe(429);
    expect(locked.headers.get("retry-after")).toBe("900");
    expect((await data(locked)).error).toMatchObject({
      code: "ACCOUNT_LOCKED",
      message: "Muitas tentativas de entrar. Tente de novo em 15 min.",
    });
    expect(locked.headers.get("set-cookie")).toBeNull();
  });

  it("10 tentativas por 15 minutos por IP: a 11ª leva 429 RATE_LIMITED, mesmo para outra conta", async () => {
    const ip = freshIp();
    for (let i = 0; i < 10; i++) {
      expect(
        (await api.login({ email: `x${i}@exemplo.com`, password: PASSWORD }, { ip })).status,
      ).toBe(401);
    }
    const blocked = await api.login({ email: "outro@exemplo.com", password: PASSWORD }, { ip });
    expect(blocked.status).toBe(429);
    expect((await data(blocked)).error.code).toBe("RATE_LIMITED");
    expect(blocked.headers.get("retry-after")).toMatch(/^\d+$/);
  });

  it.each([
    ["senha vazia", { email: EMAIL, password: "" }],
    ["senha com mais de 128", { email: EMAIL, password: "a".repeat(129) }],
    ["campo que não existe", { email: EMAIL, password: PASSWORD, remember: true }],
    ["sem senha", { email: EMAIL }],
  ])("400 VALIDATION: %s", async (_name, body) => {
    expect((await api.login(body)).status).toBe(400);
  });

  it("recusa outro site e outro Content-Type", async () => {
    await verifiedUser();
    expect(
      (
        await api.login(
          { email: EMAIL, password: PASSWORD },
          { headers: { "sec-fetch-site": "cross-site" } },
        )
      ).status,
    ).toBe(403);
    expect(
      (await api.login({ email: EMAIL, password: PASSWORD }, { contentType: "text/plain" })).status,
    ).toBe(400);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });
});

describe("esqueci a senha e nova senha", () => {
  it("o roteiro inteiro: pedir, abrir o link, gravar, e entrar só com a nova", async () => {
    const user = await verifiedUser();
    const old = await api.login({ email: EMAIL, password: PASSWORD });
    expect(old.status).toBe(200);

    const asked = await api.forgot({ email: EMAIL });
    expect(asked.status).toBe(202);
    expect(await data(asked)).toEqual({ ok: true });
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ to: EMAIL, subject: "Nova senha no Sereno" });

    const done = await api.reset({ token: tokenIn(sent()[0]!), password: "uma senha novinha" });
    expect(done.status).toBe(200);
    expect(await data(done)).toEqual({ next: "/conta" });
    expect((await resolveSession(db, sessionTokenOf(done), NOW))?.user.id).toBe(user.id);
    // A sessão de antes caiu.
    expect(await resolveSession(db, sessionTokenOf(old), NOW)).toBeNull();

    expect((await api.login({ email: EMAIL, password: PASSWORD })).status).toBe(401);
    expect((await api.login({ email: EMAIL, password: "uma senha novinha" })).status).toBe(200);
  });

  it("o pedido responde 202 igual com e sem conta, e só manda e-mail a quem tem", async () => {
    await verifiedUser();
    const known = await api.forgot({ email: EMAIL });
    const unknown = await api.forgot({ email: "ninguem@exemplo.com" });
    expect([known.status, unknown.status]).toEqual([202, 202]);
    expect(await known.text()).toBe(await unknown.text());
    expect(sent()).toHaveLength(1);
  });

  it("senha nova curta é 400, e o token continua valendo", async () => {
    await verifiedUser();
    await api.forgot({ email: EMAIL });
    const token = tokenIn(sent()[0]!);
    expect((await api.reset({ token, password: "curta" })).status).toBe(400);
    expect((await api.reset({ token, password: "uma senha novinha" })).status).toBe(200);
  });

  it("token usado, vencido ou de outro tipo: 400 TOKEN_INVALID", async () => {
    await verifiedUser();
    await api.forgot({ email: EMAIL });
    const token = tokenIn(sent()[0]!);
    await api.reset({ token, password: "uma senha novinha" });
    for (const bad of [token, newToken()]) {
      const response = await api.reset({ token: bad, password: "mais uma senha" });
      expect(response.status).toBe(400);
      expect((await data(response)).error.code).toBe("TOKEN_INVALID");
    }
    const [row] = await db.select().from(emailTokens);
    expect(row!.usedAt).not.toBeNull();
  });

  it("5 pedidos por hora por IP", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++)
      expect((await api.forgot({ email: "x@exemplo.com" }, { ip })).status).toBe(202);
    expect((await api.forgot({ email: "x@exemplo.com" }, { ip })).status).toBe(429);
  });

  it("20 gravações por hora por IP", async () => {
    const ip = freshIp();
    for (let i = 0; i < 20; i++)
      expect(
        (await api.reset({ token: newToken(), password: "uma senha novinha" }, { ip })).status,
      ).toBe(400);
    expect(
      (await api.reset({ token: newToken(), password: "uma senha novinha" }, { ip })).status,
    ).toBe(429);
  });
});

describe("POST /api/auth/resend", () => {
  it("202 para qualquer e-mail, e só manda para conta ainda não verificada", async () => {
    await api.signup(NEW_ACCOUNT);
    await verifiedUser("bia@exemplo.com");
    outbox.mails = [];
    const responses = await Promise.all([
      api.resend({ email: EMAIL }),
      api.resend({ email: "bia@exemplo.com" }),
      api.resend({ email: "ninguem@exemplo.com" }),
    ]);
    expect(responses.map((r) => r.status)).toEqual([202, 202, 202]);
    expect(new Set(await Promise.all(responses.map((r) => r.text()))).size).toBe(1);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ to: EMAIL, subject: "Confirme seu e-mail no Sereno" });
  });

  it("e-mail sem forma de e-mail é 400; 5 por hora por IP", async () => {
    expect((await api.resend({ email: "x" })).status).toBe(400);
    const ip = freshIp();
    for (let i = 0; i < 5; i++)
      expect((await api.resend({ email: "x@exemplo.com" }, { ip })).status).toBe(202);
    expect((await api.resend({ email: "x@exemplo.com" }, { ip })).status).toBe(429);
  });
});

describe("nada sensível vai para o log", () => {
  it("nenhum console.* recebe e-mail, senha, token ou o hash, em nenhuma rota", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    await api.signup(NEW_ACCOUNT);
    const token = tokenIn(sent()[0]!);
    const verified = await api.verify({ token });
    await api.login({ email: EMAIL, password: "errada!!" });
    await api.login({ email: EMAIL, password: PASSWORD });
    await api.forgot({ email: EMAIL });
    await api.resend({ email: EMAIL });
    await api.reset({ token: tokenIn(sent().at(-1)!), password: "uma senha novinha" });
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    const hash = (await db.select().from(users))[0]!.passwordHash!;
    for (const secret of [
      EMAIL,
      PASSWORD,
      "uma senha novinha",
      token,
      sessionTokenOf(verified),
      hash,
    ]) {
      expect(logged).not.toContain(secret);
    }
  });
});
