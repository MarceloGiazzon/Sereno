import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { playlists } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as usersRepo from "@/server/repos/users";
import { hashToken } from "@/server/security/tokens";
import { attachPlaylists } from "@/server/services/accounts";
import { createPlaylist } from "@/server/services/editor";
import { seedPlaylist } from "@/server/test/fixtures";
import { POST as attach } from "./me/playlists/attach/route";
import { GET as list } from "./me/playlists/route";

// `GET /api/me/playlists` e `POST /api/me/playlists/attach` (T125), de ponta a ponta.

const BASE = "http://127.0.0.1:3000";
const NOW = new Date("2026-12-01T12:00:00Z");

let ipCounter = 0;
const freshIp = () => `10.60.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

type Call = { cookie?: string; body?: unknown; ip?: string; headers?: Record<string, string> };

function request(method: string, path: string, call: Call = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": call.ip ?? freshIp(),
    "x-sereno-now": NOW.toISOString(),
    ...call.headers,
  };
  if (call.cookie) headers.cookie = call.cookie;
  if (call.body !== undefined && !("content-type" in headers)) {
    headers["content-type"] = "application/json";
  }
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

const api = {
  list: (call?: Call) => list(request("GET", "/api/me/playlists", call)),
  attach: (body: unknown, call: Call = {}) =>
    attach(request("POST", "/api/me/playlists/attach", { ...call, body })),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function account(email: string) {
  const user = await usersRepo.insert(db, { email, displayName: "Conta", emailVerifiedAt: NOW });
  const cookie = `sereno_session=${await createSession(db, user.id, NOW)}`;
  return { user, cookie };
}

/** Um rascunho sem dono, com o token (o aparelho só tem o link de edição). */
const anonymousDraft = async () => (await createPlaylist({ timezone: "UTC" }, NOW)).editToken;
const ownerOf = async (token: string) =>
  (
    await db
      .select()
      .from(playlists)
      .where(eq(playlists.editTokenHash, hashToken(token)))
  )[0]!.ownerUserId;

describe("sem sessão", () => {
  it("as duas rotas respondem 401 UNAUTHENTICATED, sem tocar em nada", async () => {
    const token = await anonymousDraft();
    for (const response of [
      await api.list(),
      await api.attach({ editTokens: [token] }),
      await api.list({ cookie: "sereno_session=x" }),
    ]) {
      expect(response.status).toBe(401);
      expect(await data(response)).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    }
    expect(await ownerOf(token)).toBeNull();
  });
});

describe("GET /api/me/playlists", () => {
  it("lista só as da conta, a alterada por último primeiro, com a forma de OwnedItem", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const draft = await seedPlaylist(
      {
        ownerUserId: ana.user.id,
        status: "draft",
        title: "",
        slug: "rascunho-aaaa1111",
        updatedAt: new Date(NOW.getTime() - 3_000),
      },
      0,
    );
    const published = await seedPlaylist(
      {
        ownerUserId: ana.user.id,
        status: "published",
        title: "Dezembro",
        slug: "dezembro-bbbb2222",
        updatedAt: new Date(NOW.getTime() - 1_000),
      },
      3,
    );
    const paused = await seedPlaylist(
      {
        ownerUserId: ana.user.id,
        status: "paused",
        title: "Pausada",
        slug: "pausada-cccc3333",
        audience: "invite",
        updatedAt: new Date(NOW.getTime() - 2_000),
      },
      2,
    );
    const removed = await seedPlaylist(
      {
        ownerUserId: ana.user.id,
        status: "removed",
        title: "Tirada",
        slug: "tirada-dddd4444",
        updatedAt: new Date(NOW.getTime() - 4_000),
      },
      1,
    );
    await seedPlaylist({ ownerUserId: bia.user.id, title: "Da Bia" }, 1);
    await seedPlaylist({ ownerUserId: null, title: "Sem dono" }, 1);

    const response = await api.list({ cookie: ana.cookie });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await data(response);
    expect(Object.keys(body).sort()).toEqual(["owned", "received"]);
    expect(body.received).toEqual([]);
    expect(body.owned.map((item: { id: string }) => item.id)).toEqual([
      published.id,
      paused.id,
      draft.id,
      removed.id,
    ]);
    expect(body.owned).toEqual([
      {
        id: published.id,
        slug: "dezembro-bbbb2222",
        title: "Dezembro",
        status: "published",
        audience: "link",
        publicUrl: "https://sereno.example.com/p/dezembro-bbbb2222",
        trackCount: 3,
        updatedAt: new Date(NOW.getTime() - 1_000).toISOString(),
      },
      {
        id: paused.id,
        slug: "pausada-cccc3333",
        title: "Pausada",
        status: "paused",
        audience: "invite",
        publicUrl: "https://sereno.example.com/p/pausada-cccc3333",
        trackCount: 2,
        updatedAt: new Date(NOW.getTime() - 2_000).toISOString(),
      },
      {
        id: draft.id,
        slug: "rascunho-aaaa1111",
        title: "",
        status: "draft",
        audience: "link",
        publicUrl: null,
        trackCount: 0,
        updatedAt: new Date(NOW.getTime() - 3_000).toISOString(),
      },
      {
        id: removed.id,
        slug: "tirada-dddd4444",
        title: "Tirada",
        status: "removed",
        audience: "link",
        publicUrl: null,
        trackCount: 1,
        updatedAt: new Date(NOW.getTime() - 4_000).toISOString(),
      },
    ]);
  });

  it("nada que identifique a conta nem o link de edição sai na resposta", async () => {
    const ana = await account("ana@exemplo.com");
    const token = (await createPlaylist({ timezone: "UTC" }, NOW, ana.user.id)).editToken;
    const text = await (await api.list({ cookie: ana.cookie })).text();
    expect(text).not.toContain(token);
    expect(text).not.toContain(hashToken(token));
    expect(text).not.toContain(ana.user.id);
    expect(text).not.toContain("ownerUserId");
    expect(text).not.toContain("editTokenHash");
  });

  it("no máximo 200, as alteradas por último", async () => {
    const ana = await account("ana@exemplo.com");
    const rows = Array.from({ length: 201 }, (_, i) => ({
      slug: `lista-${String(i).padStart(3, "0")}-aaaa1111`,
      editTokenHash: `hash-cap-${i}`,
      ownerUserId: ana.user.id,
      title: `Lista ${i}`,
      startDate: "2026-12-01",
      updatedAt: new Date(NOW.getTime() + i * 1_000),
    }));
    await db.insert(playlists).values(rows);
    const body = await data(await api.list({ cookie: ana.cookie }));
    expect(body.owned).toHaveLength(200);
    expect(body.owned[0].title).toBe("Lista 200");
    expect(body.owned[199].title).toBe("Lista 1");
  });

  it("conta sem playlists: lista vazia", async () => {
    const ana = await account("ana@exemplo.com");
    expect(await data(await api.list({ cookie: ana.cookie }))).toEqual({ owned: [], received: [] });
  });

  it("uma conta nunca vê a lista da outra", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    await seedPlaylist({ ownerUserId: ana.user.id, title: "Da Ana" }, 1);
    expect((await data(await api.list({ cookie: bia.cookie }))).owned).toEqual([]);
  });
});

describe("POST /api/me/playlists/attach", () => {
  it("dá à conta as que não têm dono e diz quantas", async () => {
    const ana = await account("ana@exemplo.com");
    const one = await anonymousDraft();
    const two = await anonymousDraft();
    const response = await api.attach({ editTokens: [one, two] }, { cookie: ana.cookie });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ attached: 2 });
    expect(await ownerOf(one)).toBe(ana.user.id);
    expect(await ownerOf(two)).toBe(ana.user.id);
    expect((await data(await api.list({ cookie: ana.cookie }))).owned).toHaveLength(2);
  });

  it("o que é de outra conta (ou da mesma) não conta nem muda de dono", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const hers = (await createPlaylist({ timezone: "UTC" }, NOW, bia.user.id)).editToken;
    const mine = (await createPlaylist({ timezone: "UTC" }, NOW, ana.user.id)).editToken;
    const free = await anonymousDraft();
    const response = await api.attach({ editTokens: [hers, mine, free] }, { cookie: ana.cookie });
    expect(await data(response)).toEqual({ attached: 1 });
    expect(await ownerOf(hers)).toBe(bia.user.id);
    expect(await ownerOf(mine)).toBe(ana.user.id);
    expect(await ownerOf(free)).toBe(ana.user.id);
  });

  it("repetidos contam uma vez; token inexistente e lixo são ignorados sem derrubar o lote", async () => {
    const ana = await account("ana@exemplo.com");
    const token = await anonymousDraft();
    const response = await api.attach(
      {
        editTokens: [
          token,
          token,
          "x".repeat(24),
          "curto",
          "",
          "../../etc/passwd",
          `${token}extra`,
        ],
      },
      { cookie: ana.cookie },
    );
    expect(response.status).toBe(200);
    expect(await data(response)).toEqual({ attached: 1 });
  });

  it("lista vazia: 0, e anexar duas vezes não conta de novo", async () => {
    const ana = await account("ana@exemplo.com");
    const token = await anonymousDraft();
    expect(await data(await api.attach({ editTokens: [] }, { cookie: ana.cookie }))).toEqual({
      attached: 0,
    });
    expect(await data(await api.attach({ editTokens: [token] }, { cookie: ana.cookie }))).toEqual({
      attached: 1,
    });
    expect(await data(await api.attach({ editTokens: [token] }, { cookie: ana.cookie }))).toEqual({
      attached: 0,
    });
  });

  it("não mexe em updatedAt: anexar não é editar", async () => {
    const ana = await account("ana@exemplo.com");
    const token = await anonymousDraft();
    const before = (
      await db
        .select()
        .from(playlists)
        .where(eq(playlists.editTokenHash, hashToken(token)))
    )[0]!;
    await api.attach({ editTokens: [token] }, { cookie: ana.cookie });
    const after = (
      await db
        .select()
        .from(playlists)
        .where(eq(playlists.editTokenHash, hashToken(token)))
    )[0]!;
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
  });

  it("duas contas ao mesmo tempo com o mesmo link: só uma leva", async () => {
    const accounts = await Promise.all(
      Array.from({ length: 8 }, (_, i) => account(`c${i}@exemplo.com`)),
    );
    const token = await anonymousDraft();
    const results = await Promise.all(
      accounts.map(({ cookie }) => api.attach({ editTokens: [token] }, { cookie }).then(data)),
    );
    expect(results.reduce((sum, r) => sum + (r.attached as number), 0)).toBe(1);
    const owner = await ownerOf(token);
    expect(accounts.map(({ user }) => user.id)).toContain(owner);
  });

  it("corpo inválido é 400 e nada é anexado: mais de 100, campo a mais, tipo errado, não é JSON", async () => {
    const ana = await account("ana@exemplo.com");
    const token = await anonymousDraft();
    const tooMany = Array.from({ length: 101 }, () => token);
    for (const body of [
      { editTokens: tooMany },
      { editTokens: [token], extra: 1 },
      { editTokens: token },
      { editTokens: [123] },
      { editTokens: ["a".repeat(101)] },
      {},
      "isto não é json",
    ]) {
      const response = await api.attach(body, { cookie: ana.cookie });
      expect(response.status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    expect(await ownerOf(token)).toBeNull();
  });

  it("exatamente 100 passa", async () => {
    const ana = await account("ana@exemplo.com");
    const tokens = Array.from({ length: 100 }, (_, i) => `${String(i).padStart(24, "z")}`);
    const response = await api.attach({ editTokens: tokens }, { cookie: ana.cookie });
    expect(response.status).toBe(200);
    expect(await data(response)).toEqual({ attached: 0 });
  });

  it("só aceita JSON (um formulário de outro site não vale)", async () => {
    const ana = await account("ana@exemplo.com");
    const token = await anonymousDraft();
    const response = await api.attach(JSON.stringify({ editTokens: [token] }), {
      cookie: ana.cookie,
      headers: { "content-type": "text/plain" },
    });
    expect(response.status).toBe(400);
    expect(await ownerOf(token)).toBeNull();
  });

  it("um pedido nascido em outro site é recusado (403) e nada muda", async () => {
    const ana = await account("ana@exemplo.com");
    const token = await anonymousDraft();
    const response = await api.attach(
      { editTokens: [token] },
      { cookie: ana.cookie, headers: { "sec-fetch-site": "cross-site" } },
    );
    expect(response.status).toBe(403);
    expect(await ownerOf(token)).toBeNull();
  });

  it("20 pedidos por hora por IP; o 21º é 429 com Retry-After e nada é anexado", async () => {
    const ana = await account("ana@exemplo.com");
    const ip = "10.61.0.1";
    for (let i = 0; i < 20; i++) {
      expect((await api.attach({ editTokens: [] }, { cookie: ana.cookie, ip })).status).toBe(200);
    }
    const token = await anonymousDraft();
    const blocked = await api.attach({ editTokens: [token] }, { cookie: ana.cookie, ip });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await ownerOf(token)).toBeNull();
  });
});

describe("attachPlaylists (serviço)", () => {
  it("só olha os 100 primeiros links: o resto do lote fica de fora", async () => {
    const ana = await account("ana@exemplo.com");
    const tokens = Array.from({ length: 105 }, (_, i) => String(i).padStart(24, "a"));
    await db.insert(playlists).values(
      tokens.map((token, i) => ({
        slug: `lote-${i}-aaaa1111`,
        editTokenHash: hashToken(token),
        startDate: "2026-12-01",
      })),
    );
    expect(await attachPlaylists(db, ana.user.id, tokens)).toBe(100);
    expect(await ownerOf(tokens[99]!)).toBe(ana.user.id);
    expect(await ownerOf(tokens[100]!)).toBeNull();
  });

  it("links com a forma errada nem chegam ao banco, e uma lista só de lixo dá 0", async () => {
    const ana = await account("ana@exemplo.com");
    expect(await attachPlaylists(db, ana.user.id, ["", "curto", "x".repeat(25), "%$#"])).toBe(0);
  });
});
