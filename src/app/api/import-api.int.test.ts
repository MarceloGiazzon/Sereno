import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as listenersRepo from "@/server/repos/listeners";
import * as notesRepo from "@/server/repos/notes";
import * as playlistsRepo from "@/server/repos/playlists";
import * as pushRepo from "@/server/repos/push";
import * as reportsRepo from "@/server/repos/reports";
import * as tracksRepo from "@/server/repos/tracks";
import { hashToken } from "@/server/security/tokens";
import { exportPlaylist } from "@/server/services/export";
import { seedPlaylistFromJson } from "@/server/services/seed";
import { POST as postDuplicate } from "./edit/[token]/duplicate/route";
import { POST as postImport } from "./playlists/import/route";
import { POST as postPlaylists } from "./playlists/route";
import { tokenKey } from "@/server/http/editor-key";

// Importar e duplicar (T73) pelas rotas, até o banco.

const BASE = "http://127.0.0.1:3000";

let nextIp = 0;
/** Um IP diferente por pedido: os limites por IP de um teste não atrapalham os outros. */
const freshIp = () => `10.7.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface CallInit {
  body?: unknown;
  ip?: string;
  headers?: Record<string, string>;
}

function request(path: string, init: CallInit = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": init.ip ?? freshIp(),
    ...init.headers,
  };
  let body: string | undefined;
  if (init.body !== undefined) {
    body = typeof init.body === "string" ? init.body : JSON.stringify(init.body);
    headers["content-type"] = "application/json";
  }
  return new Request(BASE + path, { method: "POST", headers, body });
}

const api = {
  create: (init?: CallInit) => postPlaylists(request("/api/playlists", init)),
  import: (body: unknown, init?: CallInit) =>
    postImport(request("/api/playlists/import", { ...init, body })),
  duplicate: (token: string, init?: CallInit) =>
    postDuplicate(request(`/api/edit/${token}/duplicate`, init), {
      params: Promise.resolve({ token }),
    }),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;

const playlistOf = async (token: string) =>
  (await playlistsRepo.findByEditTokenHash(db, hashToken(token)))!;
const countPlaylists = async () => (await db.select().from(schema.playlists)).length;

const source = {
  title: "Doze canções",
  description: "Uma por dia.",
  creatorName: "Ana",
  timezone: "America/Sao_Paulo",
  releaseTime: "08:00",
  startDate: "2026-12-01",
  calendarMode: "fixed",
  tracks: [
    {
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42",
      altUrl: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
      title: "Primeiro café",
      artist: "Banda Norte",
      note: "Comecei esta playlist num domingo de manhã, com o rádio ligado.",
      lyrics: { lang: "pt-BR", body: "Linha um" },
      chords: "[G]Linha [D]um",
    },
    { url: "https://open.spotify.com/track/7ouMYWpwJ422jRcDASZB7P", title: "Dois", artist: "B" },
  ],
};

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("POST /api/playlists/import", () => {
  it("201 com o token e o link, como criar; vira rascunho com o conteúdo do arquivo", async () => {
    const response = await api.import({ file: source });
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const created = await data(response);
    expect(Object.keys(created).sort()).toEqual(["editToken", "editUrl"]);
    expect(created.editUrl).toBe(`https://sereno.example.com/e/${created.editToken}`);

    expect((await playlistOf(created.editToken)).status).toBe("draft");
    const { file } = await exportPlaylist(tokenKey(created.editToken));
    expect(file).toEqual({ version: 1, ...source, dayLengthSeconds: 86400, theme: "sereno" });
  });

  it("tema (T79): o do arquivo vale; um desconhecido vira o padrão, sem recusar o arquivo", async () => {
    const themed = await data(await api.import({ file: { ...source, theme: "deserto" } }));
    expect((await playlistOf(themed.editToken)).theme).toBe("deserto");
    const response = await api.import({ file: { ...source, theme: "vaporwave" } });
    expect(response.status).toBe(201);
    expect((await playlistOf((await data(response)).editToken)).theme).toBe("sereno");
  });

  it("o arquivo exportado volta igual (ida e volta pelas rotas)", async () => {
    const first = await data(await api.import({ file: source }));
    const exported = (await exportPlaylist(tokenKey(first.editToken))).file;
    const second = await data(await api.import({ file: exported }));
    expect((await exportPlaylist(tokenKey(second.editToken))).file).toEqual(exported);
  });

  it("um `publish: true` no arquivo não publica: importar sempre dá rascunho", async () => {
    const created = await data(await api.import({ file: { ...source, publish: true } }));
    const playlist = await playlistOf(created.editToken);
    expect(playlist).toMatchObject({ status: "draft", publishedAt: null });
    expect(playlist.slug).toMatch(/^rascunho-/);
  });

  it("arquivo que não vale: 400 com os lugares do problema, em português, e nada gravado", async () => {
    const before = await countPlaylists();
    const file = {
      ...source,
      timezone: "Marte/Base",
      capa: "x.jpg",
      tracks: [
        { ...source.tracks[0], legenda: "x" },
        { ...source.tracks[1], url: "https://vimeo.com/1" },
      ],
    };
    const response = await api.import({ file });
    expect(response.status).toBe(400);
    const { error } = await data(response);
    expect(error.code).toBe("VALIDATION");
    expect(error.message).toBe("Esse arquivo não vale como playlist do Sereno.");
    expect(error.details.fields).toEqual(
      expect.arrayContaining([
        "Fuso horário",
        "O arquivo · campo desconhecido: capa",
        "Faixa 1 · campo desconhecido: legenda",
        "Faixa 2 · Link",
      ]),
    );
    expect(await countPlaylists()).toBe(before);
  });

  it("data de início fora do intervalo (ano 0000, 1999, 3000) ou inexistente: 400 no campo, nunca 500 (T106)", async () => {
    const before = await countPlaylists();
    for (const startDate of ["0000-01-01", "1999-12-31", "3000-01-01", "2026-02-31"]) {
      const response = await api.import({ file: { ...source, startDate } });
      expect(response.status, startDate).toBe(400);
      const { error } = await data(response);
      expect(error.code).toBe("VALIDATION");
      expect(error.details.fields, startDate).toEqual(["Data da primeira faixa"]);
    }
    expect(await countPlaylists()).toBe(before);
    expect((await api.import({ file: { ...source, startDate: "2026-12-01" } })).status).toBe(201);
  });

  it("os lugares saem na língua de quem pediu", async () => {
    const file = { ...source, tracks: [{ ...source.tracks[1], url: "https://vimeo.com/1" }] };
    const es = await data(await api.import({ file }, { headers: { "accept-language": "es" } }));
    expect(es.error.message).toBe("Ese archivo no sirve como playlist de Sereno.");
    expect(es.error.details.fields).toEqual(["Canción 1 · Enlace"]);
    const en = await data(await api.import({ file }, { headers: { cookie: "sereno_locale=en" } }));
    expect(en.error.details.fields).toEqual(["Track 1 · Link"]);
  });

  it("sem arquivo, arquivo que não é objeto, ou corpo que não é JSON: 400", async () => {
    for (const body of [{}, { file: null }, { file: [source] }, { file: "texto" }]) {
      const response = await api.import(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await data(response)).error, JSON.stringify(body)).toMatchObject({
        details: { fields: ["O arquivo"] },
      });
    }
    const broken = await api.import("{");
    expect(broken.status).toBe(400);
    expect((await data(broken)).error.message).toContain("JSON");
    expect((await api.import({ file: source, extra: 1 })).status).toBe(400);
  });

  it("aceita um arquivo grande (acima dos 256 KB do editor) e recusa acima de 4 MB", async () => {
    const lyrics = { lang: "pt-BR", body: "á".repeat(10_000) }; // 20 KB em UTF-8
    const tracks = Array.from({ length: 30 }, () => ({ ...source.tracks[1], lyrics }));
    const big = await api.import({ file: { ...source, tracks } }); // ~600 KB
    expect(big.status).toBe(201);

    const huge = await api.import({ file: { ...source, padding: "x".repeat(4 * 1024 * 1024) } });
    expect(huge.status).toBe(400);
    expect((await data(huge)).error.message).toBe("O pedido é grande demais.");
  });

  it("o bilhete é sorteado de novo: a permutação não vem do arquivo", async () => {
    const a = await data(await api.import({ file: source }));
    const b = await data(await api.import({ file: source }));
    const noteOf = async (token: string) => {
      const [track] = await tracksRepo.listByPlaylist(db, (await playlistOf(token)).id);
      return (await notesRepo.getMany(db, [track!.id])).get(track!.id)!;
    };
    const [na, nb] = [await noteOf(a.editToken), await noteOf(b.editToken)];
    expect(na.body).toBe(nb.body);
    expect(na.tokenIds).not.toEqual(nb.tokenIds);
  });

  it("conta no mesmo limite de criar: 10 por hora por IP, somados", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await api.create({ ip })).status).toBe(201);
    for (let i = 0; i < 5; i++)
      expect((await api.import({ file: source }, { ip })).status).toBe(201);
    expect((await api.import({ file: source }, { ip })).status).toBe(429);
    expect((await api.create({ ip })).status).toBe(429);
  });

  it("pedido de outro site: 403", async () => {
    const response = await api.import(
      { file: source },
      { headers: { "sec-fetch-site": "cross-site" } },
    );
    expect(response.status).toBe(403);
  });

  describe("com CREATOR_INVITE_CODE", () => {
    beforeEach(() => {
      vi.stubEnv("CREATOR_INVITE_CODE", "segredo-da-casa");
      resetEnvForTests();
    });

    it("sem o código ou com o errado: 403 INVITE_REQUIRED; com o certo: 201", async () => {
      for (const inviteCode of [undefined, "errado"]) {
        const response = await api.import({ file: source, inviteCode });
        expect(response.status).toBe(403);
        expect((await data(response)).error.code).toBe("INVITE_REQUIRED");
      }
      const ok = await api.import({ file: source, inviteCode: "segredo-da-casa" });
      expect(ok.status).toBe(201);
    });
  });
});

describe("POST /api/edit/:token/duplicate", () => {
  /** Bem antes da faixa 1 (2026-12-01): nenhum bilhete começou a se revelar. */
  const SEEDED_AT = "2026-11-20T00:00:00.000Z";
  async function seeded(input: Record<string, unknown> = { ...source, publish: true }) {
    return seedPlaylistFromJson(input, new Date(SEEDED_AT));
  }

  const seededWith = (input: Record<string, unknown>) => seeded(input);

  it("201 com o link da cópia: um rascunho com o mesmo conteúdo e “(cópia)” no título", async () => {
    const original = await seeded();
    const response = await api.duplicate(original.editToken);
    expect(response.status).toBe(201);
    const created = await data(response);
    expect(created.editToken).not.toBe(original.editToken);

    const copy = await playlistOf(created.editToken);
    expect(copy).toMatchObject({ status: "draft", title: "Doze canções (cópia)" });
    expect(copy.slug).not.toBe(original.slug);
    const { file } = await exportPlaylist(tokenKey(created.editToken));
    expect(file).toEqual({
      ...(await exportPlaylist(tokenKey(original.editToken))).file,
      title: "Doze canções (cópia)",
    });
  });

  it("a cópia leva o tema (T79)", async () => {
    const original = await seeded({ ...source, publish: true, theme: "halloween" });
    const copy = await data(await api.duplicate(original.editToken));
    expect((await playlistOf(copy.editToken)).theme).toBe("halloween");
  });

  it("o sufixo sai na língua de quem pediu", async () => {
    const original = await seeded();
    const es = await data(
      await api.duplicate(original.editToken, { headers: { "accept-language": "es" } }),
    );
    expect((await playlistOf(es.editToken)).title).toBe("Doze canções (copia)");
    const en = await data(
      await api.duplicate(original.editToken, { headers: { cookie: "sereno_locale=en" } }),
    );
    expect((await playlistOf(en.editToken)).title).toBe("Doze canções (copy)");
  });

  it("título de 80 caracteres é cortado para caber, sem partir um emoji", async () => {
    const long = await seeded({ ...source, title: "a".repeat(80) });
    const cut = await data(await api.duplicate(long.editToken));
    expect((await playlistOf(cut.editToken)).title).toBe(`${"a".repeat(72)} (cópia)`);

    const emoji = await seeded({ ...source, title: `${"a".repeat(71)}😀${"b".repeat(7)}` });
    const safe = await data(await api.duplicate(emoji.editToken));
    const title = (await playlistOf(safe.editToken)).title;
    expect(title).toBe(`${"a".repeat(71)} (cópia)`);
    expect(title.length).toBeLessThanOrEqual(80);
  });

  it("rascunho sem título continua sem título", async () => {
    const empty = await seeded({ ...source, title: "", tracks: [] });
    const copy = await data(await api.duplicate(empty.editToken));
    expect((await playlistOf(copy.editToken)).title).toBe("");
  });

  it("a cópia não herda ouvintes, assinaturas de aviso nem denúncias", async () => {
    const original = await seeded({ ...source, publish: true, calendarMode: "per_listener" });
    const from = await playlistOf(original.editToken);
    const listener = await listenersRepo.insert(db, {
      playlistId: from.id,
      tokenHash: hashToken("ouvinte-de-teste-0000000"),
    });
    await pushRepo.upsert(db, {
      playlistId: from.id,
      listenerId: listener.id,
      endpoint: "https://push.example.com/1",
      p256dh: "k",
      auth: "a",
      locale: "pt-BR",
      lastNotifiedPosition: 0,
    });
    await reportsRepo.insert(db, { playlistId: from.id, reason: "spam", details: null });

    const copy = await playlistOf((await data(await api.duplicate(original.editToken))).editToken);
    for (const table of [schema.listeners, schema.pushSubscriptions, schema.reports]) {
      const rows = await db.select().from(table).where(eq(table.playlistId, copy.id));
      expect(rows).toEqual([]);
    }
  });

  it("o bilhete da cópia é sorteado de novo", async () => {
    const original = await seeded();
    // A hora é fixa: com o relógio real, depois da faixa 1 o bilhete já foi visto e mantém o sorteio (T101).
    const copy = (
      await data(
        await api.duplicate(original.editToken, { headers: { "x-sereno-now": SEEDED_AT } }),
      )
    ).editToken as string;
    const noteOf = async (token: string) => {
      const [track] = await tracksRepo.listByPlaylist(db, (await playlistOf(token)).id);
      return (await notesRepo.getMany(db, [track!.id])).get(track!.id)!;
    };
    expect((await noteOf(copy)).tokenIds).not.toEqual((await noteOf(original.editToken)).tokenIds);
  });

  describe("o bilhete que alguém já viu se revelando mantém o sorteio na cópia (T101)", () => {
    // Faixa 1 em revelação (a janela abriu em 11-30 às 11:00Z) e a faixa 2 ainda fechada.
    const REVEALING = "2026-11-30T20:00:00.000Z";
    const withNotes = {
      ...source,
      publish: true,
      tracks: [
        { ...source.tracks[0]!, note: "Um dois três quatro cinco seis sete oito nove dez onze." },
        { ...source.tracks[1]!, note: "Doze treze quatorze quinze dezesseis dezessete dezoito." },
      ],
    };
    const noteOf = async (token: string, index: number) => {
      const tracks = await tracksRepo.listByPlaylist(db, (await playlistOf(token)).id);
      const track = tracks[index]!;
      return (await notesRepo.getMany(db, [track.id])).get(track.id)!;
    };
    const draw = (note: schema.TrackNote) => ({
      body: note.body,
      mode: note.mode,
      tokens: note.tokens,
      initialOrder: note.initialOrder,
      settleOrder: note.settleOrder,
      tokenIds: note.tokenIds,
      groups: note.groups,
    });

    it("a faixa em revelação leva o sorteio igual; a fechada sorteia de novo", async () => {
      const original = await seededWith(withNotes);
      const response = await api.duplicate(original.editToken, {
        headers: { "x-sereno-now": REVEALING },
      });
      expect(response.status).toBe(201);
      const copy = (await data(response)).editToken as string;

      expect(draw(await noteOf(copy, 0))).toEqual(draw(await noteOf(original.editToken, 0)));
      const closedCopy = await noteOf(copy, 1);
      const closedOriginal = await noteOf(original.editToken, 1);
      expect(closedCopy.body).toBe(closedOriginal.body);
      expect(closedCopy.tokenIds).not.toEqual(closedOriginal.tokenIds);
    });

    it("rascunho: tudo é sorteado de novo", async () => {
      const original = await seededWith({ ...withNotes, publish: false });
      const copy = (
        await data(
          await api.duplicate(original.editToken, { headers: { "x-sereno-now": REVEALING } }),
        )
      ).editToken as string;
      expect((await noteOf(copy, 0)).tokenIds).not.toEqual(
        (await noteOf(original.editToken, 0)).tokenIds,
      );
    });

    it("antes da revelação começar: nada foi visto, tudo sorteia de novo", async () => {
      const original = await seededWith(withNotes);
      const copy = (
        await data(
          await api.duplicate(original.editToken, { headers: { "x-sereno-now": SEEDED_AT } }),
        )
      ).editToken as string;
      expect((await noteOf(copy, 0)).tokenIds).not.toEqual(
        (await noteOf(original.editToken, 0)).tokenIds,
      );
    });
  });

  it("playlist removida pela moderação: 410 e nenhuma cópia", async () => {
    const original = await seeded();
    const from = await playlistOf(original.editToken);
    await playlistsRepo.update(db, from.id, { status: "removed", removedAt: new Date() });
    const before = await countPlaylists();
    const response = await api.duplicate(original.editToken);
    expect(response.status).toBe(410);
    expect((await data(response)).error.code).toBe("GONE");
    expect(await countPlaylists()).toBe(before);
  });

  it("token errado: 404", async () => {
    const response = await api.duplicate("x".repeat(24));
    expect(response.status).toBe(404);
  });

  it("não pede o convite: o link de edição basta (R-18)", async () => {
    vi.stubEnv("CREATOR_INVITE_CODE", "segredo-da-casa");
    resetEnvForTests();
    const original = await seeded();
    expect((await api.duplicate(original.editToken)).status).toBe(201);
  });

  describe("com playlists grátis (CREATOR_INVITE_FREE_PLAYLISTS, T144)", () => {
    beforeEach(() => {
      vi.stubEnv("CREATOR_INVITE_CODE", "segredo-da-casa");
      vi.stubEnv("CREATOR_INVITE_FREE_PLAYLISTS", "2");
      resetEnvForTests();
    });

    it("antes do limite, duplicar não pede o código", async () => {
      const original = await seeded();
      expect(await countPlaylists()).toBe(1);
      expect((await api.duplicate(original.editToken)).status).toBe(201);
    });

    it("no limite, duplicar pede o código: sem ele ou errado 403, nada criado; com ele 201", async () => {
      const original = await seeded();
      expect((await api.duplicate(original.editToken)).status).toBe(201);
      expect(await countPlaylists()).toBe(2);
      const without = await api.duplicate(original.editToken);
      expect(without.status).toBe(403);
      expect((await data(without)).error.code).toBe("INVITE_REQUIRED");
      const wrong = await api.duplicate(original.editToken, { body: { inviteCode: "errado" } });
      expect(wrong.status).toBe(403);
      expect(await countPlaylists()).toBe(2);
      const right = await api.duplicate(original.editToken, {
        body: { inviteCode: "segredo-da-casa" },
      });
      expect(right.status).toBe(201);
      expect(await countPlaylists()).toBe(3);
    });

    it("corpo com campo estranho: 400", async () => {
      const original = await seeded();
      const response = await api.duplicate(original.editToken, { body: { codigo: "x" } });
      expect(response.status).toBe(400);
    });
  });

  it("conta no mesmo limite de criar, e pedido de outro site dá 403", async () => {
    const original = await seeded();
    const ip = freshIp();
    for (let i = 0; i < 10; i++) expect((await api.create({ ip })).status).toBe(201);
    expect((await api.duplicate(original.editToken, { ip })).status).toBe(429);
    const crossSite = await api.duplicate(original.editToken, {
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(crossSite.status).toBe(403);
  });
});
