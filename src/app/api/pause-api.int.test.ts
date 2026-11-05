import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { playlists } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as usersRepo from "@/server/repos/users";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { GET as getIcs } from "@/app/p/[slug]/calendario.ics/route";
import { GET as getFeed } from "@/app/p/[slug]/feed.xml/route";
import { POST as postPublish } from "./edit/[token]/publish/route";
import { POST as postUnpublish } from "./edit/[token]/unpublish/route";
import { GET as getEdit } from "./edit/[token]/route";
import { GET as getPlaylist } from "./p/[slug]/route";
import { DELETE as deletePush, POST as postPush } from "./p/[slug]/push/route";
import { POST as postStart } from "./p/[slug]/start/route";
import { GET as getNote } from "./p/[slug]/tracks/[position]/note/route";
import { POST as postReply } from "./p/[slug]/tracks/[position]/reply/route";
import { POST as postReport } from "./reports/route";

// Despublicar é pausar (T126): as rotas do editor e o que cada rota do ouvinte responde para uma pausada.

// Acordar a fila é um efeito de fora do banco: o teste só confere quando ele é pedido.
const wake = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/server/jobs/wake", () => ({
  wakeAfterChange: async () => {
    wake.calls += 1;
  },
}));

const BASE = "http://127.0.0.1:3000";
const DAY_TWO = at(T0 + DAY + 3_600_000);

let nextIp = 0;
const freshIp = () => `10.70.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface Call {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
}

function request(method: string, path: string, call: Call = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": freshIp(),
    "x-sereno-now": DAY_TWO.toISOString(),
    ...call.headers,
  };
  if (call.cookie) headers.cookie = call.cookie;
  if (call.body !== undefined) headers["content-type"] = "application/json";
  return new Request(BASE + path, {
    method,
    headers,
    body: call.body === undefined ? undefined : JSON.stringify(call.body),
  });
}
const key = (token: string) => ({ params: Promise.resolve({ token }) });
const slugCtx = (slug: string) => ({ params: Promise.resolve({ slug }) });

const editor = {
  get: (token: string, call?: Call) =>
    getEdit(request("GET", `/api/edit/${token}`, call), key(token)),
  unpublish: (token: string, call?: Call) =>
    postUnpublish(request("POST", `/api/edit/${token}/unpublish`, call), key(token)),
  publish: (token: string, call?: Call) =>
    postPublish(request("POST", `/api/edit/${token}/publish`, call), key(token)),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;

beforeEach(() => {
  wake.calls = 0;
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

/** Uma playlist publicada com o link de edição conhecido (o `seedPlaylist` guarda só um hash qualquer). */
async function livePlaylist() {
  const token = "AbCdEfGhIjKlMnOpQrStUvWx";
  const { hashToken } = await import("@/server/security/tokens");
  const playlist = await seedPlaylist({ editTokenHash: hashToken(token), repliesEnabled: true });
  return { token, playlist };
}

describe("POST /api/edit/:token/unpublish", () => {
  it("pausa e devolve a EditorView, sem cache", async () => {
    const { token, playlist } = await livePlaylist();
    const response = await editor.unpublish(token);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const view = await data(response);
    expect(view.playlist).toMatchObject({
      status: "paused",
      slug: playlist.slug,
      publicUrl: `https://sereno.example.com/p/${playlist.slug}`,
    });
    expect((await editor.get(token).then(data)).playlist.status).toBe("paused");
  });

  it("pausar uma pausada ou um rascunho é 409 com a mensagem; token errado, 404", async () => {
    const { token } = await livePlaylist();
    await editor.unpublish(token);
    const again = await editor.unpublish(token);
    expect(again.status).toBe(409);
    expect(await data(again)).toMatchObject({
      error: { code: "LOCKED", message: "Só uma playlist publicada pode ser despublicada." },
    });
    expect((await editor.unpublish("x".repeat(24))).status).toBe(404);
  });

  it("um pedido nascido em outro site é recusado (403) e nada muda", async () => {
    const { token, playlist } = await livePlaylist();
    const response = await editor.unpublish(token, {
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(response.status).toBe(403);
    const [row] = await db.select().from(playlists).where(eq(playlists.id, playlist.id));
    expect(row!.status).toBe("published");
  });

  it("a dona pausa pelo id da playlist com a sessão; sem a sessão, 404", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
    const cookie = `sereno_session=${await createSession(db, user.id, DAY_TWO)}`;
    const playlist = await seedPlaylist({ ownerUserId: user.id });

    expect((await editor.unpublish(playlist.id)).status).toBe(404);
    const response = await editor.unpublish(playlist.id, { cookie });
    expect(response.status).toBe(200);
    expect((await data(response)).playlist.status).toBe("paused");
  });
});

describe("POST /api/edit/:token/publish de uma pausada", () => {
  it("acorda a fila ao publicar de novo (quem pediu aviso pode ter faixa devida); pausar não", async () => {
    const { token } = await livePlaylist();
    await editor.unpublish(token);
    expect(wake.calls).toBe(0);
    await editor.publish(token);
    expect(wake.calls).toBe(1);
  });

  it("um pedido recusado não acorda a fila", async () => {
    const { token } = await livePlaylist();
    const response = await editor.publish(token, { headers: { "sec-fetch-site": "cross-site" } });
    expect(response.status).toBe(403);
    expect((await editor.publish("x".repeat(24))).status).toBe(404);
    expect(wake.calls).toBe(0);
  });

  it("volta ao ar no mesmo endereço", async () => {
    const { token, playlist } = await livePlaylist();
    await editor.unpublish(token);
    const response = await editor.publish(token);
    expect(response.status).toBe(200);
    expect((await data(response)).playlist).toMatchObject({
      status: "published",
      slug: playlist.slug,
    });
    expect(
      (
        await data(
          await getPlaylist(request("GET", `/api/p/${playlist.slug}`), slugCtx(playlist.slug)),
        )
      ).kind,
    ).toBe("ready");
  });
});

describe("o que cada rota do ouvinte responde para uma pausada", () => {
  async function pausedPlaylist() {
    const { playlist } = await livePlaylist();
    await db.update(playlists).set({ status: "paused" }).where(eq(playlists.id, playlist.id));
    return playlist;
  }
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/pausa-rota",
    expirationTime: null,
    keys: {
      p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"),
      auth: Buffer.alloc(16, 9).toString("base64url"),
    },
  };

  it("a API da playlist, a nota, o começo, o aviso, a resposta, a denúncia, o .ics e o feed são 404", async () => {
    const { slug } = await pausedPlaylist();
    const ctx = slugCtx(slug);
    const trackCtx = { params: Promise.resolve({ slug, position: "1" }) };
    const responses = {
      page: await getPlaylist(request("GET", `/api/p/${slug}`), ctx),
      note: await getNote(request("GET", `/api/p/${slug}/tracks/2/note`), {
        params: Promise.resolve({ slug, position: "2" }),
      }),
      start: await postStart(request("POST", `/api/p/${slug}/start`), ctx),
      push: await postPush(request("POST", `/api/p/${slug}/push`, { body: subscription }), ctx),
      reply: await postReply(
        request("POST", `/api/p/${slug}/tracks/1/reply`, { body: { body: "oi" } }),
        trackCtx,
      ),
      report: await postReport(request("POST", "/api/reports", { body: { slug, reason: "spam" } })),
      ics: await getIcs(request("GET", `/p/${slug}/calendario.ics`), ctx),
      feed: await getFeed(request("GET", `/p/${slug}/feed.xml`), ctx),
    };
    for (const [name, response] of Object.entries(responses)) {
      expect(response.status, name).toBe(404);
    }
  });

  it("nada da playlist vaza no corpo de nenhuma delas", async () => {
    const { slug } = await pausedPlaylist();
    const ctx = slugCtx(slug);
    const text = [
      await (await getPlaylist(request("GET", `/api/p/${slug}`), ctx)).text(),
      await (await getIcs(request("GET", `/p/${slug}/calendario.ics`), ctx)).text(),
      await (await getFeed(request("GET", `/p/${slug}/feed.xml`), ctx)).text(),
    ].join("\n");
    expect(text).not.toContain("SEGREDO_");
    expect(text).not.toContain("Doze canções");
  });

  it("cancelar o aviso de uma pausada continua dando certo", async () => {
    const { slug } = await pausedPlaylist();
    const response = await deletePush(
      request("DELETE", `/api/p/${slug}/push`, { body: { endpoint: subscription.endpoint } }),
      slugCtx(slug),
    );
    expect(response.status).toBe(204);
  });

  it("publicada de novo, as mesmas rotas voltam a responder", async () => {
    const { token, playlist } = await livePlaylist();
    await editor.unpublish(token);
    await editor.publish(token);
    const ctx = slugCtx(playlist.slug);
    expect((await getPlaylist(request("GET", `/api/p/${playlist.slug}`), ctx)).status).toBe(200);
    expect((await getIcs(request("GET", `/p/${playlist.slug}/calendario.ics`), ctx)).status).toBe(
      200,
    );
    expect((await getFeed(request("GET", `/p/${playlist.slug}/feed.xml`), ctx)).status).toBe(200);
  });
});
