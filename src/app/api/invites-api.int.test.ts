import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { invites, playlists } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as invitesRepo from "@/server/repos/invites";
import * as listenersRepo from "@/server/repos/listeners";
import * as usersRepo from "@/server/repos/users";
import { hashToken, newToken } from "@/server/security/tokens";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { POST as postClaim } from "./c/[code]/claim/route";
import { PATCH as patchInvite } from "./edit/[token]/invites/[inviteId]/route";
import { POST as postReopen } from "./edit/[token]/invites/[inviteId]/reopen/route";
import { POST as postRevoke } from "./edit/[token]/invites/[inviteId]/revoke/route";
import { POST as postInvites } from "./edit/[token]/invites/route";
import { GET as getEdit } from "./edit/[token]/route";
import { GET as getPlaylist } from "./p/[slug]/route";

// As rotas dos convites (T128): as do editor (gerar, nomear, revogar, reabrir) e a de quem recebe (abrir).

const BASE = "http://127.0.0.1:3000";
const NOW = at(T0 + DAY + 3_600_000);
const EDIT = "AbCdEfGhIjKlMnOpQrStUvWx";

let nextIp = 0;
const freshIp = () => `10.90.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface Call {
  body?: unknown;
  cookie?: string;
  ip?: string;
  headers?: Record<string, string>;
}

function request(method: string, path: string, call: Call = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": call.ip ?? freshIp(),
    "x-sereno-now": NOW.toISOString(),
    ...call.headers,
  };
  if (call.cookie) headers.cookie = call.cookie;
  if (call.body !== undefined) headers["content-type"] = "application/json";
  return new Request(BASE + path, {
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
const editCtx = (token: string, inviteId?: string) => ({
  params: Promise.resolve({ token, inviteId: inviteId ?? "" }),
});

const editor = {
  get: (key: string, call?: Call) =>
    getEdit(request("GET", `/api/edit/${key}`, call), editCtx(key)),
  generate: (key: string, body: unknown, call: Call = {}) =>
    postInvites(request("POST", `/api/edit/${key}/invites`, { ...call, body }), editCtx(key)),
  label: (key: string, id: string, body: unknown, call: Call = {}) =>
    patchInvite(
      request("PATCH", `/api/edit/${key}/invites/${id}`, { ...call, body }),
      editCtx(key, id),
    ),
  revoke: (key: string, id: string, call?: Call) =>
    postRevoke(request("POST", `/api/edit/${key}/invites/${id}/revoke`, call), editCtx(key, id)),
  reopen: (key: string, id: string, call?: Call) =>
    postReopen(request("POST", `/api/edit/${key}/invites/${id}/reopen`, call), editCtx(key, id)),
};
const claim = (code: string, call?: Call) =>
  postClaim(request("POST", `/api/c/${code}/claim`, call), { params: Promise.resolve({ code }) });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function inviteOnly(over: Partial<typeof playlists.$inferInsert> = {}) {
  return seedPlaylist({ audience: "invite", editTokenHash: hashToken(EDIT), ...over }, 3);
}
const rowsOf = (playlistId: string) =>
  db.select().from(invites).where(eq(invites.playlistId, playlistId)).orderBy(invites.createdAt);

describe("POST /api/edit/:token/invites", () => {
  it("201 com a EditorView e os convites novos (por nomes ou por quantidade)", async () => {
    const playlist = await inviteOnly();
    const byName = await editor.generate(EDIT, { labels: ["Ana", " Bia "] });
    expect(byName.status).toBe(201);
    expect(byName.headers.get("cache-control")).toBe("private, no-store");
    const view = await data(byName);
    expect(view.invites.items.map((i: { label: string }) => i.label)).toEqual(["Ana", "Bia"]);
    expect(view.invites.items[0].url).toMatch(
      /^https:\/\/sereno\.example\.com\/c\/[0-9a-zA-Z]{24}$/,
    );

    const byCount = await editor.generate(EDIT, { count: 3 });
    expect(byCount.status).toBe(201);
    expect((await data(byCount)).invites.items).toHaveLength(5);
    expect(await rowsOf(playlist.id)).toHaveLength(5);
  });

  it("corpo inválido: 400 e nada é gerado", async () => {
    const playlist = await inviteOnly();
    const bodies: unknown[] = [
      {},
      { labels: [] },
      { labels: "Ana" },
      { labels: [1] },
      { labels: ["x".repeat(61)] },
      { labels: Array.from({ length: 51 }, () => "a") },
      { count: 0 },
      { count: 51 },
      { count: 1.5 },
      { count: "3" },
      { count: 2, labels: ["a"] },
      { count: 2, extra: 1 },
      { labels: ["a\u0000b"] },
      "isto não é json",
    ];
    for (const body of bodies) {
      const response = await editor.generate(EDIT, body);
      expect(response.status, JSON.stringify(body).slice(0, 50)).toBe(400);
    }
    // Só nomes vazios: o corpo vale, mas não há o que gerar.
    expect((await editor.generate(EDIT, { labels: ["", " "] })).status).toBe(400);
    expect(await rowsOf(playlist.id)).toHaveLength(0);
  });

  it("50 de uma vez passa (e um nome de exatamente 60 caracteres)", async () => {
    await inviteOnly();
    expect((await editor.generate(EDIT, { count: 50 })).status).toBe(201);
    expect((await editor.generate(EDIT, { labels: ["x".repeat(60)] })).status).toBe(201);
  });

  it("o teto de 200: 409 LIMIT com a mensagem", async () => {
    await inviteOnly();
    for (let i = 0; i < 4; i++) await editor.generate(EDIT, { count: 50 });
    const response = await editor.generate(EDIT, { count: 1 });
    expect(response.status).toBe(409);
    expect(await data(response)).toMatchObject({
      error: { code: "LIMIT", message: "Uma playlist tem no máximo 200 convites." },
    });
  });

  it("token errado 404; outro site 403", async () => {
    await inviteOnly();
    expect((await editor.generate("x".repeat(24), { count: 1 })).status).toBe(404);
    expect(
      (await editor.generate(EDIT, { count: 1 }, { headers: { "sec-fetch-site": "cross-site" } }))
        .status,
    ).toBe(403);
  });

  it("a dona gera pelo id da playlist com a sessão; sem a sessão, 404", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
    const cookie = `sereno_session=${await createSession(db, user.id, NOW)}`;
    const playlist = await inviteOnly({ ownerUserId: user.id });
    expect((await editor.generate(playlist.id, { count: 1 })).status).toBe(404);
    expect((await editor.generate(playlist.id, { count: 1 }, { cookie })).status).toBe(201);
  });

  it("a EditorView que o editor lê já traz os convites", async () => {
    await inviteOnly();
    await editor.generate(EDIT, { labels: ["Ana"] });
    const view = await data(await editor.get(EDIT));
    expect(view.invites).toMatchObject({ max: 200, items: [{ label: "Ana", status: "pending" }] });
  });
});

describe("PATCH, revoke e reopen", () => {
  async function withInvite() {
    const playlist = await inviteOnly();
    await editor.generate(EDIT, { labels: ["Ana"] });
    const [row] = await rowsOf(playlist.id);
    return { playlist, row: row! };
  }

  it("PATCH muda o nome (aparado, até 60); mais que isso, 400; vazio vale", async () => {
    const { row } = await withInvite();
    const ok = await editor.label(EDIT, row.id, { label: "  Maria  " });
    expect(ok.status).toBe(200);
    expect((await data(ok)).invites.items[0].label).toBe("Maria");
    expect((await editor.label(EDIT, row.id, { label: "" })).status).toBe(200);
    for (const body of [{ label: "x".repeat(61) }, {}, { label: 5 }, { label: "a", extra: 1 }]) {
      expect((await editor.label(EDIT, row.id, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("o id que não é uuid, que não existe ou é de outra playlist: 404", async () => {
    const { row } = await withInvite();
    const other = await seedPlaylist({ audience: "invite" });
    const [theirs] = await invitesRepo.insertMany(db, [
      { playlistId: other.id, code: newToken(), label: "alheia" },
    ]);
    for (const id of ["nao-e-uuid", "3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f", theirs!.id]) {
      expect((await editor.label(EDIT, id, { label: "x" })).status, id).toBe(404);
      expect((await editor.revoke(EDIT, id)).status, id).toBe(404);
      expect((await editor.reopen(EDIT, id)).status, id).toBe(404);
    }
    expect((await rowsOf(other.id))[0]!.label).toBe("alheia");
    expect(row.id).toBeDefined();
  });

  it("revogar e reabrir devolvem a EditorView; reabrir um não aberto é 409 com a mensagem", async () => {
    const { playlist, row } = await withInvite();
    const notOpen = await editor.reopen(EDIT, row.id);
    expect(notOpen.status).toBe(409);
    expect(await data(notOpen)).toMatchObject({
      error: { code: "LOCKED", message: "Só um convite que já foi aberto pode ser reaberto." },
    });

    const opened = await claim(row.code);
    expect(opened.status).toBe(200);
    const reopened = await editor.reopen(EDIT, row.id);
    expect(reopened.status).toBe(200);
    expect((await data(reopened)).invites.items[0]).toMatchObject({
      status: "pending",
      claimedBy: null,
    });

    const revoked = await editor.revoke(EDIT, row.id);
    expect(revoked.status).toBe(200);
    expect((await data(revoked)).invites.items[0].status).toBe("revoked");
    expect((await rowsOf(playlist.id))[0]!.status).toBe("revoked");
  });

  it("outro site: 403 e nada muda", async () => {
    const { playlist, row } = await withInvite();
    const cross = { headers: { "sec-fetch-site": "cross-site" } };
    expect((await editor.revoke(EDIT, row.id, cross)).status).toBe(403);
    expect((await editor.reopen(EDIT, row.id, cross)).status).toBe(403);
    expect((await editor.label(EDIT, row.id, { label: "x" }, cross)).status).toBe(403);
    const [after] = await rowsOf(playlist.id);
    expect(after).toMatchObject({ status: "pending", label: "Ana" });
  });
});

describe("POST /api/c/:code/claim", () => {
  async function pending(over: Partial<typeof playlists.$inferInsert> = {}) {
    const playlist = await inviteOnly(over);
    const [row] = await invitesRepo.insertMany(db, [
      { playlistId: playlist.id, code: newToken(), label: "" },
    ]);
    return { playlist, invite: row! };
  }

  it("abre: { slug, claimToken } e o cookie do aparelho, que dá acesso à playlist", async () => {
    const { playlist, invite } = await pending();
    const response = await claim(invite.code);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await data(response);
    expect(body.slug).toBe(playlist.slug);
    expect(body.claimToken).toMatch(/^[0-9a-zA-Z]{24}$/);
    expect(response.headers.get("set-cookie")).toBe(
      `sereno_i_${playlist.slug}=${body.claimToken}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure`,
    );
    // O cookie abre a playlist; sem ele, não.
    const cookie = `sereno_i_${playlist.slug}=${body.claimToken}`;
    expect(
      (
        await getPlaylist(request("GET", `/api/p/${playlist.slug}`, { cookie }), {
          params: Promise.resolve({ slug: playlist.slug }),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await getPlaylist(request("GET", `/api/p/${playlist.slug}`), {
          params: Promise.resolve({ slug: playlist.slug }),
        })
      ).status,
    ).toBe(403);
  });

  it("em http (desenvolvimento) o cookie não leva Secure", async () => {
    vi.stubEnv("PUBLIC_URL", "http://127.0.0.1:3000");
    resetEnvForTests();
    const { invite } = await pending();
    expect((await claim(invite.code)).headers.get("set-cookie")).not.toContain("Secure");
  });

  it("logado: grava a conta no convite", async () => {
    const { playlist, invite } = await pending();
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
    const cookie = `sereno_session=${await createSession(db, user.id, NOW)}`;
    expect((await claim(invite.code, { cookie })).status).toBe(200);
    expect((await rowsOf(playlist.id))[0]!.claimedUserId).toBe(user.id);
  });

  it("de novo pelo mesmo aparelho: 200 sem token novo e sem Set-Cookie", async () => {
    const { playlist, invite } = await pending();
    const first = await data(await claim(invite.code));
    const cookie = `sereno_i_${playlist.slug}=${first.claimToken}`;
    const again = await claim(invite.code, { cookie });
    expect(again.status).toBe(200);
    expect(await data(again)).toEqual({ slug: playlist.slug, claimToken: null });
    expect(again.headers.get("set-cookie")).toBeNull();
  });

  it("D-028: com o cookie de um convite desta playlist, abrir outro dá 200 sem token e sem Set-Cookie, e o outro continua pendente", async () => {
    const { playlist, invite } = await pending();
    const [second] = await invitesRepo.insertMany(db, [
      { playlistId: playlist.id, code: newToken(), label: "" },
    ]);
    const first = await data(await claim(invite.code));
    const cookie = `sereno_i_${playlist.slug}=${first.claimToken}`;

    const response = await claim(second!.code, { cookie });
    expect(response.status).toBe(200);
    expect(await data(response)).toEqual({ slug: playlist.slug, claimToken: null });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect((await rowsOf(playlist.id)).find((row) => row.id === second!.id)!.status).toBe(
      "pending",
    );
  });

  it("D-029: no modo presente, o cookie `sereno_l_<slug>` do aparelho vira o ouvinte do convite", async () => {
    const { playlist, invite } = await pending({ calendarMode: "per_listener" });
    const token = newToken();
    const listener = await listenersRepo.insert(db, {
      playlistId: playlist.id,
      tokenHash: hashToken(token),
    });

    const response = await claim(invite.code, { cookie: `sereno_l_${playlist.slug}=${token}` });
    expect(response.status).toBe(200);
    expect((await rowsOf(playlist.id))[0]!).toMatchObject({
      status: "claimed",
      listenerId: listener.id,
    });
  });

  it("D-029: sem o cookie do ouvinte, ou com o de outra playlist, o convite fica sem ouvinte", async () => {
    const { playlist, invite } = await pending({ calendarMode: "per_listener" });
    const other = await seedPlaylist({ calendarMode: "per_listener" });
    const token = newToken();
    await listenersRepo.insert(db, { playlistId: other.id, tokenHash: hashToken(token) });

    expect((await claim(invite.code, { cookie: `sereno_l_${other.slug}=${token}` })).status).toBe(
      200,
    );
    expect((await rowsOf(playlist.id))[0]!.listenerId).toBeNull();
  });

  it("o aparelho com cookies de outras playlists também reconhece o seu", async () => {
    const { playlist, invite } = await pending();
    const first = await data(await claim(invite.code));
    const cookie = [
      `sereno_i_outra-aaaa1111=${newToken()}`,
      `sereno_i_${playlist.slug}=${first.claimToken}`,
      `sereno_i_mais-bbbb2222=${newToken()}`,
    ].join("; ");
    expect(await data(await claim(invite.code, { cookie }))).toEqual({
      slug: playlist.slug,
      claimToken: null,
    });
  });

  it("por outra pessoa: 409 INVITE_USED; o mesmo cookie de outro convite da mesma playlist não vale", async () => {
    const { playlist, invite } = await pending();
    await claim(invite.code);
    const second = await claim(invite.code);
    expect(second.status).toBe(409);
    expect(await data(second)).toMatchObject({
      error: { code: "INVITE_USED", message: "Este convite já foi aberto." },
    });
    const wrongCookie = await claim(invite.code, {
      cookie: `sereno_i_${playlist.slug}=${newToken()}`,
    });
    expect(wrongCookie.status).toBe(409);
  });

  it("código que não vale: 404 (inexistente, sem forma, revogado, playlist removida)", async () => {
    const { playlist, invite } = await pending();
    for (const code of ["x".repeat(24), "curto", "%".repeat(24)]) {
      expect((await claim(code)).status, code).toBe(404);
    }
    await db.update(invites).set({ status: "revoked" }).where(eq(invites.id, invite.id));
    expect((await claim(invite.code)).status).toBe(404);
    await db.update(invites).set({ status: "pending" }).where(eq(invites.id, invite.id));
    await db.update(playlists).set({ status: "removed" }).where(eq(playlists.id, playlist.id));
    expect((await claim(invite.code)).status).toBe(404);
  });

  it("rascunho: 409 LOCKED, com a mensagem de não publicada", async () => {
    const { invite } = await pending({ status: "draft" });
    const response = await claim(invite.code);
    expect(response.status).toBe(409);
    expect(await data(response)).toMatchObject({
      error: { code: "LOCKED", message: "Esta playlist ainda não foi publicada." },
    });
  });

  it("outro site: 403, e o convite continua pendente", async () => {
    const { playlist, invite } = await pending();
    const response = await claim(invite.code, { headers: { "sec-fetch-site": "cross-site" } });
    expect(response.status).toBe(403);
    expect((await rowsOf(playlist.id))[0]!.status).toBe("pending");
  });

  it("30 por hora por IP; o 31º é 429 com Retry-After e não abre nada", async () => {
    const { playlist, invite } = await pending();
    const ip = "10.91.0.1";
    for (let i = 0; i < 30; i++) {
      expect((await claim("x".repeat(24), { ip })).status).toBe(404);
    }
    const blocked = await claim(invite.code, { ip });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await rowsOf(playlist.id))[0]!.status).toBe("pending");
  });

  it("dois ao mesmo tempo: uma abre, a outra recebe 409", async () => {
    const { invite } = await pending();
    const responses = await Promise.all(Array.from({ length: 6 }, () => claim(invite.code)));
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(5);
  });
});
