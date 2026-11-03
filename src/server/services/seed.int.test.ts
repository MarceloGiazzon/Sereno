import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { db } from "../db/client";
import * as schema from "../db/schema";
import { resetEnvForTests } from "../env";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { hashToken } from "../security/tokens";
import { at } from "../test/fixtures";
import { getListenerPage } from "./listener";
import { playlistFile } from "./playlist-file";
import { insertPlaylistFile, seedPlaylistFromJson } from "./seed";

const example = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../scripts/examples/advento.json"), "utf8"),
) as Record<string, unknown>;

const demo = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../scripts/examples/demo.json"), "utf8"),
) as Record<string, unknown>;

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const NUL = String.fromCharCode(0); // o Postgres não guarda U+0000 em texto

/** Uma playlist mínima válida; cada teste muda só o que importa. */
const minimal = (over: Record<string, unknown> = {}) => ({
  title: "Minha lista",
  timezone: "UTC",
  releaseTime: "00:00",
  startDate: "2026-12-01",
  tracks: [
    { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Faixa um", artist: "Banda" },
  ],
  ...over,
});

const track = (over: Record<string, unknown> = {}) => ({
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  title: "Faixa",
  artist: "Banda",
  ...over,
});

const count = async (
  table: Parameters<typeof db.select>[0] extends never ? never : typeof schema.playlists,
) => (await db.select().from(table)).length;

async function issuesOf(input: unknown) {
  try {
    await seedPlaylistFromJson(input);
  } catch (err) {
    if (err instanceof ZodError) return err.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw err;
  }
  return [];
}

describe("seedPlaylistFromJson: o exemplo de demonstração", () => {
  it("o JSON de scripts/examples/demo.json só vale com ALLOW_SHORT_DAYS=1", async () => {
    expect(await issuesOf(demo)).toEqual([
      expect.stringContaining("dayLengthSeconds: dias mais curtos que 24 h"),
    ]);
  });

  it("com ALLOW_SHORT_DAYS=1 cria uma playlist do modo presente, de 5 em 5 minutos", async () => {
    vi.stubEnv("ALLOW_SHORT_DAYS", "1");
    resetEnvForTests();
    const result = await seedPlaylistFromJson(demo);
    expect(result).toMatchObject({ status: "published", trackCount: 6 });
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    expect(playlist).toMatchObject({ calendarMode: "per_listener", dayLengthSeconds: 300 });
    // O modo presente começa fechado: sem "Começar", nenhuma faixa aparece.
    expect((await getListenerPage(result.slug, new Date())).kind).toBe("needs-start");
  });
});

describe("seedPlaylistFromJson: o exemplo do advento", () => {
  it("o JSON entregue em scripts/examples/advento.json é válido e cria a playlist", async () => {
    const result = await seedPlaylistFromJson(example, at(Date.UTC(2026, 10, 20)));
    expect(result).toMatchObject({ status: "published", trackCount: 3 });
    expect(result.slug).toMatch(/^doze-cancoes-para-atravessar-dezembro-[a-z0-9]{8}$/);
    expect(result.publicUrl).toBe(`http://127.0.0.1:3000/p/${result.slug}`);
    expect(result.editUrl).toBe(`http://127.0.0.1:3000/e/${result.editToken}`);
    expect(result.editToken).toMatch(/^[0-9a-zA-Z]{24}$/);
  });

  it("grava playlist, faixas, bilhetes e textos", async () => {
    const result = await seedPlaylistFromJson(example, at(Date.UTC(2026, 10, 20)));
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    expect(playlist).toMatchObject({
      title: "Doze canções para atravessar dezembro",
      creatorName: "Ana",
      timezone: "America/Sao_Paulo",
      releaseTime: "08:00",
      startDate: "2026-12-01",
      calendarMode: "fixed",
      dayLengthSeconds: 86400,
      status: "published",
    });
    expect(playlist.publishedAt?.toISOString()).toBe("2026-11-20T00:00:00.000Z");

    const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
    expect(
      tracks.map((t) => [
        t.position,
        t.title,
        t.youtubeId,
        t.spotifyId,
        t.youtubeStart,
        t.youtubeMusic,
      ]),
    ).toEqual([
      [1, "Primeiro café", "jNQXAC9IVRw", "4uLU6hMCjMI75M1A2tKUQC", 0, false],
      [2, "Rua sem pressa", "dQw4w9WgXcQ", null, 43, false],
      [3, "Último trem", "9bZkp7q19f0", null, 0, true],
    ]);

    const notes = await notesRepo.getMany(
      db,
      tracks.map((t) => t.id),
    );
    expect(notes.size).toBe(3);
    const first = notes.get(tracks[0]!.id)!;
    expect(first.tokens.length).toBeGreaterThan(10);
    expect([...first.initialOrder].sort((a, b) => a - b)).toEqual(first.tokens.map((_, i) => i));
    expect(new Set(first.tokenIds).size).toBe(first.tokens.length);

    const texts = await textsRepo.getMany(
      db,
      tracks.map((t) => t.id),
    );
    expect(texts.map((t) => [t.kind, t.lang]).sort()).toEqual([
      ["lyrics", "pt-BR"],
      ["translation", "es"],
    ]);
  });

  it("rodar duas vezes cria duas playlists diferentes", async () => {
    const one = await seedPlaylistFromJson(example);
    const two = await seedPlaylistFromJson(example);
    expect(one.slug).not.toBe(two.slug);
    expect(one.editToken).not.toBe(two.editToken);
    expect(await count(schema.playlists)).toBe(2);
  });

  it("o que o seed grava é o que a página do ouvinte consegue mostrar", async () => {
    const result = await seedPlaylistFromJson(example, at(Date.UTC(2026, 10, 20)));
    // 2026-12-02 10:00 em São Paulo (13:00Z): as faixas 1 e 2 liberadas (08:00 locais), a 3 em revelação
    const view = await getListenerPage(result.slug, at(Date.UTC(2026, 11, 2, 13)));
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks.map((t) => t.phase)).toEqual(["released", "released", "revealing"]);
    const json = JSON.stringify(view);
    expect(json).toContain("Primeiro café");
    expect(json).toContain("jNQXAC9IVRw");
    expect(json).not.toContain("Último trem");
    expect(json).not.toContain("9bZkp7q19f0");
  });
});

describe("seedPlaylistFromJson: o que é gravado", () => {
  it("só o hash do token de edição vai para o banco", async () => {
    const result = await seedPlaylistFromJson(minimal());
    const playlist = (await playlistsRepo.findByEditTokenHash(db, hashToken(result.editToken)))!;
    expect(playlist.slug).toBe(result.slug);
    expect(JSON.stringify(await db.select().from(schema.playlists))).not.toContain(
      result.editToken,
    );
  });

  it("sem `publish`, é rascunho com slug provisório e sem data de publicação", async () => {
    const result = await seedPlaylistFromJson(minimal());
    expect(result.status).toBe("draft");
    expect(result.slug).toMatch(/^rascunho-[a-z0-9]{8}$/);
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    expect(playlist).toMatchObject({ status: "draft", publishedAt: null });
    expect(await getListenerPage(result.slug, at(Date.UTC(2027, 0, 1)))).toEqual({
      kind: "not-found",
    });
  });

  it("publish: true publica na hora, com a data de publicação recebida", async () => {
    const now = at(Date.UTC(2026, 10, 25, 12));
    const result = await seedPlaylistFromJson(minimal({ publish: true }), now);
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    expect(playlist.status).toBe("published");
    expect(playlist.publishedAt?.toISOString()).toBe(now.toISOString());
  });

  it("campos opcionais ausentes viram null; o modo e o dia têm padrão", async () => {
    const result = await seedPlaylistFromJson(minimal());
    expect(await playlistsRepo.findBySlug(db, result.slug)).toMatchObject({
      description: null,
      creatorName: null,
      calendarMode: "fixed",
      dayLengthSeconds: 86400,
    });
  });

  it("faixa sem bilhete e bilhete só de espaços não criam track_notes", async () => {
    const result = await seedPlaylistFromJson(
      minimal({ tracks: [track(), track({ note: "   \n " }), track({ note: "um dois três" })] }),
    );
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
    const notes = await notesRepo.getMany(
      db,
      tracks.map((t) => t.id),
    );
    expect([...notes.keys()]).toEqual([tracks[2]!.id]);
  });

  it("as faixas ficam na ordem do arquivo, de 1 a N", async () => {
    const tracks = Array.from({ length: 12 }, (_, i) => track({ title: `Faixa ${i + 1}` }));
    const result = await seedPlaylistFromJson(minimal({ tracks }));
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    const rows = await tracksRepo.listByPlaylist(db, playlist.id);
    expect(rows.map((t) => t.position)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(rows.map((t) => t.title)).toEqual(tracks.map((t) => t.title));
  });

  it("modo presente", async () => {
    const result = await seedPlaylistFromJson(
      minimal({ calendarMode: "per_listener", publish: true }),
    );
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    expect(playlist.calendarMode).toBe("per_listener");
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(0);
    expect((await getListenerPage(result.slug, new Date())).kind).toBe("needs-start");
  });

  it("dia curto só com ALLOW_SHORT_DAYS=1", async () => {
    expect(await issuesOf(minimal({ dayLengthSeconds: 300 }))).toEqual([
      expect.stringContaining(
        "dayLengthSeconds: dias mais curtos que 24 h só com ALLOW_SHORT_DAYS=1",
      ),
    ]);
    vi.stubEnv("ALLOW_SHORT_DAYS", "1");
    resetEnvForTests();
    const result = await seedPlaylistFromJson(minimal({ dayLengthSeconds: 300 }));
    expect((await playlistsRepo.findBySlug(db, result.slug))!.dayLengthSeconds).toBe(300);
  });

  it("os links usam PUBLIC_URL, sem barra repetida", async () => {
    vi.stubEnv("PUBLIC_URL", "https://sereno.example.com/");
    resetEnvForTests();
    const result = await seedPlaylistFromJson(minimal({ publish: true }));
    expect(result.publicUrl).toBe(`https://sereno.example.com/p/${result.slug}`);
    expect(result.editUrl).toBe(`https://sereno.example.com/e/${result.editToken}`);
  });
});

describe("seedPlaylistFromJson: links das faixas", () => {
  const build = async (item: Record<string, unknown>) => {
    const result = await seedPlaylistFromJson(minimal({ tracks: [track(item)] }));
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    return (await tracksRepo.listByPlaylist(db, playlist.id))[0]!;
  };

  it("YouTube sozinho, com o início e o selo de YouTube Music", async () => {
    expect(
      await build({ url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s" }),
    ).toMatchObject({
      youtubeId: "dQw4w9WgXcQ",
      youtubeStart: 90,
      youtubeMusic: true,
      spotifyId: null,
    });
  });

  it("Spotify sozinho", async () => {
    expect(
      await build({ url: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC" }),
    ).toMatchObject({
      youtubeId: null,
      spotifyId: "4uLU6hMCjMI75M1A2tKUQC",
    });
  });

  it("YouTube + Spotify, em qualquer ordem", async () => {
    const yt = "https://youtu.be/dQw4w9WgXcQ";
    const sp = "spotify:track:4uLU6hMCjMI75M1A2tKUQC";
    for (const [url, altUrl] of [
      [yt, sp],
      [sp, yt],
    ]) {
      expect(await build({ url, altUrl })).toMatchObject({
        youtubeId: "dQw4w9WgXcQ",
        spotifyId: "4uLU6hMCjMI75M1A2tKUQC",
      });
    }
  });
});

describe("seedPlaylistFromJson: validação (nada é gravado se algo estiver errado)", () => {
  it.each([
    ["publicar sem título", minimal({ title: " ", publish: true }), "title"],
    ["título grande demais", minimal({ title: "x".repeat(81) }), "title"],
    ["descrição grande demais", minimal({ description: "x".repeat(301) }), "description"],
    ["nome de quem cria grande demais", minimal({ creatorName: "x".repeat(41) }), "creatorName"],
    ["fuso que não existe", minimal({ timezone: "Marte/Base" }), "timezone"],
    ["fuso que depende da máquina", minimal({ timezone: "local" }), "timezone"],
    ["horário sem zero à esquerda", minimal({ releaseTime: "8:00" }), "releaseTime"],
    ["horário 24:00", minimal({ releaseTime: "24:00" }), "releaseTime"],
    ["data no formato errado", minimal({ startDate: "01/12/2026" }), "startDate"],
    ["data que não existe", minimal({ startDate: "2026-02-31" }), "startDate"],
    ["modo desconhecido", minimal({ calendarMode: "aleatorio" }), "calendarMode"],
    ["dia de 59 s", minimal({ dayLengthSeconds: 59 }), "dayLengthSeconds"],
    ["dia de mais de 24 h", minimal({ dayLengthSeconds: 86_401 }), "dayLengthSeconds"],
    ["publish que não é booleano", minimal({ publish: "sim" }), "publish"],
    ["caractere nulo no título", minimal({ title: `a${NUL}b` }), "title"],
    ["caractere nulo na descrição", minimal({ description: `a${NUL}` }), "description"],
    ["caractere nulo no nome de quem cria", minimal({ creatorName: `${NUL}` }), "creatorName"],
    [
      "caractere nulo no título da faixa",
      minimal({ tracks: [track({ title: `a${NUL}` })] }),
      "tracks.0.title",
    ],
    [
      "caractere nulo no artista",
      minimal({ tracks: [track({ artist: `a${NUL}` })] }),
      "tracks.0.artist",
    ],
    [
      "caractere nulo no bilhete",
      minimal({ tracks: [track({ note: `um dois ${NUL} três` })] }),
      "tracks.0.note",
    ],
    [
      "caractere nulo na letra",
      minimal({ tracks: [track({ lyrics: { lang: "pt", body: `a${NUL}` } })] }),
      "tracks.0.lyrics.body",
    ],
    [
      "caractere nulo na tradução",
      minimal({ tracks: [track({ translation: { lang: "es", body: `a${NUL}` } })] }),
      "tracks.0.translation.body",
    ],
    [
      "caractere nulo na cifra",
      minimal({ tracks: [track({ chords: `[G]a${NUL}` })] }),
      "tracks.0.chords",
    ],
    ["campo que não existe (erro de digitação)", minimal({ publicar: true }), ""],
    ["publicar sem faixas", minimal({ tracks: [], publish: true }), "tracks"],
    ["61 faixas", minimal({ tracks: Array.from({ length: 61 }, () => track()) }), "tracks"],
    [
      "título da faixa grande demais",
      minimal({ tracks: [track({ title: "x".repeat(121) })] }),
      "tracks.0.title",
    ],
    [
      "bilhete grande demais",
      minimal({ tracks: [track({ note: "x".repeat(601) })] }),
      "tracks.0.note",
    ],
    [
      "letra grande demais",
      minimal({ tracks: [track({ lyrics: { lang: "pt", body: "x".repeat(10_001) } })] }),
      "tracks.0.lyrics.body",
    ],
    [
      "idioma da letra inválido",
      minimal({ tracks: [track({ lyrics: { lang: "não é idioma", body: "x" } })] }),
      "tracks.0.lyrics.lang",
    ],
    [
      "URL de outro site",
      minimal({ tracks: [track({ url: "https://vimeo.com/123" })] }),
      "tracks.0.url",
    ],
    [
      "URL do YouTube que não é de vídeo",
      minimal({ tracks: [track({ url: "https://www.youtube.com/playlist?list=PL1" })] }),
      "tracks.0.url",
    ],
    [
      "link curto do Spotify",
      minimal({ tracks: [track({ url: "https://spotify.link/AbCdEf" })] }),
      "tracks.0.url",
    ],
    [
      "URL grande demais",
      minimal({ tracks: [track({ url: "https://youtu.be/" + "a".repeat(500) })] }),
      "tracks.0.url",
    ],
    [
      "link alternativo da mesma plataforma",
      minimal({ tracks: [track({ altUrl: "https://youtu.be/9bZkp7q19f0" })] }),
      "tracks.0.altUrl",
    ],
    [
      "link alternativo inválido",
      minimal({ tracks: [track({ altUrl: "https://vimeo.com/1" })] }),
      "tracks.0.altUrl",
    ],
    ["campo desconhecido na faixa", minimal({ tracks: [track({ capa: "x.jpg" })] }), ""],
  ])("%s", async (_name, input, path) => {
    const issues = await issuesOf(input);
    expect(issues.length).toBeGreaterThan(0);
    if (path)
      expect(
        issues.some((i) => i.startsWith(path)),
        issues.join(" | "),
      ).toBe(true);
    expect(await count(schema.playlists)).toBe(0);
  });

  it("o rascunho pode vir sem título, sem faixas e com faixas sem título nem artista", async () => {
    const empty = await seedPlaylistFromJson(minimal({ title: "", tracks: [] }));
    expect(empty).toMatchObject({ status: "draft", trackCount: 0 });
    const untitled = await seedPlaylistFromJson(
      minimal({ tracks: [{ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }] }),
    );
    const playlist = (await playlistsRepo.findBySlug(db, untitled.slug))!;
    const [only] = await tracksRepo.listByPlaylist(db, playlist.id);
    expect(only).toMatchObject({ title: "", artist: "" });
  });

  it("publicar com faixa sem título vale, como no editor", async () => {
    const result = await seedPlaylistFromJson(
      minimal({ publish: true, tracks: [track({ title: "", artist: " " })] }),
    );
    expect(result.status).toBe("published");
  });

  it("a cifra entra como texto `chords`, sem idioma", async () => {
    const result = await seedPlaylistFromJson(
      minimal({ tracks: [track({ chords: "[G]Sol [D]lá" }), track({ chords: "  " })] }),
    );
    const playlist = (await playlistsRepo.findBySlug(db, result.slug))!;
    const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
    const texts = await textsRepo.getMany(
      db,
      tracks.map((t) => t.id),
    );
    expect(texts.map((row) => [row.trackId, row.kind, row.lang, row.body])).toEqual([
      [tracks[0]!.id, "chords", "und", "[G]Sol [D]lá"],
    ]);
  });

  it("aceita `version: 1` e recusa outra versão", async () => {
    expect(await issuesOf(minimal({ version: 1 }))).toEqual([]);
    expect((await issuesOf(minimal({ version: 2 }))).some((i) => i.startsWith("version"))).toBe(
      true,
    );
  });

  it("não é um objeto: erro, nada gravado", async () => {
    for (const input of [null, undefined, "texto", 42, [], [minimal()]]) {
      expect((await issuesOf(input)).length, JSON.stringify(input)).toBeGreaterThan(0);
    }
    expect(await count(schema.playlists)).toBe(0);
  });

  it("um erro na última faixa não deixa a playlist pela metade", async () => {
    const tracks = [track(), track(), track(), track({ url: "https://vimeo.com/1" })];
    expect((await issuesOf(minimal({ tracks }))).length).toBeGreaterThan(0);
    expect(await count(schema.playlists)).toBe(0);
    expect((await db.select().from(schema.tracks)).length).toBe(0);
  });

  it("uma falha do banco no meio da gravação desfaz a playlist inteira", async () => {
    const calls = { n: 0 };
    const real = notesRepo.upsert;
    const spy = vi.spyOn(notesRepo, "upsert").mockImplementation(async (...args) => {
      calls.n += 1;
      if (calls.n === 2) throw new Error("falha simulada do banco");
      return real(...args);
    });
    try {
      // as duas primeiras faixas já foram gravadas quando o bilhete da segunda falha
      const tracks = [
        track({ note: "um dois três" }),
        track({ note: "quatro cinco seis" }),
        track(),
      ];
      await expect(seedPlaylistFromJson(minimal({ tracks }))).rejects.toThrow(
        "falha simulada do banco",
      );
    } finally {
      spy.mockRestore();
    }
    expect(calls.n).toBe(2);
    expect(await count(schema.playlists)).toBe(0);
    expect((await db.select().from(schema.tracks)).length).toBe(0);
    expect((await db.select().from(schema.trackNotes)).length).toBe(0);
  });

  it("mostra todos os problemas de uma vez, não só o primeiro", async () => {
    const issues = await issuesOf(
      minimal({ title: "x".repeat(81), timezone: "Marte/Base", releaseTime: "99:99" }),
    );
    expect(issues.length).toBeGreaterThanOrEqual(3);
  });

  it("aceita os limites exatos", async () => {
    const result = await seedPlaylistFromJson(
      minimal({
        title: "x".repeat(80),
        description: "x".repeat(300),
        creatorName: "x".repeat(40),
        tracks: Array.from({ length: 60 }, () =>
          track({
            title: "x".repeat(120),
            artist: "x".repeat(120),
            note: "palavra ".repeat(75).trim(),
          }),
        ),
      }),
    );
    expect(result.trackCount).toBe(60);
  });
});

describe("insertPlaylistFile com sorteios guardados (T101)", () => {
  const body = "Um dois três quatro cinco seis sete oito nove dez onze.";
  const stored = {
    body,
    mode: "words" as const,
    tokens: ["Um", "dois"],
    initialOrder: [1, 0],
    settleOrder: [0, 1],
    tokenIds: ["a1", "b2"],
    groups: null,
  };
  const file = (note: string) =>
    playlistFile.parse(minimal({ tracks: [track({ note }), track({ note: body })] }));
  const noteAt = async (token: string, index: number) => {
    const playlist = (await playlistsRepo.findByEditTokenHash(db, hashToken(token)))!;
    const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
    return (await notesRepo.getMany(db, [tracks[index]!.id])).get(tracks[index]!.id)!;
  };

  it("grava o sorteio do índice quando o texto é o mesmo; os outros índices sorteiam", async () => {
    const { editToken } = await insertPlaylistFile(file(body), at(0), {
      draws: new Map([[0, stored]]),
    });
    expect(await noteAt(editToken, 0)).toMatchObject({
      tokens: stored.tokens,
      initialOrder: stored.initialOrder,
      settleOrder: stored.settleOrder,
      tokenIds: stored.tokenIds,
    });
    expect((await noteAt(editToken, 1)).tokenIds).not.toEqual(stored.tokenIds);
  });

  it("com o texto diferente o sorteio guardado não vale: sorteia de novo", async () => {
    const { editToken } = await insertPlaylistFile(file(body + " Doze."), at(0), {
      draws: new Map([[0, stored]]),
    });
    expect((await noteAt(editToken, 0)).tokenIds).not.toEqual(stored.tokenIds);
  });
});
