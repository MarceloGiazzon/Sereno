import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, resolveSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import {
  authIdentities,
  emailTokens,
  invites,
  playlists,
  sessions,
  tracks,
  users,
} from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import type { Mail } from "@/server/mail/transport";
import * as usersRepo from "@/server/repos/users";
import { hashPassword, verifyPassword } from "@/server/security/password";
import { hashToken, newToken } from "@/server/security/tokens";
import { seedPlaylist } from "@/server/test/fixtures";
import { DELETE as deleteIdentity } from "./me/identities/[provider]/route";
import { POST as addEmail } from "./me/email/route";
import { POST as logoutAll } from "./me/logout-all/route";
import { POST as changePassword } from "./me/password/route";
import { DELETE as deleteMe, GET as getMe, PATCH as patchMe } from "./me/route";

// As rotas de `/api/me/*` (T123), de ponta a ponta. O transporte de e-mail é trocado por uma caixa de saída.
const outbox = vi.hoisted(() => ({ mails: [] as unknown[] }));
vi.mock("@/server/mail/transport", () => ({
  sendMail: vi.fn(async (mail: unknown) => {
    outbox.mails.push(mail);
  }),
}));
const sent = () => outbox.mails as Mail[];

const BASE = "http://127.0.0.1:3000";
const NOW = new Date("2026-12-01T12:00:00Z");
const PASSWORD = "uma senha boa";

let ipCounter = 0;
const freshIp = () => `10.50.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

type Call = {
  cookie?: string;
  body?: unknown;
  contentType?: string | null;
  headers?: Record<string, string>;
};

function request(method: string, path: string, call: Call = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": freshIp(),
    "x-sereno-now": NOW.toISOString(),
    ...call.headers,
  };
  if (call.cookie) headers.cookie = call.cookie;
  const contentType = call.contentType === undefined ? "application/json" : call.contentType;
  if (contentType && call.body !== undefined) headers["content-type"] = contentType;
  return new Request(`${BASE}${path}`, {
    method,
    headers,
    body:
      call.body === undefined
        ? undefined
        : typeof call.body === "string"
          ? call.body
          : JSON.stringify(call.body),
  });
}
const ctx = (provider: string) => ({ params: Promise.resolve({ provider }) });

const api = {
  get: (call?: Call) => getMe(request("GET", "/api/me", call)),
  patch: (body: unknown, call: Call = {}) =>
    patchMe(request("PATCH", "/api/me", { ...call, body })),
  del: (body: unknown, call: Call = {}) =>
    deleteMe(request("DELETE", "/api/me", { ...call, body })),
  password: (body: unknown, call: Call = {}) =>
    changePassword(request("POST", "/api/me/password", { ...call, body })),
  email: (body: unknown, call: Call = {}) =>
    addEmail(request("POST", "/api/me/email", { ...call, body })),
  logoutAll: (call?: Call) => logoutAll(request("POST", "/api/me/logout-all", call)),
  unlink: (provider: string, call?: Call) =>
    deleteIdentity(request("DELETE", `/api/me/identities/${provider}`, call), ctx(provider)),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;

beforeEach(() => {
  outbox.mails = [];
  vi.stubEnv("SERENO_FAKE_MAIL", "1");
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", undefined);
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function account(over: Partial<typeof users.$inferInsert> = {}) {
  const user = await usersRepo.insert(db, {
    email: "ana@exemplo.com",
    passwordHash: await hashPassword(PASSWORD),
    displayName: "Ana Souza",
    emailVerifiedAt: NOW,
    ...over,
  });
  const token = await createSession(db, user.id, NOW);
  return { user, token, cookie: `sereno_session=${token}` };
}
const identityOf = (userId: string, provider: "google" | "facebook", sub = `${provider}-1`) =>
  db.insert(authIdentities).values({ userId, provider, providerUserId: sub, email: null });

describe("sem sessão: 401 UNAUTHENTICATED em toda rota de /api/me/*", () => {
  const calls: [string, (call?: Call) => Promise<Response>][] = [
    ["GET /api/me", (c) => api.get(c)],
    ["PATCH /api/me", (c) => api.patch({ displayName: "x" }, c)],
    ["DELETE /api/me", (c) => api.del({ confirm: "x", deletePlaylists: false }, c)],
    ["POST /api/me/password", (c) => api.password({ newPassword: "12345678" }, c)],
    ["POST /api/me/email", (c) => api.email({ email: "a@b.com" }, c)],
    ["POST /api/me/logout-all", (c) => api.logoutAll(c)],
    ["DELETE /api/me/identities/google", (c) => api.unlink("google", c)],
  ];

  it.each(calls)("%s", async (_name, call) => {
    for (const cookie of [undefined, "sereno_session=curto", `sereno_session=${newToken()}`]) {
      const response = await call(cookie ? { cookie } : {});
      expect(response.status, String(cookie)).toBe(401);
      expect((await data(response)).error.code).toBe("UNAUTHENTICATED");
    }
  });

  it("uma sessão vencida (31 dias parada) também", async () => {
    const { cookie } = await account();
    const response = await api.get({
      cookie,
      headers: { "x-sereno-now": new Date(NOW.getTime() + 31 * 86_400_000).toISOString() },
    });
    expect(response.status).toBe(401);
  });

  it("e nada foi mudado nem apagado", async () => {
    const { user } = await account();
    await api.patch({ displayName: "Intruso" });
    await api.del({ confirm: "ana@exemplo.com", deletePlaylists: true });
    expect((await usersRepo.findById(db, user.id))!.displayName).toBe("Ana Souza");
  });
});

describe("GET /api/me", () => {
  it("devolve a AccountView, sem cache e sem nenhum segredo", async () => {
    const { user, cookie } = await account();
    await identityOf(user.id, "google");
    await seedPlaylist({ ownerUserId: user.id });
    await seedPlaylist({ ownerUserId: user.id });
    const response = await api.get({ cookie });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await data(response);
    expect(body).toEqual({
      displayName: "Ana Souza",
      email: "ana@exemplo.com",
      emailVerified: true,
      locale: "pt-BR",
      hasPassword: true,
      identities: [{ provider: "google", email: null }],
      available: { password: true, google: false, facebook: false },
      ownedPlaylists: 2,
    });
    const text = JSON.stringify(body);
    for (const secret of [user.id, "scrypt", "passwordHash", cookie.split("=")[1]!])
      expect(text).not.toContain(secret);
  });

  it("`available` mostra as formas de entrar que a instância tem", async () => {
    vi.stubEnv("SERENO_FAKE_OAUTH", "1");
    resetEnvForTests();
    const { cookie } = await account();
    expect((await data(await api.get({ cookie }))).available).toEqual({
      password: true,
      google: true,
      facebook: true,
    });
  });

  it("funciona mesmo que a instância tenha desligado todas as formas de entrar depois", async () => {
    const { cookie } = await account();
    vi.stubEnv("SERENO_FAKE_MAIL", undefined);
    resetEnvForTests();
    expect((await api.get({ cookie })).status).toBe(200);
  });

  it("só conta as playlists da própria conta", async () => {
    const { user, cookie } = await account();
    const other = await usersRepo.insert(db, { email: "bia@exemplo.com", displayName: "Bia" });
    await seedPlaylist({ ownerUserId: user.id });
    await seedPlaylist({ ownerUserId: other.id });
    await seedPlaylist();
    expect((await data(await api.get({ cookie }))).ownedPlaylists).toBe(1);
  });
});

describe("PATCH /api/me", () => {
  it("muda o nome (aparado) e a língua, e devolve a view", async () => {
    const { user, cookie } = await account();
    const response = await api.patch({ displayName: "  Ana Maria  ", locale: "en" }, { cookie });
    expect(response.status).toBe(200);
    expect(await data(response)).toMatchObject({ displayName: "Ana Maria", locale: "en" });
    expect(await usersRepo.findById(db, user.id)).toMatchObject({
      displayName: "Ana Maria",
      locale: "en",
    });
  });

  it("um campo só, e um corpo vazio não muda nada", async () => {
    const { user, cookie } = await account();
    await api.patch({ locale: "es" }, { cookie });
    expect(await usersRepo.findById(db, user.id)).toMatchObject({
      displayName: "Ana Souza",
      locale: "es",
    });
    const before = (await usersRepo.findById(db, user.id))!;
    expect((await api.patch({}, { cookie })).status).toBe(200);
    expect((await usersRepo.findById(db, user.id))!.updatedAt).toEqual(before.updatedAt);
  });

  it.each([
    ["nome vazio", { displayName: "" }],
    ["nome de espaços", { displayName: "   " }],
    ["nome com mais de 60", { displayName: "a".repeat(61) }],
    ["nome com caractere nulo", { displayName: "A\u0000na" }],
    ["língua desconhecida", { locale: "fr" }],
    ["campo que não existe", { email: "outro@exemplo.com" }],
    ["senha por aqui", { passwordHash: "x" }],
  ])("400: %s", async (_name, body) => {
    const { user, cookie } = await account();
    const response = await api.patch(body, { cookie });
    expect(response.status).toBe(400);
    expect(await usersRepo.findById(db, user.id)).toMatchObject({
      displayName: "Ana Souza",
      email: "ana@exemplo.com",
    });
  });

  it("recusa outro site e outro Content-Type", async () => {
    const { cookie } = await account();
    expect(
      (
        await api.patch(
          { displayName: "x" },
          { cookie, headers: { "sec-fetch-site": "cross-site" } },
        )
      ).status,
    ).toBe(403);
    expect(
      (await api.patch(JSON.stringify({ displayName: "x" }), { cookie, contentType: "text/plain" }))
        .status,
    ).toBe(400);
  });
});

describe("POST /api/me/password", () => {
  it("troca a senha: a antiga deixa de valer, a nova entra, as outras sessões caem e vem um cookie novo", async () => {
    const { user, cookie, token } = await account();
    const other = await createSession(db, user.id, NOW);
    const response = await api.password(
      { currentPassword: PASSWORD, newPassword: "uma senha novinha" },
      { cookie },
    );
    expect(response.status).toBe(200);
    expect((await data(response)).hasPassword).toBe(true);

    const set = response.headers.get("set-cookie")!;
    expect(set).toMatch(
      /^sereno_session=[0-9a-zA-Z]{24}; Path=\/; Max-Age=34560000; HttpOnly; SameSite=Lax$/,
    );
    const fresh = /sereno_session=([0-9a-zA-Z]{24})/.exec(set)![1]!;
    expect(fresh).not.toBe(token);
    expect(await resolveSession(db, token, NOW)).toBeNull(); // a de antes, deste aparelho, também caiu
    expect(await resolveSession(db, other, NOW)).toBeNull();
    expect((await resolveSession(db, fresh, NOW))?.user.id).toBe(user.id);
    const row = (await usersRepo.findById(db, user.id))!;
    expect(await verifyPassword("uma senha novinha", row.passwordHash!)).toBe(true);
    expect(await verifyPassword(PASSWORD, row.passwordHash!)).toBe(false);
  });

  it("trocar a senha zera o contador de erros e a trava", async () => {
    const { user, cookie } = await account({ failedLoginCount: 4 });
    expect(
      (
        await api.password(
          { currentPassword: PASSWORD, newPassword: "uma senha novinha" },
          { cookie },
        )
      ).status,
    ).toBe(200);
    expect(await usersRepo.findById(db, user.id)).toMatchObject({
      failedLoginCount: 0,
      lockedUntil: null,
    });
  });

  it("conta travada não troca a senha, nem com a atual certa", async () => {
    const { user, cookie } = await account({ lockedUntil: new Date(NOW.getTime() + 600_000) });
    const response = await api.password(
      { currentPassword: PASSWORD, newPassword: "uma senha novinha" },
      { cookie },
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("600");
    expect(
      await verifyPassword(PASSWORD, (await usersRepo.findById(db, user.id))!.passwordHash!),
    ).toBe(true);
  });

  it("senha atual errada: 401 INVALID_CREDENTIALS, nada muda e a sessão continua", async () => {
    const { user, cookie, token } = await account();
    const response = await api.password(
      { currentPassword: "errada!!", newPassword: "uma senha novinha" },
      { cookie },
    );
    expect(response.status).toBe(401);
    expect((await data(response)).error.code).toBe("INVALID_CREDENTIALS");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(
      await verifyPassword(PASSWORD, (await usersRepo.findById(db, user.id))!.passwordHash!),
    ).toBe(true);
    expect(await resolveSession(db, token, NOW)).not.toBeNull();
  });

  it("10 erros da senha atual travam a conta, como no login: uma sessão roubada não adivinha a senha", async () => {
    const { user, cookie } = await account();
    for (let i = 0; i < 10; i++) {
      expect(
        (
          await api.password(
            { currentPassword: `errada ${i}`, newPassword: "uma senha novinha" },
            { cookie },
          )
        ).status,
      ).toBe(401);
    }
    const locked = await api.password(
      { currentPassword: PASSWORD, newPassword: "uma senha novinha" },
      { cookie },
    );
    expect(locked.status).toBe(429);
    expect((await data(locked)).error.code).toBe("ACCOUNT_LOCKED");
    expect(locked.headers.get("retry-after")).toBe("900");
    expect((await usersRepo.findById(db, user.id))!.lockedUntil).not.toBeNull();
  });

  it("quem já tem senha precisa mandar a atual (400)", async () => {
    const { cookie } = await account();
    const response = await api.password({ newPassword: "uma senha novinha" }, { cookie });
    expect(response.status).toBe(400);
    expect((await data(response)).error.message).toBe("Digite a senha atual.");
  });

  it("senha nova curta ou longa demais é 400, e a atual não é gasta", async () => {
    const { cookie, user } = await account();
    for (const newPassword of ["1234567", "a".repeat(129)]) {
      expect(
        (await api.password({ currentPassword: PASSWORD, newPassword }, { cookie })).status,
      ).toBe(400);
    }
    expect((await usersRepo.findById(db, user.id))!.failedLoginCount).toBe(0);
  });

  it("conta que entrava só pelo Google, e já tem e-mail: cria a senha, sem pedir a atual", async () => {
    const { user, cookie } = await account({ passwordHash: null });
    await identityOf(user.id, "google");
    const response = await api.password({ newPassword: "uma senha novinha" }, { cookie });
    expect(response.status).toBe(200);
    expect((await data(response)).hasPassword).toBe(true);
    expect(
      await verifyPassword(
        "uma senha novinha",
        (await usersRepo.findById(db, user.id))!.passwordHash!,
      ),
    ).toBe(true);
  });

  it("conta sem e-mail (a do Facebook) não cria senha: 409 e a dica de pôr um e-mail", async () => {
    const { cookie } = await account({ passwordHash: null, email: null, emailVerifiedAt: null });
    const response = await api.password({ newPassword: "uma senha novinha" }, { cookie });
    expect(response.status).toBe(409);
    const body = await data(response);
    expect(body.error.code).toBe("LOCKED");
    expect(body.error.message).toContain("adicione um primeiro");
  });

  it("as sessões de outras contas não caem", async () => {
    const { cookie } = await account();
    const bia = await account({ email: "bia@exemplo.com", displayName: "Bia" });
    await api.password({ currentPassword: PASSWORD, newPassword: "uma senha novinha" }, { cookie });
    expect(await resolveSession(db, bia.token, NOW)).not.toBeNull();
  });
});

describe("POST /api/me/email", () => {
  const withoutEmail = () => account({ passwordHash: null, email: null, emailVerifiedAt: null });

  it("grava o e-mail como não verificado e manda o link de verificação", async () => {
    const { user, cookie } = await withoutEmail();
    const response = await api.email({ email: " Ana@Exemplo.COM " }, { cookie });
    expect(response.status).toBe(202);
    expect(await data(response)).toEqual({ ok: true });
    expect(await usersRepo.findById(db, user.id)).toMatchObject({
      email: "ana@exemplo.com",
      emailVerifiedAt: null,
    });
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({
      to: "ana@exemplo.com",
      subject: "Confirme seu e-mail no Sereno",
    });
    expect(await db.select().from(emailTokens)).toMatchObject([
      { userId: user.id, kind: "verify" },
    ]);
  });

  it("o link confirma o e-mail da conta", async () => {
    const { user, cookie } = await withoutEmail();
    await api.email({ email: "ana@exemplo.com" }, { cookie });
    const link = /https?:\/\/\S+/.exec(sent()[0]!.text)![0];
    const token = new URL(link).searchParams.get("token")!;
    const { verifyEmailToken } = await import("@/server/services/accounts");
    await verifyEmailToken(token, undefined, [], NOW);
    expect((await usersRepo.findById(db, user.id))!.emailVerifiedAt).not.toBeNull();
  });

  it("e-mail que já é de OUTRA conta: a mesma resposta, nada é ligado, e o dono recebe o aviso", async () => {
    const { user, cookie } = await withoutEmail();
    const owner = await account({ email: "ana@exemplo.com", displayName: "Dona" });
    const response = await api.email({ email: "ana@exemplo.com" }, { cookie });
    expect(response.status).toBe(202);
    expect(await data(response)).toEqual({ ok: true });
    expect((await usersRepo.findById(db, user.id))!.email).toBeNull();
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({
      to: "ana@exemplo.com",
      subject: "Você já tem uma conta no Sereno",
    });
    expect(owner.user.id).toBeTruthy();
  });

  it("conta que já tem e-mail: 409 LOCKED", async () => {
    const { cookie } = await account();
    const response = await api.email({ email: "outro@exemplo.com" }, { cookie });
    expect(response.status).toBe(409);
    expect((await data(response)).error.message).toBe("Esta conta já tem um e-mail.");
    expect(sent()).toHaveLength(0);
  });

  it("e-mail sem forma de e-mail é 400; sem o e-mail e senha ligado, a rota é 404", async () => {
    const { cookie } = await withoutEmail();
    expect((await api.email({ email: "isto não é e-mail" }, { cookie })).status).toBe(400);
    vi.stubEnv("SERENO_FAKE_MAIL", undefined);
    resetEnvForTests();
    expect((await api.email({ email: "ana@exemplo.com" }, { cookie })).status).toBe(404);
  });

  it("5 por hora por IP", async () => {
    const { cookie } = await withoutEmail();
    const ip = freshIp();
    for (let i = 0; i < 5; i++)
      await api.email({ email: "x@exemplo.com" }, { cookie, headers: { "x-forwarded-for": ip } });
    expect(
      (await api.email({ email: "x@exemplo.com" }, { cookie, headers: { "x-forwarded-for": ip } }))
        .status,
    ).toBe(429);
  });
});

describe("DELETE /api/me/identities/:provider", () => {
  it("desliga o Google de uma conta que tem senha", async () => {
    const { user, cookie } = await account();
    await identityOf(user.id, "google");
    const response = await api.unlink("google", { cookie });
    expect(response.status).toBe(200);
    expect((await data(response)).identities).toEqual([]);
    expect(await db.select().from(authIdentities)).toHaveLength(0);
  });

  it("com duas identidades e sem senha, desliga uma; a última, não", async () => {
    const { user, cookie } = await account({ passwordHash: null });
    await identityOf(user.id, "google");
    await identityOf(user.id, "facebook");
    expect((await api.unlink("google", { cookie })).status).toBe(200);
    const last = await api.unlink("facebook", { cookie });
    expect(last.status).toBe(409);
    const body = await data(last);
    expect(body.error.code).toBe("LOCKED");
    expect(body.error.message).toContain("única forma de entrar");
    expect(await db.select().from(authIdentities)).toHaveLength(1);
  });

  it("a senha só conta como forma de entrar se a conta tem e-mail", async () => {
    const { user, cookie } = await account({ email: null, emailVerifiedAt: null }); // tem senha, mas sem e-mail
    await identityOf(user.id, "facebook");
    expect((await api.unlink("facebook", { cookie })).status).toBe(409);
  });

  it("provedor que não está ligado, ou que não existe: 404", async () => {
    const { cookie } = await account();
    expect((await api.unlink("google", { cookie })).status).toBe(404);
    expect((await api.unlink("github", { cookie })).status).toBe(404);
    expect((await api.unlink("..", { cookie })).status).toBe(404);
  });

  it("não mexe nas identidades de outra conta", async () => {
    const { cookie } = await account();
    const bia = await account({ email: "bia@exemplo.com", displayName: "Bia" });
    await identityOf(bia.user.id, "google");
    expect((await api.unlink("google", { cookie })).status).toBe(404);
    expect(await db.select().from(authIdentities)).toHaveLength(1);
  });

  it("recusa outro site", async () => {
    const { user, cookie } = await account();
    await identityOf(user.id, "google");
    expect(
      (await api.unlink("google", { cookie, headers: { "sec-fetch-site": "cross-site" } })).status,
    ).toBe(403);
    expect(await db.select().from(authIdentities)).toHaveLength(1);
  });
});

describe("POST /api/me/logout-all", () => {
  it("apaga todas as sessões da conta, inclusive esta, e o cookie; as de outras contas ficam", async () => {
    const { user, cookie, token } = await account();
    const second = await createSession(db, user.id, NOW);
    const bia = await account({ email: "bia@exemplo.com", displayName: "Bia" });
    const response = await api.logoutAll({ cookie });
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toBe(
      "sereno_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    expect(await resolveSession(db, token, NOW)).toBeNull();
    expect(await resolveSession(db, second, NOW)).toBeNull();
    expect(await resolveSession(db, bia.token, NOW)).not.toBeNull();
  });

  it("recusa outro site, e a sessão continua", async () => {
    const { cookie, token } = await account();
    expect(
      (await api.logoutAll({ cookie, headers: { "sec-fetch-site": "cross-site" } })).status,
    ).toBe(403);
    expect(await resolveSession(db, token, NOW)).not.toBeNull();
  });
});

describe("DELETE /api/me", () => {
  async function owner() {
    const a = await account();
    const first = await seedPlaylist({ ownerUserId: a.user.id });
    const second = await seedPlaylist({ ownerUserId: a.user.id });
    const strangers = await seedPlaylist();
    return { ...a, first, second, strangers };
  }

  it("com o e-mail certo e as playlists marcadas, apaga a conta e as playlists dela (e as faixas, em cascata)", async () => {
    const { user, cookie, first, second, strangers } = await owner();
    const response = await api.del(
      { confirm: "ana@exemplo.com", deletePlaylists: true },
      { cookie },
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await usersRepo.findById(db, user.id)).toBeUndefined();
    expect(await db.select().from(sessions)).toHaveLength(0);
    const left = await db.select().from(playlists);
    expect(left.map((p) => p.id)).toEqual([strangers.id]); // só a de quem não tem dono
    expect(await db.select().from(tracks).where(eq(tracks.playlistId, first.id))).toHaveLength(0);
    expect(await db.select().from(tracks).where(eq(tracks.playlistId, second.id))).toHaveLength(0);
  });

  it("com a caixa desmarcada, as playlists ficam sem dono e só abrem pelo link de edição", async () => {
    const { first, second, cookie } = await owner();
    expect(
      (await api.del({ confirm: "ana@exemplo.com", deletePlaylists: false }, { cookie })).status,
    ).toBe(204);
    const rows = await db.select().from(playlists);
    expect(rows).toHaveLength(3);
    for (const id of [first.id, second.id]) {
      expect(rows.find((p) => p.id === id)).toMatchObject({
        ownerUserId: null,
        status: "published",
      });
    }
    expect(await db.select().from(tracks).where(eq(tracks.playlistId, first.id))).toHaveLength(5);
  });

  it("o e-mail é comparado normalizado: maiúsculas e espaços não importam", async () => {
    const { cookie } = await owner();
    expect(
      (await api.del({ confirm: "  ANA@Exemplo.COM ", deletePlaylists: false }, { cookie })).status,
    ).toBe(204);
  });

  it("o que não confere é 400 e nada é apagado", async () => {
    const { user, cookie } = await owner();
    for (const confirm of ["", "ana", "bia@exemplo.com", "Ana Souza", "ana@exemplo.com.br"]) {
      const response = await api.del({ confirm, deletePlaylists: true }, { cookie });
      expect(response.status, confirm).toBe(400);
      expect((await data(response)).error.message).toBe("O que você digitou não confere.");
    }
    expect(await usersRepo.findById(db, user.id)).toBeDefined();
    expect(await db.select().from(playlists)).toHaveLength(3);
  });

  it("sem e-mail, confirma com o nome; sem nome, com uma palavra", async () => {
    const noEmail = await account({
      email: null,
      passwordHash: null,
      emailVerifiedAt: null,
      displayName: "Ana do Face",
    });
    expect(
      (
        await api.del(
          { confirm: "ana@exemplo.com", deletePlaylists: false },
          { cookie: noEmail.cookie },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api.del(
          { confirm: "Ana do Face", deletePlaylists: false },
          { cookie: noEmail.cookie },
        )
      ).status,
    ).toBe(204);

    const noName = await account({
      email: null,
      passwordHash: null,
      emailVerifiedAt: null,
      displayName: "",
    });
    expect(
      (await api.del({ confirm: "Ana", deletePlaylists: false }, { cookie: noName.cookie })).status,
    ).toBe(400);
    expect(
      (await api.del({ confirm: "APAGAR", deletePlaylists: false }, { cookie: noName.cookie }))
        .status,
    ).toBe(204);
  });

  it("o corpo precisa dos dois campos, e deletePlaylists é um booleano", async () => {
    const { cookie } = await owner();
    for (const body of [
      {},
      { confirm: "ana@exemplo.com" },
      { deletePlaylists: true },
      { confirm: "ana@exemplo.com", deletePlaylists: "true" },
      { confirm: "ana@exemplo.com", deletePlaylists: true, extra: 1 },
    ]) {
      expect((await api.del(body, { cookie })).status).toBe(400);
    }
  });

  it("os convites que a conta abriu perdem a ligação com ela, mas continuam resgatados", async () => {
    const { user, cookie, first } = await owner();
    const [invite] = await db
      .insert(invites)
      .values({
        playlistId: first.id,
        code: newToken(),
        status: "claimed",
        claimedAt: NOW,
        claimedUserId: user.id,
        claimTokenHash: hashToken(newToken()),
      })
      .returning();
    const other = await seedPlaylist({ audience: "invite" });
    const [foreign] = await db
      .insert(invites)
      .values({
        playlistId: other.id,
        code: newToken(),
        status: "claimed",
        claimedAt: NOW,
        claimedUserId: user.id,
        claimTokenHash: hashToken(newToken()),
      })
      .returning();
    await api.del({ confirm: "ana@exemplo.com", deletePlaylists: false }, { cookie });
    const rows = await db.select().from(invites);
    expect(rows.find((r) => r.id === foreign!.id)).toMatchObject({
      claimedUserId: null,
      status: "claimed",
    });
    expect(rows.find((r) => r.id === invite!.id)).toMatchObject({ claimedUserId: null });
  });

  it("identidades, e-mails e sessões saem em cascata; outras contas não são tocadas", async () => {
    const { user, cookie } = await owner();
    await identityOf(user.id, "google");
    const bia = await account({ email: "bia@exemplo.com", displayName: "Bia" });
    await identityOf(bia.user.id, "google", "google-bia");
    await api.del({ confirm: "ana@exemplo.com", deletePlaylists: false }, { cookie });
    expect(await db.select().from(authIdentities)).toHaveLength(1);
    expect(await resolveSession(db, bia.token, NOW)).not.toBeNull();
  });

  it("recusa outro site, e nada é apagado", async () => {
    const { user, cookie } = await owner();
    const response = await api.del(
      { confirm: "ana@exemplo.com", deletePlaylists: true },
      { cookie, headers: { "sec-fetch-site": "cross-site" } },
    );
    expect(response.status).toBe(403);
    expect(await usersRepo.findById(db, user.id)).toBeDefined();
  });
});
