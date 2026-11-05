import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { resetEnvForTests } from "@/server/env";
import * as playlistsRepo from "@/server/repos/playlists";
import { hashToken } from "@/server/security/tokens";
import { MAX_BODY_BYTES } from "@/server/http/respond";
import { DAY, T0, at } from "@/server/test/fixtures";
import { DELETE as deleteEdit, GET as getEdit, PATCH as patchEdit } from "./edit/[token]/route";
import { POST as postPublish } from "./edit/[token]/publish/route";
import { POST as postTrack } from "./edit/[token]/tracks/route";
import { DELETE as deleteTrack, PATCH as patchTrack } from "./edit/[token]/tracks/[trackId]/route";
import { PUT as putOrder } from "./edit/[token]/tracks/order/route";
import { POST as postResolve } from "./links/resolve/route";
import { GET as getListenerPage } from "./p/[slug]/route";
import { POST as postPlaylists } from "./playlists/route";

const BASE = "http://127.0.0.1:3000";
const BEFORE = at(T0 - 30 * DAY);
/** Faixas 1 e 2 liberadas, a 3 em revelação (calendário UTC 00:00 a partir de 2026-12-01). */
const DAY_TWO = at(T0 + DAY + 3_600_000);

const ytId = (n: number) => `vid${String(n).padStart(8, "0")}`;
const spId = (n: number) => `sp${String(n).padStart(20, "0")}`;
const yt = (n: number) => `https://www.youtube.com/watch?v=${ytId(n)}`;
const sp = (n: number) => `https://open.spotify.com/track/${spId(n)}`;

let nextIp = 0;
/** Um IP diferente por pedido: os limites por IP de um teste não atrapalham os outros. */
const freshIp = () => `10.2.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface CallInit {
  /** Objeto (vira JSON) ou texto cru. */
  body?: unknown;
  ip?: string;
  now?: Date;
  headers?: Record<string, string>;
}

function request(method: string, path: string, init: CallInit = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": init.ip ?? freshIp(),
    ...init.headers,
  };
  if (init.now) headers["x-sereno-now"] = init.now.toISOString();
  let body: string | undefined;
  if (init.body !== undefined) {
    body = typeof init.body === "string" ? init.body : JSON.stringify(init.body);
    headers["content-type"] = "application/json";
  }
  return new Request(BASE + path, { method, headers, body });
}

const ctx = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

const api = {
  create: (init?: CallInit) => postPlaylists(request("POST", "/api/playlists", init)),
  get: (token: string, init?: CallInit) =>
    getEdit(request("GET", `/api/edit/${token}`, init), ctx({ token })),
  patch: (token: string, body: unknown, init?: CallInit) =>
    patchEdit(request("PATCH", `/api/edit/${token}`, { ...init, body }), ctx({ token })),
  remove: (token: string, init?: CallInit) =>
    deleteEdit(request("DELETE", `/api/edit/${token}`, init), ctx({ token })),
  addTrack: (token: string, body: unknown, init?: CallInit) =>
    postTrack(request("POST", `/api/edit/${token}/tracks`, { ...init, body }), ctx({ token })),
  patchTrack: (token: string, trackId: string, body: unknown, init?: CallInit) =>
    patchTrack(
      request("PATCH", `/api/edit/${token}/tracks/${trackId}`, { ...init, body }),
      ctx({ token, trackId }),
    ),
  deleteTrack: (token: string, trackId: string, init?: CallInit) =>
    deleteTrack(
      request("DELETE", `/api/edit/${token}/tracks/${trackId}`, init),
      ctx({ token, trackId }),
    ),
  order: (token: string, body: unknown, init?: CallInit) =>
    putOrder(request("PUT", `/api/edit/${token}/tracks/order`, { ...init, body }), ctx({ token })),
  publish: (token: string, init?: CallInit) =>
    postPublish(request("POST", `/api/edit/${token}/publish`, init), ctx({ token })),
  resolve: (body: unknown, init?: CallInit) =>
    postResolve(request("POST", "/api/links/resolve", { ...init, body })),
  listener: (slug: string, init?: CallInit) =>
    getListenerPage(request("GET", `/api/p/${slug}`, init), ctx({ slug })),
};

// O corpo é JSON dinâmico, lido de vários formatos: `any` aqui evita um cast por campo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;
const tokenOf = async (response: Response) => (await data(response)).editToken as string;

/** Um rascunho no calendário dos testes (UTC 00:00 desde 2026-12-01) com `n` faixas. */
async function draft(n = 0) {
  const token = await tokenOf(await api.create({ body: { timezone: "UTC" }, now: BEFORE }));
  await api.patch(token, { releaseTime: "00:00", startDate: "2026-12-01" }, { now: BEFORE });
  for (let i = 1; i <= n; i++) await api.addTrack(token, { url: yt(i) }, { now: BEFORE });
  return token;
}

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("SERENO_FAKE_OEMBED", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
  // Com o oEmbed falso a rede não deve ser tocada: qualquer `fetch` aqui é um erro.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("rede tocada num teste");
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetEnvForTests();
});

describe("POST /api/playlists", () => {
  it("201 com o token e o link de edição, sem cache; o token abre o editor", async () => {
    const response = await api.create({ body: { timezone: "America/Recife" } });
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const created = await data(response);
    expect(created.editToken).toMatch(/^[0-9a-zA-Z]{24}$/);
    expect(created.editUrl).toBe(`https://sereno.example.com/e/${created.editToken}`);
    expect(Object.keys(created).sort()).toEqual(["editToken", "editUrl"]);

    const view = await data(await api.get(created.editToken));
    expect(view.playlist).toMatchObject({ status: "draft", timezone: "America/Recife" });
  });

  it("sem corpo nenhum (um curl -X POST) também cria", async () => {
    expect((await api.create()).status).toBe(201);
  });

  it("corpo quebrado, campo desconhecido, fuso inválido ou tipo errado: 400 VALIDATION", async () => {
    for (const body of [
      "{",
      "[]",
      { extra: 1 },
      { timezone: "Marte/Olympus" },
      { timezone: 3 },
      { inviteCode: 1234 },
    ]) {
      const response = await api.create({ body });
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await data(response)).error.code).toBe("VALIDATION");
    }
  });

  it("o 400 de esquema traz os detalhes por campo", async () => {
    const error = (await data(await api.create({ body: { timezone: "Marte/Olympus" } }))).error;
    expect(error.details.fieldErrors.timezone).toHaveLength(1);
  });

  describe("com CREATOR_INVITE_CODE", () => {
    beforeEach(() => {
      vi.stubEnv("CREATOR_INVITE_CODE", "segredo-da-casa");
      resetEnvForTests();
    });

    it("sem código ou com código errado: 403 INVITE_REQUIRED; com o certo: 201", async () => {
      for (const body of [undefined, {}, { inviteCode: "errado" }, { inviteCode: "" }]) {
        const response = await api.create({ body });
        expect(response.status, JSON.stringify(body)).toBe(403);
        expect((await data(response)).error.code).toBe("INVITE_REQUIRED");
      }
      expect((await api.create({ body: { inviteCode: "segredo-da-casa" } })).status).toBe(201);
    });

    it("chutar o código esbarra no limite por IP, mesmo depois de acertar", async () => {
      const ip = freshIp();
      for (let i = 0; i < 10; i++) {
        expect((await api.create({ ip, body: { inviteCode: `chute-${i}` } })).status).toBe(403);
      }
      const response = await api.create({ ip, body: { inviteCode: "segredo-da-casa" } });
      expect(response.status).toBe(429);
    });
  });

  it("10 por hora por IP: a 11ª dá 429 com Retry-After; outro IP não é afetado", async () => {
    const ip = freshIp();
    for (let i = 0; i < 10; i++) expect((await api.create({ ip })).status).toBe(201);

    const blocked = await api.create({ ip });
    expect(blocked.status).toBe(429);
    expect((await data(blocked)).error.code).toBe("RATE_LIMITED");
    const retry = Number(blocked.headers.get("retry-after"));
    expect(Number.isInteger(retry) && retry >= 1 && retry <= 3600).toBe(true);
    expect(blocked.headers.get("cache-control")).toBe("no-store");

    expect((await api.create({ ip: freshIp() })).status).toBe(201);
  });

  it("todo pedido conta no limite, até com o corpo quebrado", async () => {
    const ip = freshIp();
    for (let i = 0; i < 10; i++) expect((await api.create({ ip, body: "{" })).status).toBe(400);
    expect((await api.create({ ip })).status).toBe(429);
  });

  it("pedido de outro site: 403 FORBIDDEN, e não gasta o limite de quem visita", async () => {
    const ip = freshIp();
    const crossSite = { "sec-fetch-site": "cross-site" };
    for (let i = 0; i < 12; i++) {
      const response = await api.create({ ip, headers: crossSite });
      expect(response.status).toBe(403);
      expect((await data(response)).error.code).toBe("FORBIDDEN");
    }
    expect((await api.create({ ip, headers: { "sec-fetch-site": "same-origin" } })).status).toBe(
      201,
    );
  });
});

describe("a playlist inteira só com as rotas", () => {
  it("criar, editar, adicionar, reordenar, publicar, ouvir e apagar", async () => {
    // 1. Cria o rascunho e acerta o calendário.
    const token = await tokenOf(await api.create({ body: { timezone: "UTC" }, now: BEFORE }));
    const edited = await api.patch(
      token,
      {
        title: "Doze canções",
        description: "Uma por dia",
        creatorName: "Ana",
        releaseTime: "00:00",
        startDate: "2026-12-01",
      },
      { now: BEFORE },
    );
    expect(edited.status).toBe(200);
    expect((await data(edited)).playlist).toMatchObject({
      title: "Doze canções",
      releaseTime: "00:00",
      startDate: "2026-12-01",
    });

    // 2. Três faixas: YouTube, Spotify com alternativo do YouTube e YouTube com início.
    const first = await api.addTrack(token, { url: yt(1) }, { now: BEFORE });
    expect(first.status).toBe(201);
    expect((await data(first)).tracks).toHaveLength(1);
    await api.addTrack(token, { url: sp(2), altUrl: yt(2) }, { now: BEFORE });
    const third = await data(await api.addTrack(token, { url: `${yt(3)}&t=90` }, { now: BEFORE }));
    expect(third.tracks.map((t: { position: number }) => t.position)).toEqual([1, 2, 3]);
    expect(third.tracks[1]).toMatchObject({
      youtube: { id: ytId(2) },
      spotify: { id: spId(2) },
    });
    expect(third.tracks[2].youtube).toMatchObject({ id: ytId(3), start: 90 });

    // 3. Bilhete e letra na primeira faixa.
    const [a, b, c] = third.tracks.map((t: { id: string }) => t.id) as string[];
    const withNote = await data(
      await api.patchTrack(
        token,
        a!,
        {
          title: "Meu título",
          note: "Uma saudade que cabe",
          lyrics: { lang: "pt-BR", body: "la" },
        },
        { now: BEFORE },
      ),
    );
    expect(withNote.tracks[0]).toMatchObject({
      title: "Meu título",
      note: "Uma saudade que cabe",
      lyrics: { lang: "pt-BR", body: "la" },
    });

    // 4. Inverte a ordem.
    const reordered = await data(await api.order(token, { trackIds: [c, b, a] }, { now: BEFORE }));
    expect(reordered.tracks.map((t: { id: string }) => t.id)).toEqual([c, b, a]);

    // 5. Remove a do meio.
    const afterDelete = await data(await api.deleteTrack(token, b!, { now: BEFORE }));
    expect(
      afterDelete.tracks.map((t: { id: string; position: number }) => [t.id, t.position]),
    ).toEqual([
      [c, 1],
      [a, 2],
    ]);

    // 6. Publica: ganha o slug definitivo e o link público; publicar de novo não muda nada.
    const published = await api.publish(token, { now: BEFORE });
    expect(published.status).toBe(200);
    const view = await data(published);
    expect(view.playlist.status).toBe("published");
    expect(view.playlist.publicUrl).toBe(`https://sereno.example.com/p/${view.playlist.slug}`);
    expect(view.playlist.slug).toMatch(/^doze-cancoes-[a-z2-9]{8}$/);
    expect((await data(await api.publish(token, { now: BEFORE }))).playlist.slug).toBe(
      view.playlist.slug,
    );

    // 7. A página do ouvinte existe, mas ainda não mostra nada das faixas.
    const listener = await api.listener(view.playlist.slug, { now: BEFORE });
    expect(listener.status).toBe(200);
    const listenerText = await listener.text();
    expect(JSON.parse(listenerText).tracks.map((t: { phase: string }) => t.phase)).toEqual([
      "locked",
      "locked",
    ]);
    for (const secret of ["Meu título", "Uma saudade", ytId(1), ytId(3), a!, c!, token]) {
      expect(listenerText).not.toContain(secret);
    }

    // 8. Apaga: 204 sem corpo, e o token deixa de valer.
    const removed = await api.remove(token);
    expect(removed.status).toBe(204);
    expect(await removed.text()).toBe("");
    expect((await api.get(token)).status).toBe(404);
    expect((await api.listener(view.playlist.slug)).status).toBe(404);
  });
});

describe("token errado", () => {
  it("toda rota do criador responde 404 igual, sem eco do token e sem cache", async () => {
    const real = await draft(1);
    const fake = "z".repeat(24);
    const someId = "00000000-0000-4000-8000-000000000000";
    const calls: Array<[string, () => Promise<Response>]> = [
      ["GET", () => api.get(fake)],
      ["PATCH", () => api.patch(fake, { title: "x" })],
      ["DELETE", () => api.remove(fake)],
      ["POST tracks", () => api.addTrack(fake, { url: yt(1) })],
      ["PATCH track", () => api.patchTrack(fake, someId, { title: "x" })],
      ["PATCH track link", () => api.patchTrack(fake, someId, { youtubeUrl: yt(1) })],
      ["DELETE track", () => api.deleteTrack(fake, someId)],
      ["PUT order", () => api.order(fake, { trackIds: [] })],
      ["POST publish", () => api.publish(fake)],
    ];
    for (const [name, call] of calls) {
      const response = await call();
      expect(response.status, name).toBe(404);
      expect(response.headers.get("cache-control"), name).toBe("no-store");
      const text = await response.text();
      expect(JSON.parse(text), name).toEqual({
        error: { code: "NOT_FOUND", message: "Não encontrado." },
      });
      expect(text).not.toContain(fake);
    }
    expect((await api.get(real)).status).toBe(200);
  });

  it("faixa de outra playlist, id estranho: 404", async () => {
    const mine = await draft(1);
    const theirs = await draft(1);
    const theirTrack = (await data(await api.get(theirs))).tracks[0].id;
    for (const id of [theirTrack, "nao-e-uuid", "x".repeat(300)]) {
      expect((await api.patchTrack(mine, id, { title: "x" })).status, id).toBe(404);
      expect((await api.deleteTrack(mine, id)).status, id).toBe(404);
    }
    expect((await data(await api.get(theirs))).tracks[0].title).not.toBe("x");
  });
});

describe("GET /api/edit/:token", () => {
  it("devolve a EditorView inteira, sem cache", async () => {
    const token = await draft(2);
    const response = await api.get(token, { now: BEFORE });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const view = await data(response);
    expect(Object.keys(view).sort()).toEqual([
      "access",
      "allowShortDays",
      "invites",
      "limits",
      "playlist",
      "replies",
      "tracks",
    ]);
    expect(view.limits).toEqual({ maxTracks: 60, maxNote: 600, maxEpilogue: 600 });
    expect(Object.keys(view.tracks[0]).sort()).toEqual(
      [
        "artist",
        "chords",
        "coverUrl",
        "editable",
        "noteEditable",
        "movable",
        "id",
        "linkStatus",
        "lyrics",
        "note",
        "phase",
        "position",
        "releaseAt",
        "spotify",
        "title",
        "translation",
        "youtube",
      ].sort(),
    );
  });
});

describe("validação do corpo", () => {
  it("PATCH da playlist: campo que o servidor controla, data impossível, texto longo ou com NUL", async () => {
    const token = await draft();
    for (const body of [
      "{",
      "[]",
      { status: "published" },
      { slug: "meu-slug" },
      { startDate: "2026-02-31" },
      { releaseTime: "25:00" },
      { timezone: "local" },
      { title: "a".repeat(81) },
      { description: "a".repeat(301) },
      { title: `a${String.fromCharCode(0)}b` },
      { dayLengthSeconds: 3600 }, // sem ALLOW_SHORT_DAYS
      { calendarMode: "outro" },
    ]) {
      const response = await api.patch(token, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await data(response)).error.code).toBe("VALIDATION");
    }
  });

  it("POST de faixa: sem url, url longa demais, campo desconhecido", async () => {
    const token = await draft();
    for (const body of [{}, { url: "" }, { url: "a".repeat(501) }, { url: yt(1), extra: 1 }]) {
      expect((await api.addTrack(token, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("PATCH de faixa: campo do servidor, texto longo, NUL, cifra com idioma", async () => {
    const token = await draft(1);
    const id = (await data(await api.get(token))).tracks[0].id;
    for (const body of [
      { position: 3 },
      { coverUrl: "https://x.test/a.jpg" },
      { title: "a".repeat(121) },
      { note: "a".repeat(601) },
      { note: `a${String.fromCharCode(0)}` },
      { lyrics: { lang: "pt", body: "a".repeat(10_001) } },
      { lyrics: { lang: "português", body: "x" } },
      { chords: { lang: "pt", body: "C" } },
    ]) {
      expect((await api.patchTrack(token, id, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("PUT da ordem: a lista tem de ser exatamente a das faixas editáveis", async () => {
    const token = await draft(3);
    const ids = (await data(await api.get(token))).tracks.map((t: { id: string }) => t.id);
    for (const body of [
      {},
      { trackIds: "x" },
      { trackIds: [1, 2, 3] },
      { trackIds: ids.slice(1) },
      { trackIds: [...ids, ids[0]] },
      { trackIds: [...ids.slice(0, 2), "lixo"] },
      { trackIds: Array.from({ length: 61 }, (_, i) => `id-${i}`) },
    ]) {
      const response = await api.order(token, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await data(response)).error.code).toBe("VALIDATION");
    }
    expect((await data(await api.get(token))).tracks.map((t: { id: string }) => t.id)).toEqual(ids);
  });

  it("corpo maior que o teto: 400 antes de qualquer trabalho", async () => {
    const token = await draft(1);
    const huge = JSON.stringify({ title: "x".repeat(MAX_BODY_BYTES) });
    const response = await api.patch(token, huge);
    expect(response.status).toBe(400);
    expect((await data(response)).error.message).toContain("grande demais");
  });
});

describe("regras de edição (409 e 410)", () => {
  async function published() {
    const token = await draft(5);
    await api.patch(token, { title: "Doze canções" }, { now: BEFORE });
    await api.publish(token, { now: BEFORE });
    return token;
  }

  it("faixa liberada: 409 LOCKED para link e título, 200 para a letra; some do editable", async () => {
    const token = await published();
    const view = await data(await api.get(token, { now: DAY_TWO }));
    expect(view.tracks.map((t: { editable: boolean }) => t.editable)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
    const released = view.tracks[0].id;

    for (const body of [{ title: "x" }, { youtubeUrl: yt(40) }, { note: "bilhete novo" }]) {
      const response = await api.patchTrack(token, released, body, { now: DAY_TWO });
      expect(response.status, JSON.stringify(body)).toBe(409);
      expect((await data(response)).error.code).toBe("LOCKED");
    }
    const lyrics = await api.patchTrack(
      token,
      released,
      { lyrics: { lang: "pt", body: "letra" } },
      { now: DAY_TWO },
    );
    expect(lyrics.status).toBe(200);

    const removal = await api.deleteTrack(token, released, { now: DAY_TWO });
    expect(removal.status).toBe(409);
    expect((await data(removal)).error.code).toBe("LOCKED");
  });

  it("calendário travado depois da primeira liberação: 409; antes, 200", async () => {
    const token = await published();
    expect((await api.patch(token, { releaseTime: "09:00" }, { now: BEFORE })).status).toBe(200);
    await api.patch(token, { releaseTime: "00:00" }, { now: BEFORE });
    const response = await api.patch(token, { releaseTime: "09:00" }, { now: DAY_TWO });
    expect(response.status).toBe(409);
    expect((await data(response)).error.code).toBe("LOCKED");
    expect((await api.patch(token, { title: "Outro" }, { now: DAY_TWO })).status).toBe(200);
  });

  it("a 61ª faixa: 409 LIMIT", async () => {
    const token = await draft(60);
    const response = await api.addTrack(token, { url: yt(61) }, { now: BEFORE });
    expect(response.status).toBe(409);
    expect((await data(response)).error.code).toBe("LIMIT");
  });

  it("playlist removida pela moderação: o criador lê (410 nas mudanças)", async () => {
    const token = await published();
    const row = (await playlistsRepo.findByEditTokenHash(db, hashToken(token)))!;
    await playlistsRepo.update(db, row.id, { status: "removed", removedAt: at(T0) });

    const view = await data(await api.get(token, { now: DAY_TWO }));
    expect(view.playlist.status).toBe("removed");
    const trackId = view.tracks[0].id;
    for (const response of [
      await api.patch(token, { title: "x" }),
      await api.addTrack(token, { url: yt(9) }),
      await api.patchTrack(token, trackId, { title: "x" }),
      await api.deleteTrack(token, trackId),
      await api.order(token, { trackIds: [] }),
      await api.publish(token),
      await api.remove(token),
    ]) {
      expect(response.status).toBe(410);
      expect((await data(response)).error.code).toBe("GONE");
    }
  });
});

describe("o relógio de teste chega a cada rota que usa a hora", () => {
  it("criar: 'amanhã' conta a partir do instante enviado", async () => {
    const token = await tokenOf(await api.create({ body: { timezone: "UTC" }, now: at(T0) }));
    expect((await data(await api.get(token))).playlist.startDate).toBe("2026-12-02");
  });

  it("publicar: a data de publicação é o instante enviado", async () => {
    const token = await draft(1);
    await api.patch(token, { title: "T" }, { now: BEFORE });
    await api.publish(token, { now: DAY_TWO });
    const row = await playlistsRepo.findByEditTokenHash(db, hashToken(token));
    expect(row!.publishedAt).toEqual(DAY_TWO);
  });

  it("reordenar: com faixas liberadas ou em revelação no instante enviado, só as que se movem entram na lista", async () => {
    const token = await draft(5);
    await api.patch(token, { title: "T" }, { now: BEFORE });
    await api.publish(token, { now: BEFORE });
    const ids = (await data(await api.get(token, { now: DAY_TWO }))).tracks.map(
      (t: { id: string }) => t.id,
    );

    // Em DAY_TWO as duas primeiras estão liberadas e a 3ª se revela: uma lista que inclui a 3ª (como a
    // das cinco, que o cliente antigo mandava) é 409, porque o lugar dela não muda; uma que falta
    // faixa é 400...
    expect((await api.order(token, { trackIds: ids }, { now: DAY_TWO })).status).toBe(409);
    expect(
      (await api.order(token, { trackIds: [ids[4], ids[2], ids[3]] }, { now: DAY_TWO })).status,
    ).toBe(409);
    expect((await api.order(token, { trackIds: [ids[4]] }, { now: DAY_TWO })).status).toBe(400);
    // ...e a das duas fechadas, aceita, deixando as outras no topo.
    const reordered = await api.order(token, { trackIds: [ids[4], ids[3]] }, { now: DAY_TWO });
    expect(reordered.status).toBe(200);
    expect((await data(reordered)).tracks.map((t: { id: string }) => t.id)).toEqual([
      ids[0],
      ids[1],
      ids[2],
      ids[4],
      ids[3],
    ]);
  });

  it("adicionar: a view devolvida usa o instante enviado", async () => {
    const token = await draft(2);
    await api.patch(token, { title: "T" }, { now: BEFORE });
    await api.publish(token, { now: BEFORE });
    const view = await data(await api.addTrack(token, { url: yt(9) }, { now: DAY_TWO }));
    expect(view.tracks.map((t: { phase: string }) => t.phase)).toEqual([
      "released",
      "released",
      "revealing",
    ]);
  });

  it("remover e trocar o link: o 409 depende do instante enviado", async () => {
    const token = await draft(3);
    await api.patch(token, { title: "T" }, { now: BEFORE });
    await api.publish(token, { now: BEFORE });
    const first = (await data(await api.get(token, { now: BEFORE }))).tracks[0].id;
    expect((await api.deleteTrack(token, first, { now: DAY_TWO })).status).toBe(409);
    expect(
      (await api.patchTrack(token, first, { youtubeUrl: yt(8) }, { now: DAY_TWO })).status,
    ).toBe(409);
    expect((await api.deleteTrack(token, first, { now: BEFORE })).status).toBe(200);
  });
});

describe("relógio de teste", () => {
  it("o x-sereno-now só vale com SERENO_TEST_CLOCK=1", async () => {
    // Início no ano 2999: o relógio de verdade nunca chega lá, então só o cabeçalho libera a faixa 1.
    const token = await draft(3);
    await api.patch(token, { title: "T", startDate: "2999-01-01" }, { now: BEFORE });
    await api.publish(token, { now: BEFORE });
    const id = (await data(await api.get(token, { now: BEFORE }))).tracks[0].id;
    const future = at(Date.UTC(2999, 0, 1, 1));

    expect((await api.patchTrack(token, id, { title: "a" }, { now: future })).status).toBe(409);

    vi.stubEnv("SERENO_TEST_CLOCK", "0");
    resetEnvForTests();
    expect((await api.patchTrack(token, id, { title: "a" }, { now: future })).status).toBe(200);
  });
});

describe("pedidos de outro site", () => {
  it("toda mudança é recusada com 403; a leitura não depende disso", async () => {
    const token = await draft(1);
    const id = (await data(await api.get(token))).tracks[0].id;
    const headers = { "sec-fetch-site": "cross-site" };
    const calls: Array<[string, () => Promise<Response>]> = [
      ["PATCH", () => api.patch(token, { title: "x" }, { headers })],
      ["DELETE", () => api.remove(token, { headers })],
      ["POST tracks", () => api.addTrack(token, { url: yt(2) }, { headers })],
      ["PATCH track", () => api.patchTrack(token, id, { title: "x" }, { headers })],
      ["DELETE track", () => api.deleteTrack(token, id, { headers })],
      ["PUT order", () => api.order(token, { trackIds: [id] }, { headers })],
      ["POST publish", () => api.publish(token, { headers })],
      ["POST resolve", () => api.resolve({ url: yt(1) }, { headers })],
    ];
    for (const [name, call] of calls) {
      const response = await call();
      expect(response.status, name).toBe(403);
      expect((await data(response)).error.code, name).toBe("FORBIDDEN");
    }
    // Nada mudou.
    const view = await data(await api.get(token));
    expect(view.tracks).toHaveLength(1);
    expect(view.playlist.title).toBe("");
  });
});

describe("POST /api/links/resolve", () => {
  it("devolve a pré-visualização no formato de 05, sem precisar de token", async () => {
    const response = await api.resolve({ url: `${yt(7)}&t=42` });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({
      platform: "youtube",
      id: ytId(7),
      start: 42,
      music: false,
      canonicalUrl: `https://www.youtube.com/watch?v=${ytId(7)}&t=42`,
      title: `Faixa ${ytId(7)}`,
      artist: `Artista ${ytId(7)}`,
      coverUrl: null,
    });
    expect(await data(await api.resolve({ url: sp(7) }))).toMatchObject({
      platform: "spotify",
      id: spId(7),
      canonicalUrl: sp(7),
    });
  });

  it("link que não é de faixa: 422, sem sair para a rede, nem para endereços internos", async () => {
    for (const url of [
      "https://example.com/x",
      "http://169.254.169.254/latest/meta-data",
      "http://127.0.0.1:5432/",
      "file:///etc/passwd",
      "tchau",
    ]) {
      const response = await api.resolve({ url });
      expect(response.status, url).toBe(422);
      expect((await data(response)).error.code).toBe("LINK_UNSUPPORTED");
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("oEmbed que não responde: 502 LINK_UNREACHABLE", async () => {
    vi.stubEnv("SERENO_FAKE_OEMBED", "0");
    resetEnvForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 404 })),
    );
    const response = await api.resolve({ url: yt(1) });
    expect(response.status).toBe(502);
    expect((await data(response)).error.code).toBe("LINK_UNREACHABLE");
  });

  it("corpo sem url, vazio ou com campo a mais: 400", async () => {
    for (const body of [undefined, {}, { url: "" }, { url: yt(1), extra: 1 }, "{"]) {
      expect((await api.resolve(body)).status, JSON.stringify(body)).toBe(400);
    }
  });
});

describe("60 consultas de link por hora por IP", () => {
  it("pré-visualizar, adicionar faixa e trocar o link dividem o mesmo limite", async () => {
    const token = await draft(1);
    const id = (await data(await api.get(token))).tracks[0].id;
    const ip = freshIp();

    for (let i = 0; i < 58; i++)
      expect((await api.resolve({ url: yt(i) }, { ip })).status).toBe(200);
    expect((await api.addTrack(token, { url: yt(100) }, { ip, now: BEFORE })).status).toBe(201); // 59ª
    // A 60ª é a troca do link de uma faixa; mudar só o título não conta.
    expect((await api.patchTrack(token, id, { title: "só o título" }, { ip })).status).toBe(200);
    expect((await api.patchTrack(token, id, { youtubeUrl: yt(101) }, { ip })).status).toBe(200);

    for (const response of [
      await api.resolve({ url: yt(1) }, { ip }),
      await api.addTrack(token, { url: yt(102) }, { ip }),
      await api.patchTrack(token, id, { spotifyUrl: sp(1) }, { ip }),
    ]) {
      expect(response.status).toBe(429);
      expect((await data(response)).error.code).toBe("RATE_LIMITED");
      expect(Number(response.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    }
    // Quem está bloqueado ainda edita o que não consulta link.
    expect((await api.patchTrack(token, id, { title: "ainda edita" }, { ip })).status).toBe(200);
    expect((await api.patch(token, { title: "ainda edita" }, { ip, now: BEFORE })).status).toBe(
      200,
    );
    // E outro IP não é afetado.
    expect((await api.resolve({ url: yt(1) }, { ip: freshIp() })).status).toBe(200);
  });
});

describe("a mensagem de erro na língua de quem pediu (T67)", () => {
  it("o mesmo erro sai em espanhol, inglês ou português; o código não muda", async () => {
    const token = await draft();
    const publish = async (headers: Record<string, string>) =>
      (await data(await api.publish(token, { now: BEFORE, headers }))).error as unknown;

    expect(await publish({ "accept-language": "es-419" })).toEqual({
      code: "VALIDATION",
      message: "Ponle un título a la playlist antes de publicar.",
    });
    expect(await publish({ "accept-language": "en-GB,en;q=0.8" })).toEqual({
      code: "VALIDATION",
      message: "Give the playlist a title before publishing.",
    });
    expect(await publish({ cookie: "sereno_locale=es", "accept-language": "en" })).toMatchObject({
      message: "Ponle un título a la playlist antes de publicar.",
    });
    expect(await publish({})).toMatchObject({
      message: "Dê um título à playlist antes de publicar.",
    });
  });

  it("com variável: o campo que é de outra plataforma", async () => {
    const token = await draft(1);
    const view = await data(await api.get(token, { now: BEFORE }));
    const trackId = view.tracks[0].id as string;
    const response = await api.patchTrack(
      token,
      trackId,
      { spotifyUrl: yt(2) },
      { now: BEFORE, headers: { "accept-language": "en" } },
    );
    expect((await data(response)).error).toEqual({
      code: "LINK_UNSUPPORTED",
      message: "This field is for a Spotify link.",
    });
  });
});

describe("o bilhete trava quando a revelação começa (D-021)", () => {
  const NOTE = "Uma mensagem com bastante palavra para embaralhar bem";
  /** Publicada com bilhete na 3 e na 4; em `DAY_TWO` a 3 está em revelação e a 4 ainda fechada. */
  async function published() {
    const token = await draft(5);
    await api.patch(token, { title: "Doze canções" }, { now: BEFORE });
    const ids = (await data(await api.get(token, { now: BEFORE }))).tracks.map(
      (t: { id: string }) => t.id,
    ) as string[];
    for (const id of [ids[2]!, ids[3]!]) {
      await api.patchTrack(token, id, { note: NOTE }, { now: BEFORE });
    }
    const slug = (await data(await api.publish(token, { now: BEFORE }))).playlist.slug as string;
    return { token, slug, ids };
  }
  const revealIds = async (slug: string) =>
    (
      (await data(await api.listener(slug, { now: DAY_TWO }))).tracks[2].reveal.tokens as {
        id: string;
      }[]
    ).map((token) => token.id);

  it("mudar ou tirar o bilhete em revelação é 409; a view diz que ele não pode mais mudar", async () => {
    const { token, ids } = await published();
    const view = await data(await api.get(token, { now: DAY_TWO }));
    expect(view.tracks.map((t: { noteEditable: boolean }) => t.noteEditable)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
    for (const note of ["Outra mensagem com outras palavras para embaralhar", ""]) {
      const response = await api.patchTrack(token, ids[2]!, { note }, { now: DAY_TWO });
      expect(response.status, JSON.stringify(note)).toBe(409);
      expect((await data(response)).error).toEqual({
        code: "LOCKED",
        message:
          "O bilhete já está aparecendo embaralhado para quem ouve: não dá mais para mudá-lo nem tirá-lo.",
      });
    }
  });

  it("só espaços passam, e o sorteio fica: quem ouve vê as mesmas peças na mesma ordem", async () => {
    const { token, slug, ids } = await published();
    const before = await revealIds(slug);
    const spaced = `  ${NOTE.replace(" com ", "  com\n")} `;
    const response = await api.patchTrack(token, ids[2]!, { note: spaced }, { now: DAY_TWO });
    expect(response.status).toBe(200);
    expect((await data(response)).tracks[2].note).toBe(spaced);
    expect(await revealIds(slug)).toEqual(before);
  });

  it("antes da revelação o bilhete muda livre, e onde não havia bilhete dá para pôr um", async () => {
    const { token, ids } = await published();
    // A 4 ainda está fechada: mudar é livre.
    const later = await api.patchTrack(
      token,
      ids[3]!,
      { note: "Mudou antes da hora sem problema nenhum" },
      { now: DAY_TWO },
    );
    expect(later.status).toBe(200);
    // Sem bilhete, a 3 não mostrava nada: pôr um agora é um sorteio só, e depois ele trava.
    await db.execute(sql`delete from track_notes where track_id = ${ids[2]!}`);
    const fresh = await api.patchTrack(token, ids[2]!, { note: NOTE }, { now: DAY_TWO });
    expect(fresh.status).toBe(200);
    const again = await api.patchTrack(token, ids[2]!, { note: `${NOTE} sim` }, { now: DAY_TWO });
    expect(again.status).toBe(409);
  });
});
