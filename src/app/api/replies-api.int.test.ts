import { eq, sql } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { createT } from "@/i18n";
import { db } from "@/server/db/client";
import { replies, tracks } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import { newToken, hashToken } from "@/server/security/tokens";
import { getListenerPage, startListener } from "@/server/services/listener";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { DELETE as deleteEdit, GET as getEdit, PATCH as patchEdit } from "./edit/[token]/route";
import { DELETE as deleteAll } from "./edit/[token]/replies/route";
import { DELETE as deleteOne } from "./edit/[token]/replies/[replyId]/route";
import { GET as getListener } from "./p/[slug]/route";
import { POST as postReply } from "./p/[slug]/tracks/[position]/reply/route";

// A tela do ouvinte usa o roteador do Next, que só existe no navegador.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const BASE = "http://127.0.0.1:3000";
/** Faixas 1 e 2 liberadas, a 3 em revelação, 4 e 5 fechadas (UTC 00:00 desde 2026-12-01). */
const DAY_TWO = at(T0 + DAY + 3_600_000);
const UNKNOWN = "00000000-0000-4000-8000-000000000000";

let nextIp = 0;
const freshIp = () => `10.7.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface CallInit {
  ip?: string;
  now?: Date;
  cookie?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

function request(method: string, path: string, init: CallInit = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": init.ip ?? freshIp(),
    "x-sereno-now": (init.now ?? DAY_TWO).toISOString(),
    ...init.headers,
  };
  if (init.cookie) headers.cookie = init.cookie;
  let body: string | undefined;
  if (init.body !== undefined) {
    body = typeof init.body === "string" ? init.body : JSON.stringify(init.body);
    headers["content-type"] = "application/json";
  }
  return new Request(BASE + path, { method, headers, body });
}

const ctx = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

const reply = (slug: string, position: string | number, body: unknown, init: CallInit = {}) =>
  postReply(
    request("POST", `/api/p/${slug}/tracks/${position}/reply`, { ...init, body }),
    ctx({ slug, position: String(position) }),
  );

const editor = {
  get: (token: string) => getEdit(request("GET", `/api/edit/${token}`), ctx({ token })),
  patch: (token: string, body: unknown) =>
    patchEdit(request("PATCH", `/api/edit/${token}`, { body }), ctx({ token })),
  remove: (token: string) => deleteEdit(request("DELETE", `/api/edit/${token}`), ctx({ token })),
  deleteAll: (token: string, init: CallInit = {}) =>
    deleteAll(request("DELETE", `/api/edit/${token}/replies`, init), ctx({ token })),
  deleteOne: (token: string, replyId: string, init: CallInit = {}) =>
    deleteOne(
      request("DELETE", `/api/edit/${token}/replies/${replyId}`, init),
      ctx({ token, replyId }),
    ),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;
const allReplies = () => db.select().from(replies);

/** Uma playlist publicada com as respostas ligadas e um link de edição de verdade. */
async function seeded(over: Parameters<typeof seedPlaylist>[0] = {}) {
  const token = newToken();
  const playlist = await seedPlaylist({
    repliesEnabled: true,
    editTokenHash: hashToken(token),
    ...over,
  });
  return { ...playlist, token };
}

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("REPLIES_DISABLED", undefined);
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("POST /api/p/:slug/tracks/:position/reply", () => {
  it("201 numa faixa liberada: guarda só o texto aparado e a hora, nada de quem escreveu", async () => {
    const { slug } = await seeded();
    const response = await reply(slug, 2, { body: "  que lindo, obrigada  " });
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ ok: true });

    const rows = await allReplies();
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(["body", "createdAt", "id", "trackId"]);
    expect(rows[0]!.body).toBe("que lindo, obrigada");
  });

  it("faixa fechada, em revelação, inexistente ou fora do formato: o mesmo 404, sem gravar", async () => {
    const { slug } = await seeded();
    for (const position of [3, 4, 5, 6, 0, 999, "abc", "1.5", "-1", "0001"]) {
      const response = await reply(slug, position, { body: "oi" });
      expect(response.status, String(position)).toBe(404);
      expect((await data(response)).error.code).toBe("NOT_FOUND");
    }
    expect(await allReplies()).toEqual([]);
  });

  it("1 ms antes da liberação é 404; no instante, 201 (a hora é do servidor)", async () => {
    const { slug } = await seeded();
    const release3 = T0 + 2 * DAY;
    expect((await reply(slug, 3, { body: "cedo" }, { now: at(release3 - 1) })).status).toBe(404);
    expect((await reply(slug, 3, { body: "na hora" }, { now: at(release3) })).status).toBe(201);
  });

  it("respostas desligadas pela playlist (o padrão) ou bloqueadas na instância: 404", async () => {
    const off = await seedPlaylist();
    expect(off.repliesEnabled).toBe(false);
    expect((await reply(off.slug, 1, { body: "oi" })).status).toBe(404);

    const on = await seeded();
    vi.stubEnv("REPLIES_DISABLED", "1");
    resetEnvForTests();
    expect((await reply(on.slug, 1, { body: "oi" })).status).toBe(404);
    expect(await allReplies()).toEqual([]);

    vi.stubEnv("REPLIES_DISABLED", "0");
    resetEnvForTests();
    expect((await reply(on.slug, 1, { body: "oi" })).status).toBe(201);
  });

  it("rascunho e slug inexistente: 404; removida pela moderação: 410", async () => {
    const draft = await seeded({ status: "draft", publishedAt: null });
    expect((await reply(draft.slug, 1, { body: "oi" })).status).toBe(404);
    expect((await reply("nao-existe", 1, { body: "oi" })).status).toBe(404);
    const removed = await seeded({ status: "removed", removedAt: at(T0) });
    expect((await reply(removed.slug, 1, { body: "oi" })).status).toBe(410);
    expect(await allReplies()).toEqual([]);
  });

  it("modo presente: sem cookie é 404; com cookie vale o início do ouvinte", async () => {
    const { slug } = await seeded({ calendarMode: "per_listener" });
    expect((await reply(slug, 1, { body: "oi" })).status).toBe(404);

    const startedAt = at(T0 + 10 * DAY);
    const started = await startListener(slug, startedAt);
    if (started.kind !== "started") throw new Error(started.kind);
    const cookie = `sereno_l_${slug}=${started.token}`;

    expect(
      (await reply(slug, 1, { body: "oi" }, { cookie, now: at(T0 + 10 * DAY - 1) })).status,
    ).toBe(404);
    expect((await reply(slug, 1, { body: "oi" }, { cookie, now: startedAt })).status).toBe(201);
    expect((await reply(slug, 2, { body: "oi" }, { cookie, now: startedAt })).status).toBe(404);
    expect((await reply(slug, 2, { body: "oi" }, { cookie, now: at(T0 + 11 * DAY) })).status).toBe(
      201,
    );
    expect(
      (await reply(slug, 1, { body: "oi" }, { cookie: `sereno_l_${slug}=${"x".repeat(24)}` }))
        .status,
    ).toBe(404);
  });

  it("corpo fora do formato: 400, sem gravar", async () => {
    const { slug } = await seeded();
    const cases: [string, unknown][] = [
      ["JSON quebrado", "{nao"],
      ["sem corpo", undefined],
      ["vazio", { body: "" }],
      ["só espaços", { body: "   \n " }],
      ["601 caracteres", { body: "x".repeat(601) }],
      ["caractere nulo", { body: "a\u0000b" }],
      ["não é texto", { body: 7 }],
      ["campo a mais", { body: "oi", name: "Ana" }],
    ];
    for (const [label, body] of cases) {
      const response = await reply(slug, 1, body);
      expect(response.status, label).toBe(400);
      expect((await data(response)).error.code, label).toBe("VALIDATION");
    }
    expect(await allReplies()).toEqual([]);
    expect((await reply(slug, 1, { body: "x".repeat(600) })).status).toBe(201);
  });

  it("pedido que nasceu em outro site: 403", async () => {
    const { slug } = await seeded();
    const response = await reply(
      slug,
      1,
      { body: "oi" },
      { headers: { "sec-fetch-site": "cross-site" } },
    );
    expect(response.status).toBe(403);
    expect(await allReplies()).toEqual([]);
  });

  it("5 por hora por IP, contando a tentativa recusada; outro IP não é afetado", async () => {
    const { slug } = await seeded();
    const ip = freshIp();
    expect((await reply(slug, 4, { body: "fechada" }, { ip })).status).toBe(404);
    for (let i = 0; i < 4; i++) {
      expect((await reply(slug, 1, { body: `oi ${i}` }, { ip })).status).toBe(201);
    }
    const blocked = await reply(slug, 1, { body: "mais uma" }, { ip });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await allReplies()).toHaveLength(4);
    expect((await reply(slug, 1, { body: "outro IP" })).status).toBe(201);
  });
});

describe("as respostas no editor e fora da página pública", () => {
  const HTML = `<img src=x onerror="alert(1)"><b>RESPOSTA_SECRETA</b>`;

  it("o link de edição lê as respostas, por faixa e com o texto como veio", async () => {
    const { slug, token } = await seeded();
    expect((await reply(slug, 1, { body: "primeira" }, { now: at(T0 + DAY) })).status).toBe(201);
    expect((await reply(slug, 2, { body: HTML })).status).toBe(201);

    const view = await data(await editor.get(token));
    expect(view.playlist).toMatchObject({ repliesEnabled: true, repliesBlocked: false });
    expect(view.replies.total).toBe(2);
    expect(view.replies.items.map((item: { body: string }) => item.body)).toEqual([
      HTML,
      "primeira",
    ]);
    expect(view.replies.items.map((item: { position: number }) => item.position)).toEqual([2, 1]);
    expect(Object.keys(view.replies.items[0]).sort()).toEqual([
      "body",
      "createdAt",
      "id",
      "position",
      "trackId",
    ]);
  });

  it("a ListenerView, a API e o HTML da página não têm resposta nenhuma; só a chave", async () => {
    const { slug } = await seeded();
    expect((await reply(slug, 2, { body: HTML })).status).toBe(201);

    const view = await getListenerPage(slug, DAY_TWO);
    expect("kind" in view && view.kind).toBe("ready");
    if (!("tracks" in view)) throw new Error("view");
    expect(view.repliesOpen).toBe(true);
    expect(JSON.stringify(view)).not.toContain("RESPOSTA_SECRETA");

    const api = await getListener(request("GET", `/api/p/${slug}`), ctx({ slug }));
    expect(await api.text()).not.toContain("RESPOSTA_SECRETA");

    const html = renderToStaticMarkup(
      createElement(ListenerScreen, { view, t: createT("pt-BR"), locale: "pt-BR" }),
    );
    expect(html).not.toContain("RESPOSTA_SECRETA");
    expect(html).toContain("Responder ao bilhete");

    vi.stubEnv("REPLIES_DISABLED", "1");
    resetEnvForTests();
    const blocked = await getListenerPage(slug, DAY_TWO);
    if (!("tracks" in blocked)) throw new Error("view");
    expect(blocked.repliesOpen).toBe(false);
    const blockedHtml = renderToStaticMarkup(
      createElement(ListenerScreen, { view: blocked, t: createT("pt-BR"), locale: "pt-BR" }),
    );
    expect(blockedHtml).not.toContain("Responder ao bilhete");
  });

  it("ligar e desligar pela chave da playlist; desligar não apaga o que já chegou", async () => {
    const { slug, token } = await seeded({ repliesEnabled: false });
    expect((await reply(slug, 1, { body: "antes" })).status).toBe(404);

    const on = await editor.patch(token, { repliesEnabled: true });
    expect(on.status).toBe(200);
    expect((await data(on)).playlist.repliesEnabled).toBe(true);
    expect((await reply(slug, 1, { body: "durante" })).status).toBe(201);

    const off = await data(await editor.patch(token, { repliesEnabled: false }));
    expect(off.playlist.repliesEnabled).toBe(false);
    expect(off.replies.total).toBe(1);
    expect((await reply(slug, 1, { body: "depois" })).status).toBe(404);
    expect((await editor.patch(token, { repliesEnabled: "sim" })).status).toBe(400);
  });

  it("com a instância bloqueada o editor diz que a chave não vale", async () => {
    const { token } = await seeded();
    vi.stubEnv("REPLIES_DISABLED", "1");
    resetEnvForTests();
    expect((await data(await editor.get(token))).playlist).toMatchObject({
      repliesEnabled: true,
      repliesBlocked: true,
    });
  });

  it("apagar uma e apagar todas; só as desta playlist", async () => {
    const mine = await seeded();
    const other = await seeded();
    for (const text of ["um", "dois", "três"]) {
      expect((await reply(mine.slug, 1, { body: text })).status).toBe(201);
    }
    expect((await reply(other.slug, 1, { body: "de outra" })).status).toBe(201);

    const view = await data(await editor.get(mine.token));
    const [first] = view.replies.items as { id: string; body: string }[];
    const theirs = (await data(await editor.get(other.token))).replies.items[0].id as string;

    // A resposta de outra playlist, um id que não existe ou fora do formato: 404, nada muda.
    for (const id of [theirs, UNKNOWN, "nao-e-uuid"]) {
      expect((await editor.deleteOne(mine.token, id)).status, id).toBe(404);
    }
    expect(await allReplies()).toHaveLength(4);

    const afterOne = await data(await editor.deleteOne(mine.token, first!.id));
    expect(afterOne.replies.total).toBe(2);
    expect(afterOne.replies.items.map((item: { id: string }) => item.id)).not.toContain(first!.id);

    const afterAll = await data(await editor.deleteAll(mine.token));
    expect(afterAll.replies).toEqual({ total: 0, items: [] });
    const left = await allReplies();
    expect(left.map((row) => row.body)).toEqual(["de outra"]);

    expect((await editor.deleteAll("token-errado-0123456789ab")).status).toBe(404);
    expect(
      (await editor.deleteAll(mine.token, { headers: { "sec-fetch-site": "cross-site" } })).status,
    ).toBe(403);
  });

  it("a playlist removida pela moderação ainda apaga as respostas", async () => {
    const { slug, token, id } = await seeded();
    expect((await reply(slug, 1, { body: "oi" })).status).toBe(201);
    await db.execute(sql`update playlists set status = 'removed' where id = ${id}`);
    expect((await editor.deleteAll(token)).status).toBe(200);
    expect(await allReplies()).toEqual([]);
  });

  it("apagar a playlist apaga as respostas (cascade)", async () => {
    const { slug, token, id } = await seeded();
    expect((await reply(slug, 1, { body: "oi" })).status).toBe(201);
    expect((await reply(slug, 2, { body: "tchau" })).status).toBe(201);
    expect((await editor.remove(token)).status).toBe(204);
    expect(await allReplies()).toEqual([]);
    expect(await db.select().from(tracks).where(eq(tracks.playlistId, id))).toEqual([]);
  });
});
