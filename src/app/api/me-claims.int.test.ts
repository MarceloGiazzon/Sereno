import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { invites, playlists } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as invitesRepo from "@/server/repos/invites";
import * as usersRepo from "@/server/repos/users";
import { hashToken, newToken } from "@/server/security/tokens";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { POST as postClaims } from "./me/claims/route";
import { GET as getPlaylists } from "./me/playlists/route";
import { GET as getPlaylist } from "./p/[slug]/route";

// `POST /api/me/claims` e a lista “Recebidas” de `GET /api/me/playlists` (T130, 12 · 8.5).

const BASE = "http://127.0.0.1:3000";
const NOW = at(T0 + DAY + 3_600_000);

let ipCounter = 0;
const freshIp = () => `10.70.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

type Call = { cookie?: string; body?: unknown; ip?: string; headers?: Record<string, string> };

function request(method: string, path: string, call: Call = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": call.ip ?? freshIp(),
    "x-sereno-now": NOW.toISOString(),
    ...call.headers,
  };
  if (call.cookie) headers.cookie = call.cookie;
  if (call.body !== undefined && !("content-type" in headers))
    headers["content-type"] = "application/json";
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
const claims = (tokens: unknown, call: Call = {}) =>
  postClaims(request("POST", "/api/me/claims", { ...call, body: { tokens } }));
const received = async (cookie: string) =>
  (
    (await (await getPlaylists(request("GET", "/api/me/playlists", { cookie }))).json()) as {
      received: Array<Record<string, unknown>>;
    }
  ).received;

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function account(email = "ana@exemplo.com") {
  const user = await usersRepo.insert(db, { email, displayName: "Ana" });
  return { user, cookie: `sereno_session=${await createSession(db, user.id, NOW)}` };
}

/** Um convite aberto por um aparelho (token) ou por uma conta, com a playlist que o recebe. */
async function opened(
  by: { userId?: string; token?: string; status?: "claimed" | "revoked" | "pending" },
  playlistOver: Partial<typeof playlists.$inferInsert> = {},
  claimedAt = NOW,
) {
  const playlist = await seedPlaylist({ audience: "invite", ...playlistOver }, 3);
  const [invite] = await invitesRepo.insertMany(db, [
    {
      playlistId: playlist.id,
      code: newToken(),
      status: by.status ?? "claimed",
      claimedAt,
      claimedUserId: by.userId ?? null,
      claimTokenHash: by.token ? hashToken(by.token) : null,
    },
  ]);
  return { playlist, invite: invite! };
}

describe("POST /api/me/claims", () => {
  it("sem sessão: 401 e nada muda", async () => {
    const token = newToken();
    const { invite } = await opened({ token });
    for (const call of [{}, { cookie: "sereno_session=x" }]) {
      const response = await claims([token], call);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    }
    const [row] = await db.select().from(invites).where(eq(invites.id, invite.id));
    expect(row!.claimedUserId).toBeNull();
  });

  it("passa para a conta o convite que o aparelho abriu e o diz em quantos; a playlist abre pela conta", async () => {
    const { user, cookie } = await account();
    const tokenA = newToken();
    const tokenB = newToken();
    const a = await opened({ token: tokenA });
    const b = await opened({ token: tokenB });
    const response = await claims([tokenA, tokenB], { cookie });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ attached: 2 });
    for (const { invite } of [a, b]) {
      const [row] = await db.select().from(invites).where(eq(invites.id, invite.id));
      expect(row!.claimedUserId).toBe(user.id);
    }
    // Sem cookie de aparelho nenhum, só a sessão: a playlist abre.
    const page = await getPlaylist(request("GET", `/api/p/${a.playlist.slug}`, { cookie }), {
      params: Promise.resolve({ slug: a.playlist.slug }),
    });
    expect(page.status).toBe(200);
  });

  it("o que não é seu não passa: convite de outra conta, pendente, revogado, token inventado ou com a forma errada", async () => {
    const { cookie } = await account();
    const other = await account("outra@exemplo.com");
    const mine = newToken();
    const theirs = newToken();
    const revoked = newToken();
    const pending = newToken();
    await opened({ token: mine });
    const taken = await opened({ token: theirs, userId: other.user.id });
    await opened({ token: revoked, status: "revoked" });
    await opened({ token: pending, status: "pending" });

    const response = await claims(
      [mine, theirs, revoked, pending, newToken(), "curto", "", "x".repeat(25), "%".repeat(24)],
      { cookie },
    );
    expect(await response.json()).toEqual({ attached: 1 });
    const [row] = await db.select().from(invites).where(eq(invites.id, taken.invite.id));
    expect(row!.claimedUserId).toBe(other.user.id); // nunca rouba o de outra conta
  });

  it("repetidos contam uma vez; lista vazia dá 0; mandar de novo não conta outra vez", async () => {
    const { cookie } = await account();
    const token = newToken();
    await opened({ token });
    expect(await (await claims([token, token, token], { cookie })).json()).toEqual({ attached: 1 });
    expect(await (await claims([token], { cookie })).json()).toEqual({ attached: 0 });
    expect(await (await claims([], { cookie })).json()).toEqual({ attached: 0 });
  });

  it("até 200 tokens por pedido; 201, campo a mais, tipo errado e corpo que não é JSON dão 400", async () => {
    const { cookie } = await account();
    const token = newToken();
    const { invite } = await opened({ token });
    const bodies: unknown[] = [
      { tokens: Array.from({ length: 201 }, () => token) },
      { tokens: [token], extra: 1 },
      { tokens: token },
      { tokens: [123] },
      { tokens: ["a".repeat(101)] },
      {},
      "isto não é json",
    ];
    for (const body of bodies) {
      const response = await postClaims(request("POST", "/api/me/claims", { cookie, body }));
      expect(response.status, JSON.stringify(body).slice(0, 50)).toBe(400);
    }
    const [row] = await db.select().from(invites).where(eq(invites.id, invite.id));
    expect(row!.claimedUserId).toBeNull();
    expect(
      (
        await claims(
          Array.from({ length: 200 }, () => token),
          { cookie },
        )
      ).status,
    ).toBe(200);
  });

  it("só aceita JSON, recusa outro site e tem limite de 20 por hora por IP", async () => {
    const { cookie } = await account();
    const token = newToken();
    const { invite } = await opened({ token });
    const text = await postClaims(
      request("POST", "/api/me/claims", {
        cookie,
        body: JSON.stringify({ tokens: [token] }),
        headers: { "content-type": "text/plain" },
      }),
    );
    expect(text.status).toBe(400);
    const cross = await claims([token], { cookie, headers: { "sec-fetch-site": "cross-site" } });
    expect(cross.status).toBe(403);
    const [row] = await db.select().from(invites).where(eq(invites.id, invite.id));
    expect(row!.claimedUserId).toBeNull();

    const ip = "10.71.0.1";
    for (let i = 0; i < 20; i++) expect((await claims([], { cookie, ip })).status).toBe(200);
    const blocked = await claims([token], { cookie, ip });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("duas contas com o mesmo token ao mesmo tempo: só uma leva o convite", async () => {
    const token = newToken();
    const { invite } = await opened({ token });
    const accounts = await Promise.all(
      Array.from({ length: 6 }, (_, i) => account(`c${i}@exemplo.com`)),
    );
    const results = await Promise.all(
      accounts.map(({ cookie }) => claims([token], { cookie }).then((r) => r.json())),
    );
    expect(results.reduce((sum, r) => sum + (r as { attached: number }).attached, 0)).toBe(1);
    const [row] = await db.select().from(invites).where(eq(invites.id, invite.id));
    expect(accounts.map(({ user }) => user.id)).toContain(row!.claimedUserId);
  });
});

describe("Recebidas em GET /api/me/playlists", () => {
  it("as playlists no ar cujo convite a conta abriu, com o que identifica e nada das faixas", async () => {
    const { user, cookie } = await account();
    await opened(
      { userId: user.id },
      { title: "Para a Ana", creatorName: "Beto", slug: "para-a-ana-aaaa1111" },
    );
    const items = await received(cookie);
    expect(items).toEqual([
      {
        slug: "para-a-ana-aaaa1111",
        title: "Para a Ana",
        creatorName: "Beto",
        status: "published",
        claimedAt: NOW.toISOString(),
      },
    ]);
    expect(JSON.stringify(items)).not.toContain("SEGREDO_");
  });

  it("pausada entra com o estado; rascunho, removida, revogado e pendente não", async () => {
    const { user, cookie } = await account();
    await opened({ userId: user.id }, { status: "paused", slug: "pausada-aaaa1111" });
    await opened({ userId: user.id }, { status: "draft", slug: "rascunho-bbbb2222" });
    await opened({ userId: user.id }, { status: "removed", slug: "removida-cccc3333" });
    await opened({ userId: user.id, status: "revoked" }, { slug: "revogada-dddd4444" });
    await opened({ userId: user.id, status: "pending" }, { slug: "pendente-eeee5555" });
    const items = await received(cookie);
    expect(items.map((i) => [i.slug, i.status])).toEqual([["pausada-aaaa1111", "paused"]]);
  });

  it("só as da própria conta, a aberta por último primeiro", async () => {
    const { user, cookie } = await account();
    const other = await account("outra@exemplo.com");
    await opened({ userId: user.id }, { slug: "velha-aaaa1111" }, at(T0));
    await opened({ userId: user.id }, { slug: "nova-bbbb2222" }, at(T0 + 3 * DAY));
    await opened({ userId: user.id }, { slug: "meio-cccc3333" }, at(T0 + DAY));
    await opened({ userId: other.user.id }, { slug: "alheia-dddd4444" });
    expect((await received(cookie)).map((i) => i.slug)).toEqual([
      "nova-bbbb2222",
      "meio-cccc3333",
      "velha-aaaa1111",
    ]);
  });

  it("uma playlist com dois convites desta conta aparece uma vez, com o mais recente", async () => {
    const { user, cookie } = await account();
    const { playlist } = await opened({ userId: user.id }, { slug: "dupla-aaaa1111" }, at(T0));
    await invitesRepo.insertMany(db, [
      {
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: at(T0 + 2 * DAY),
        claimedUserId: user.id,
      },
    ]);
    const items = await received(cookie);
    expect(items).toHaveLength(1);
    expect(items[0]!.claimedAt).toBe(at(T0 + 2 * DAY).toISOString());
  });

  it("um convite reaberto sai da lista; o `owned` continua separado", async () => {
    const { user, cookie } = await account();
    const { invite } = await opened({ userId: user.id }, { slug: "reaberta-aaaa1111" });
    expect(await received(cookie)).toHaveLength(1);
    await db
      .update(invites)
      .set({ status: "pending", claimedUserId: null, claimedAt: null, claimTokenHash: null })
      .where(eq(invites.id, invite.id));
    expect(await received(cookie)).toEqual([]);
  });

  it("no máximo 200, as abertas por último", async () => {
    const { user, cookie } = await account();
    const rows = await db
      .insert(playlists)
      .values(
        Array.from({ length: 201 }, (_, i) => ({
          slug: `recebida-${String(i).padStart(3, "0")}-aaaa1111`,
          editTokenHash: `hash-recebida-${i}`,
          title: `Recebida ${i}`,
          startDate: "2026-12-01",
          status: "published" as const,
          audience: "invite" as const,
        })),
      )
      .returning({ id: playlists.id, title: playlists.title });
    await db.insert(invites).values(
      rows.map((row, i) => ({
        playlistId: row.id,
        code: newToken(),
        status: "claimed" as const,
        claimedAt: new Date(T0 + i * 1000),
        claimedUserId: user.id,
      })),
    );
    const items = await received(cookie);
    expect(items).toHaveLength(200);
    expect(items[0]!.title).toBe("Recebida 200");
    expect(items[199]!.title).toBe("Recebida 1");
  });

  it("sem sessão: 401", async () => {
    expect((await getPlaylists(request("GET", "/api/me/playlists"))).status).toBe(401);
  });
});
