import { and, eq, gt, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { prepareNote } from "../../core/reveal";
import { seededRandom } from "../../core/random";
import { db } from "../db/client";
import * as schema from "../db/schema";
import * as listenersRepo from "./listeners";
import * as notesRepo from "./notes";
import * as playlistsRepo from "./playlists";
import * as textsRepo from "./texts";
import * as tracksRepo from "./tracks";

let counter = 0;

const newPlaylist = (over: Partial<playlistsRepo.NewPlaylist> = {}): playlistsRepo.NewPlaylist => {
  counter += 1;
  return {
    slug: `slug-${counter}`,
    editTokenHash: `hash-${counter}`,
    startDate: "2026-12-01",
    ...over,
  };
};

const ytTrack = (n: number): tracksRepo.NewTrack => ({
  title: `Faixa ${n}`,
  youtubeId: String(n).padStart(11, "a"),
});

async function playlistWithTracks(count: number) {
  const playlist = await playlistsRepo.insert(db, newPlaylist());
  const created = [];
  for (let n = 1; n <= count; n++)
    created.push(await tracksRepo.insertAtEnd(db, playlist.id, ytTrack(n)));
  return { playlist, tracks: created };
}

const titlesInOrder = async (playlistId: string) =>
  (await tracksRepo.listByPlaylist(db, playlistId)).map((t) => t.title);
const positionsInOrder = async (playlistId: string) =>
  (await tracksRepo.listByPlaylist(db, playlistId)).map((t) => t.position);

/** Código SQLSTATE do erro do Postgres (o Drizzle o embrulha em `cause`), ou undefined se não falhou. */
async function pgCode(promise: PromiseLike<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (err) {
    const e = err as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code ?? "sem-código";
  }
  return undefined;
}

const UNIQUE = "23505";
const CHECK = "23514";

describe("playlists", () => {
  it("insere com os padrões do schema", async () => {
    const row = await playlistsRepo.insert(db, newPlaylist());
    expect(row).toMatchObject({
      title: "",
      description: null,
      timezone: "America/Sao_Paulo",
      releaseTime: "08:00",
      startDate: "2026-12-01",
      calendarMode: "fixed",
      dayLengthSeconds: 86400,
      status: "draft",
      publishedAt: null,
      removedAt: null,
    });
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.createdAt).toBeInstanceOf(Date);
  });

  it("encontra por id, slug e hash do token; o que não existe dá undefined", async () => {
    const row = await playlistsRepo.insert(
      db,
      newPlaylist({ slug: "meu-slug", editTokenHash: "meu-hash" }),
    );
    expect((await playlistsRepo.findById(db, row.id))?.id).toBe(row.id);
    expect((await playlistsRepo.findBySlug(db, "meu-slug"))?.id).toBe(row.id);
    expect((await playlistsRepo.findByEditTokenHash(db, "meu-hash"))?.id).toBe(row.id);
    expect(await playlistsRepo.findBySlug(db, "nao-existe")).toBeUndefined();
    expect(await playlistsRepo.findByEditTokenHash(db, "nao-existe")).toBeUndefined();
    expect(
      await playlistsRepo.findById(db, "00000000-0000-4000-8000-000000000000"),
    ).toBeUndefined();
  });

  it("update muda os campos e atualiza updatedAt", async () => {
    const row = await playlistsRepo.insert(db, newPlaylist());
    await new Promise((resolve) => setTimeout(resolve, 5));
    const updated = await playlistsRepo.update(db, row.id, {
      title: "Doze canções",
      status: "published",
      publishedAt: new Date("2026-11-30T12:00:00Z"),
    });
    expect(updated).toMatchObject({ title: "Doze canções", status: "published" });
    expect(updated!.publishedAt?.toISOString()).toBe("2026-11-30T12:00:00.000Z");
    expect(updated!.updatedAt.getTime()).toBeGreaterThan(row.updatedAt.getTime());
    expect(updated!.editTokenHash).toBe(row.editTokenHash);
  });

  it("update com patch vazio só mexe em updatedAt; com id desconhecido devolve undefined", async () => {
    const row = await playlistsRepo.insert(db, newPlaylist({ title: "igual" }));
    expect((await playlistsRepo.update(db, row.id, {}))?.title).toBe("igual");
    expect(
      await playlistsRepo.update(db, "00000000-0000-4000-8000-000000000000", { title: "x" }),
    ).toBeUndefined();
  });

  it("slug e hash do token são únicos", async () => {
    await playlistsRepo.insert(db, newPlaylist({ slug: "repetido", editTokenHash: "h1" }));
    expect(await pgCode(playlistsRepo.insert(db, newPlaylist({ slug: "repetido" })))).toBe(UNIQUE);
    expect(await pgCode(playlistsRepo.insert(db, newPlaylist({ editTokenHash: "h1" })))).toBe(
      UNIQUE,
    );
  });

  it("o banco recusa dia fora de 60 a 86400 s e horário inválido", async () => {
    expect(await pgCode(playlistsRepo.insert(db, newPlaylist({ dayLengthSeconds: 59 })))).toBe(
      CHECK,
    );
    expect(await pgCode(playlistsRepo.insert(db, newPlaylist({ dayLengthSeconds: 86401 })))).toBe(
      CHECK,
    );
    expect(await pgCode(playlistsRepo.insert(db, newPlaylist({ releaseTime: "24:00" })))).toBe(
      CHECK,
    );
    expect(
      await playlistsRepo.insert(db, newPlaylist({ dayLengthSeconds: 300, releaseTime: "23:59" })),
    ).toBeTruthy();
  });

  it("remove apaga a playlist e tudo o que depende dela", async () => {
    const { playlist, tracks } = await playlistWithTracks(2);
    const track = tracks[0]!;
    await notesRepo.upsert(db, track.id, {
      body: "um dois",
      ...prepareNote("um dois", seededRandom(1)),
    });
    await textsRepo.upsert(db, track.id, "lyrics", "pt-BR", "letra");
    await listenersRepo.insert(db, { playlistId: playlist.id, tokenHash: "tok" });
    await db.insert(schema.reports).values({ playlistId: playlist.id, reason: "spam" });
    await db.insert(schema.pushSubscriptions).values({
      playlistId: playlist.id,
      endpoint: "https://push.example/1",
      p256dh: "k",
      auth: "a",
    });

    expect(await playlistsRepo.remove(db, playlist.id)).toBe(true);
    expect(await playlistsRepo.remove(db, playlist.id)).toBe(false);

    for (const table of [
      schema.tracks,
      schema.trackNotes,
      schema.trackTexts,
      schema.listeners,
      schema.reports,
      schema.pushSubscriptions,
    ]) {
      expect(
        await db.select().from(table),
        String((table as { _: { name: string } })._?.name),
      ).toEqual([]);
    }
  });
});

describe("tracks", () => {
  it("insertAtEnd numera 1, 2, 3 e listByPlaylist devolve em ordem", async () => {
    const { playlist, tracks } = await playlistWithTracks(3);
    expect(tracks.map((t) => t.position)).toEqual([1, 2, 3]);
    expect(await titlesInOrder(playlist.id)).toEqual(["Faixa 1", "Faixa 2", "Faixa 3"]);
    expect(await tracksRepo.countByPlaylist(db, playlist.id)).toBe(3);
  });

  it("cada playlist tem a sua numeração", async () => {
    const a = await playlistWithTracks(2);
    const b = await playlistWithTracks(1);
    expect(await positionsInOrder(a.playlist.id)).toEqual([1, 2]);
    expect(await positionsInOrder(b.playlist.id)).toEqual([1]);
    expect(await tracksRepo.countByPlaylist(db, "00000000-0000-4000-8000-000000000000")).toBe(0);
  });

  it("guarda os dois links, o início do YouTube e o selo de YouTube Music", async () => {
    const playlist = await playlistsRepo.insert(db, newPlaylist());
    const row = await tracksRepo.insertAtEnd(db, playlist.id, {
      title: "Dois links",
      artist: "Banda",
      youtubeId: "dQw4w9WgXcQ",
      youtubeStart: 42,
      youtubeMusic: true,
      spotifyId: "4uLU6hMCjMI75M1A2tKUQC",
    });
    expect(row).toMatchObject({
      youtubeStart: 42,
      youtubeMusic: true,
      linkStatus: "unknown",
      artist: "Banda",
    });
  });

  it("recusa faixa sem nenhum link e posição fora da regra", async () => {
    const playlist = await playlistsRepo.insert(db, newPlaylist());
    expect(await pgCode(tracksRepo.insertAtEnd(db, playlist.id, { title: "sem link" }))).toBe(
      CHECK,
    );
    const { tracks } = await playlistWithTracks(1);
    const noLink = tracksRepo.update(db, tracks[0]!.id, { youtubeId: null, spotifyId: null });
    expect(await pgCode(noLink)).toBe(CHECK);
    expect(
      await pgCode(
        db.update(schema.tracks).set({ position: 0 }).where(eq(schema.tracks.id, tracks[0]!.id)),
      ),
    ).toBe(CHECK);
  });

  it("findInPlaylist só devolve a faixa da própria playlist; findByPosition acha pela posição", async () => {
    const a = await playlistWithTracks(2);
    const b = await playlistWithTracks(1);
    const [first, second] = a.tracks as [schema.Track, schema.Track];
    expect((await tracksRepo.findInPlaylist(db, a.playlist.id, second.id))?.id).toBe(second.id);
    expect(await tracksRepo.findInPlaylist(db, b.playlist.id, second.id)).toBeUndefined();
    expect((await tracksRepo.findById(db, first.id))?.title).toBe("Faixa 1");
    expect((await tracksRepo.findByPosition(db, a.playlist.id, 2))?.id).toBe(second.id);
    expect(await tracksRepo.findByPosition(db, a.playlist.id, 3)).toBeUndefined();
  });

  it("update muda os campos e atualiza updatedAt; id desconhecido devolve undefined", async () => {
    const { tracks } = await playlistWithTracks(1);
    const track = tracks[0]!;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const updated = await tracksRepo.update(db, track.id, {
      title: "Novo título",
      artist: "Nova banda",
      linkStatus: "broken",
      linkCheckedAt: new Date("2026-12-02T00:00:00Z"),
    });
    expect(updated).toMatchObject({
      title: "Novo título",
      artist: "Nova banda",
      linkStatus: "broken",
      position: 1,
    });
    expect(updated!.updatedAt.getTime()).toBeGreaterThan(track.updatedAt.getTime());
    expect(
      await tracksRepo.update(db, "00000000-0000-4000-8000-000000000000", { title: "x" }),
    ).toBeUndefined();
  });

  it("remove deixa um buraco e renumber fecha, mantendo a ordem", async () => {
    const { playlist, tracks } = await playlistWithTracks(5);
    expect(await tracksRepo.remove(db, tracks[1]!.id)).toBe(true);
    expect(await tracksRepo.remove(db, tracks[1]!.id)).toBe(false);
    expect(await positionsInOrder(playlist.id)).toEqual([1, 3, 4, 5]);
    await tracksRepo.renumber(db, playlist.id);
    expect(await positionsInOrder(playlist.id)).toEqual([1, 2, 3, 4]);
    expect(await titlesInOrder(playlist.id)).toEqual(["Faixa 1", "Faixa 3", "Faixa 4", "Faixa 5"]);
    const next = await tracksRepo.insertAtEnd(db, playlist.id, ytTrack(9));
    expect(next.position).toBe(5);
  });

  it("renumber sobrevive à leitura sequencial em ordem física inversa (onde um UPDATE position - 1 falha)", async () => {
    const playlist = await playlistsRepo.insert(db, newPlaylist());
    // Inseridas de trás para frente: a ordem física no disco é 6, 5, 4, 3, 2, 1.
    for (let position = 6; position >= 1; position--) {
      await db.insert(schema.tracks).values({
        playlistId: playlist.id,
        position,
        title: `p${position}`,
        youtubeId: String(position).padStart(11, "b"),
      });
    }
    const three = await tracksRepo.findByPosition(db, playlist.id, 3);
    await tracksRepo.remove(db, three!.id);

    await db.transaction(async (tx) => {
      // Força a leitura na ordem física, que é o caso em que a versão ingênua colide.
      await tx.execute(sql`set local enable_indexscan = off`);
      await tx.execute(sql`set local enable_bitmapscan = off`);
      await tx.execute(sql`set local enable_indexonlyscan = off`);

      const naive = tx.transaction((savepoint) =>
        savepoint
          .update(schema.tracks)
          .set({ position: sql`${schema.tracks.position} - 1` })
          .where(and(eq(schema.tracks.playlistId, playlist.id), gt(schema.tracks.position, 3))),
      );
      expect(await pgCode(naive)).toBe(UNIQUE);

      await tracksRepo.renumber(tx, playlist.id); // dentro de uma transação vira um savepoint
    });

    expect(await positionsInOrder(playlist.id)).toEqual([1, 2, 3, 4, 5]);
    expect(await titlesInOrder(playlist.id)).toEqual(["p1", "p2", "p4", "p5", "p6"]);
  });

  describe("reorder", () => {
    it("trocar duas faixas viola o índice único se for feito de uma vez, e o reorder não", async () => {
      const { playlist, tracks } = await playlistWithTracks(2);
      const [a, b] = tracks as [schema.Track, schema.Track];

      // O caminho ingênuo: A vai para a posição 2, que o B ainda ocupa.
      const naive = db.update(schema.tracks).set({ position: 2 }).where(eq(schema.tracks.id, a.id));
      expect(await pgCode(naive)).toBe(UNIQUE);

      await tracksRepo.reorder(db, playlist.id, [b.id, a.id]);
      expect(await titlesInOrder(playlist.id)).toEqual(["Faixa 2", "Faixa 1"]);
      expect(await positionsInOrder(playlist.id)).toEqual([1, 2]);
    });

    it("inverte uma lista inteira", async () => {
      const { playlist, tracks } = await playlistWithTracks(6);
      await tracksRepo.reorder(db, playlist.id, tracks.map((t) => t.id).reverse());
      expect(await titlesInOrder(playlist.id)).toEqual([
        "Faixa 6",
        "Faixa 5",
        "Faixa 4",
        "Faixa 3",
        "Faixa 2",
        "Faixa 1",
      ]);
      expect(await positionsInOrder(playlist.id)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it("mantém a mesma ordem quando a lista é igual à atual", async () => {
      const { playlist, tracks } = await playlistWithTracks(3);
      await tracksRepo.reorder(
        db,
        playlist.id,
        tracks.map((t) => t.id),
      );
      expect(await titlesInOrder(playlist.id)).toEqual(["Faixa 1", "Faixa 2", "Faixa 3"]);
    });

    it("lista incompleta, repetida ou com ID de outra playlist: erro e nada muda", async () => {
      const { playlist, tracks } = await playlistWithTracks(3);
      const other = await playlistWithTracks(1);
      const ids = tracks.map((t) => t.id) as [string, string, string];
      const before = await tracksRepo.listByPlaylist(db, playlist.id);

      const bad = [
        [ids[2], ids[0]], // falta uma
        [ids[0], ids[0], ids[1]], // repete uma e esquece outra
        [ids[0], ids[1], other.tracks[0]!.id], // ID de outra playlist no lugar da terceira
      ];
      for (const list of bad) {
        await expect(tracksRepo.reorder(db, playlist.id, list)).rejects.toThrow(
          /não cobre todas as faixas/,
        );
        expect(await tracksRepo.listByPlaylist(db, playlist.id)).toEqual(before);
      }
      expect(await positionsInOrder(other.playlist.id)).toEqual([1]);
    });

    it("não mexe nas faixas de outras playlists", async () => {
      const a = await playlistWithTracks(3);
      const b = await playlistWithTracks(3);
      await tracksRepo.reorder(db, a.playlist.id, a.tracks.map((t) => t.id).reverse());
      expect(await titlesInOrder(b.playlist.id)).toEqual(["Faixa 1", "Faixa 2", "Faixa 3"]);
    });
  });

  it("inserções simultâneas nunca repetem posição nem deixam buraco", async () => {
    const playlist = await playlistsRepo.insert(db, newPlaylist());
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => tracksRepo.insertAtEnd(db, playlist.id, ytTrack(i + 1))),
    );
    const ok = results.filter((r) => r.status === "fulfilled").length;
    for (const r of results) {
      if (r.status === "rejected") {
        const e = r.reason as { code?: string; cause?: { code?: string } };
        expect(e.cause?.code ?? e.code).toBe(UNIQUE);
      }
    }
    expect(ok).toBeGreaterThanOrEqual(1);
    expect(await positionsInOrder(playlist.id)).toEqual(
      Array.from({ length: ok }, (_, i) => i + 1),
    );
  });
});

describe("notes", () => {
  const note = (body: string, seed = 1) => ({ body, ...prepareNote(body, seededRandom(seed)) });

  it("upsert cria e depois substitui os cinco campos juntos", async () => {
    const { tracks } = await playlistWithTracks(1);
    const trackId = tracks[0]!.id;
    const first = note("quem canta seus males espanta", 1);
    const created = await notesRepo.upsert(db, trackId, first);
    expect(created).toMatchObject({
      trackId,
      body: first.body,
      tokens: first.tokens,
      initialOrder: first.initialOrder,
      settleOrder: first.settleOrder,
      tokenIds: first.tokenIds,
    });

    const second = note("outro bilhete bem diferente do primeiro", 2);
    const replaced = await notesRepo.upsert(db, trackId, second);
    expect(replaced).toMatchObject({
      body: second.body,
      tokens: second.tokens,
      initialOrder: second.initialOrder,
      settleOrder: second.settleOrder,
      tokenIds: second.tokenIds,
    });
    expect(replaced.updatedAt.getTime()).toBeGreaterThanOrEqual(created.updatedAt.getTime());
    expect(await db.select().from(schema.trackNotes)).toHaveLength(1);
  });

  it("as listas voltam do jsonb como arrays de números e de textos", async () => {
    const { tracks } = await playlistWithTracks(1);
    await notesRepo.upsert(db, tracks[0]!.id, note("a b c d e"));
    const stored = (await notesRepo.getMany(db, [tracks[0]!.id])).get(tracks[0]!.id)!;
    expect(stored.initialOrder.every((n) => typeof n === "number")).toBe(true);
    expect(stored.settleOrder.every((n) => typeof n === "number")).toBe(true);
    expect(stored.tokens).toEqual(["a", "b", "c", "d", "e"]);
    expect(new Set(stored.tokenIds).size).toBe(5);
  });

  it("o modo e os grupos de letras fazem a viagem de ida e volta; os outros modos guardam null", async () => {
    const { tracks } = await playlistWithTracks(3);
    await notesRepo.upsert(db, tracks[0]!.id, note("Boa noite"));
    await notesRepo.upsert(db, tracks[1]!.id, note("quem canta seus males espanta"));
    await notesRepo.upsert(db, tracks[2]!.id, note("Oi"));
    const map = await notesRepo.getMany(
      db,
      tracks.map((t) => t.id),
    );
    expect(map.get(tracks[0]!.id)).toMatchObject({ mode: "letters", groups: [3, 5] });
    expect(map.get(tracks[0]!.id)!.tokens.join("")).toBe("Boanoite");
    expect(map.get(tracks[1]!.id)).toMatchObject({ mode: "words", groups: null });
    expect(map.get(tracks[2]!.id)).toMatchObject({ mode: "none", groups: null });
  });

  it("regravar o bilhete troca também o modo (de letras para palavras e de volta)", async () => {
    const { tracks } = await playlistWithTracks(1);
    const id = tracks[0]!.id;
    await notesRepo.upsert(db, id, note("Boa noite"));
    const words = await notesRepo.upsert(db, id, note("quem canta seus males espanta"));
    expect(words).toMatchObject({ mode: "words", groups: null });
    const letters = await notesRepo.upsert(db, id, note("Boa noite"));
    expect(letters).toMatchObject({ mode: "letters", groups: [3, 5] });
  });

  it("getMany devolve só as faixas que têm bilhete, e uma lista vazia dá um mapa vazio", async () => {
    const { tracks } = await playlistWithTracks(3);
    await notesRepo.upsert(db, tracks[0]!.id, note("um dois"));
    await notesRepo.upsert(db, tracks[2]!.id, note("três quatro"));
    const map = await notesRepo.getMany(
      db,
      tracks.map((t) => t.id),
    );
    expect([...map.keys()].sort()).toEqual([tracks[0]!.id, tracks[2]!.id].sort());
    expect((await notesRepo.getMany(db, [])).size).toBe(0);
  });

  it("remove apaga o bilhete; apagar a faixa também", async () => {
    const { tracks } = await playlistWithTracks(2);
    await notesRepo.upsert(db, tracks[0]!.id, note("um dois"));
    await notesRepo.upsert(db, tracks[1]!.id, note("três quatro"));
    expect(await notesRepo.remove(db, tracks[0]!.id)).toBe(true);
    expect(await notesRepo.remove(db, tracks[0]!.id)).toBe(false);
    await tracksRepo.remove(db, tracks[1]!.id);
    expect(await db.select().from(schema.trackNotes)).toEqual([]);
  });
});

describe("texts", () => {
  it("guarda um texto de cada tipo por faixa", async () => {
    const { tracks } = await playlistWithTracks(1);
    const id = tracks[0]!.id;
    await textsRepo.upsert(db, id, "lyrics", "es", "letra original");
    await textsRepo.upsert(db, id, "translation", "pt-BR", "tradução");
    await textsRepo.upsert(db, id, "chords", "pt-BR", "[C]cifra");
    const rows = await textsRepo.getMany(db, [id]);
    expect(rows.map((r) => r.kind).sort()).toEqual(["chords", "lyrics", "translation"]);
  });

  it("gravar o mesmo tipo de novo substitui o anterior", async () => {
    const { tracks } = await playlistWithTracks(1);
    const id = tracks[0]!.id;
    const first = await textsRepo.upsert(db, id, "lyrics", "es", "primeira");
    const second = await textsRepo.upsert(db, id, "lyrics", "en", "segunda");
    expect(second).toMatchObject({ id: first.id, lang: "en", body: "segunda" });
    expect(await textsRepo.getMany(db, [id])).toHaveLength(1);
  });

  it("getMany junta várias faixas; lista vazia devolve vazio", async () => {
    const { tracks } = await playlistWithTracks(3);
    await textsRepo.upsert(db, tracks[0]!.id, "lyrics", "pt-BR", "a");
    await textsRepo.upsert(db, tracks[2]!.id, "lyrics", "pt-BR", "c");
    const rows = await textsRepo.getMany(
      db,
      tracks.map((t) => t.id),
    );
    expect(rows.map((r) => r.trackId).sort()).toEqual([tracks[0]!.id, tracks[2]!.id].sort());
    expect(await textsRepo.getMany(db, [])).toEqual([]);
  });

  it("remove apaga só o tipo pedido", async () => {
    const { tracks } = await playlistWithTracks(1);
    const id = tracks[0]!.id;
    await textsRepo.upsert(db, id, "lyrics", "es", "letra");
    await textsRepo.upsert(db, id, "translation", "pt-BR", "tradução");
    expect(await textsRepo.remove(db, id, "translation")).toBe(true);
    expect(await textsRepo.remove(db, id, "translation")).toBe(false);
    expect((await textsRepo.getMany(db, [id])).map((r) => r.kind)).toEqual(["lyrics"]);
  });

  it("o banco recusa um tipo que não existe", async () => {
    const { tracks } = await playlistWithTracks(1);
    const kind = "karaoke" as unknown as textsRepo.TextKind;
    expect(await pgCode(textsRepo.upsert(db, tracks[0]!.id, kind, "pt", "x"))).toBe("22P02");
  });
});

describe("listeners", () => {
  it("insere com o início padrão (agora) ou com um início dado", async () => {
    const playlist = await playlistsRepo.insert(db, newPlaylist());
    const before = Date.now();
    const now = await listenersRepo.insert(db, { playlistId: playlist.id, tokenHash: "t1" });
    expect(Math.abs(now.startedAt.getTime() - before)).toBeLessThan(5000);
    const given = await listenersRepo.insert(db, {
      playlistId: playlist.id,
      tokenHash: "t2",
      startedAt: new Date("2026-12-03T15:20:00Z"),
    });
    expect(given.startedAt.toISOString()).toBe("2026-12-03T15:20:00.000Z");
  });

  it("findByTokenHash é restrito à playlist", async () => {
    const a = await playlistsRepo.insert(db, newPlaylist());
    const b = await playlistsRepo.insert(db, newPlaylist());
    const listener = await listenersRepo.insert(db, { playlistId: a.id, tokenHash: "meu-token" });
    expect((await listenersRepo.findByTokenHash(db, a.id, "meu-token"))?.id).toBe(listener.id);
    expect(await listenersRepo.findByTokenHash(db, b.id, "meu-token")).toBeUndefined();
    expect(await listenersRepo.findByTokenHash(db, a.id, "outro")).toBeUndefined();
  });

  it("o hash do token é único no banco todo", async () => {
    const a = await playlistsRepo.insert(db, newPlaylist());
    const b = await playlistsRepo.insert(db, newPlaylist());
    await listenersRepo.insert(db, { playlistId: a.id, tokenHash: "igual" });
    expect(await pgCode(listenersRepo.insert(db, { playlistId: b.id, tokenHash: "igual" }))).toBe(
      UNIQUE,
    );
  });

  it("listStarts devolve os inícios em ordem e countByPlaylist conta só a playlist", async () => {
    const a = await playlistsRepo.insert(db, newPlaylist());
    const b = await playlistsRepo.insert(db, newPlaylist());
    const starts = ["2026-12-03T10:00:00Z", "2026-12-01T10:00:00Z", "2026-12-02T10:00:00Z"];
    for (const [i, startedAt] of starts.entries()) {
      await listenersRepo.insert(db, {
        playlistId: a.id,
        tokenHash: `a${i}`,
        startedAt: new Date(startedAt),
      });
    }
    await listenersRepo.insert(db, { playlistId: b.id, tokenHash: "b0" });
    expect((await listenersRepo.listStarts(db, a.id)).map((d) => d.toISOString())).toEqual([
      "2026-12-01T10:00:00.000Z",
      "2026-12-02T10:00:00.000Z",
      "2026-12-03T10:00:00.000Z",
    ]);
    expect(await listenersRepo.countByPlaylist(db, a.id)).toBe(3);
    expect(await listenersRepo.countByPlaylist(db, b.id)).toBe(1);
    expect(await listenersRepo.listStarts(db, "00000000-0000-4000-8000-000000000000")).toEqual([]);
  });
});

describe("isolamento entre testes", () => {
  it("o banco começa vazio a cada teste (parte 1)", async () => {
    expect(await db.select().from(schema.playlists)).toEqual([]);
    await playlistsRepo.insert(db, newPlaylist({ slug: "fica-so-neste-teste" }));
  });

  it("o banco começa vazio a cada teste (parte 2)", async () => {
    expect(await db.select().from(schema.playlists)).toEqual([]);
  });
});
