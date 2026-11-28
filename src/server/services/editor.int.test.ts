import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { tokenize } from "../../core/reveal";
import { db } from "../db/client";
import { playlists } from "../db/schema";
import { resetEnvForTests } from "../env";
import { HttpError } from "../http/errors";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { hashToken } from "../security/tokens";
import { DAY, T0, at } from "../test/fixtures";
import {
  addTrack,
  createPlaylist,
  creatorInviteNeeded,
  deletePlaylist,
  deleteTrack,
  getEditor,
  publish,
  reorderTracks,
  unpublish,
  updatePlaylist,
  updateTrack,
} from "./editor";
import { getListenerPage, startListener } from "./listener";
import { tokenKey } from "../http/editor-key";

// Calendário dos testes: UTC às 00:00, começando em 2026-12-01. A faixa n é liberada em T0 + (n − 1) dias
// e a revelação do bilhete começa 24 h antes.
const BEFORE = at(T0 - 30 * DAY);
/** Faixas 1 e 2 liberadas, a 3 em revelação, a 4 e a 5 fechadas. */
const DAY_TWO = at(T0 + DAY + 3_600_000);

const ytId = (n: number) => `vid${String(n).padStart(8, "0")}`;
const spId = (n: number) => `sp${String(n).padStart(20, "0")}`;
const yt = (n: number, query = "") => `https://www.youtube.com/watch?v=${ytId(n)}${query}`;
const sp = (n: number) => `https://open.spotify.com/track/${spId(n)}`;

beforeEach(() => {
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

/** Um rascunho no calendário acima, com `trackCount` faixas do YouTube. Devolve o token. */
async function draft(trackCount = 0): Promise<string> {
  const { editToken } = await createPlaylist({ timezone: "UTC" }, BEFORE);
  await updatePlaylist(
    tokenKey(editToken),
    { releaseTime: "00:00", startDate: "2026-12-01" },
    BEFORE,
  );
  for (let n = 1; n <= trackCount; n++) await addTrack(tokenKey(editToken), { url: yt(n) }, BEFORE);
  return editToken;
}

async function published(trackCount = 5): Promise<string> {
  const token = await draft(trackCount);
  await updatePlaylist(tokenKey(token), { title: "Doze canções" }, BEFORE);
  await publish(tokenKey(token), BEFORE);
  return token;
}

async function fails(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error, `esperava ${status} ${code}`).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status, code });
}

/** Como `fails`, e confere também qual mensagem o 409 leva (a chave de `error.*`). */
async function failsWith(promise: Promise<unknown>, status: number, code: string, key: string) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error, `esperava ${status} ${code} ${key}`).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status, code, key });
}

const idsOf = async (token: string, now = BEFORE) =>
  (await getEditor(tokenKey(token), now)).tracks.map((track) => track.id);
const titlesOf = async (token: string, now = BEFORE) =>
  (await getEditor(tokenKey(token), now)).tracks.map((track) => track.title);
const playlistOf = (token: string) => playlistsRepo.findByEditTokenHash(db, hashToken(token));

describe("createPlaylist", () => {
  it("cria um rascunho com os padrões e devolve o token e o link de edição", async () => {
    const created = await createPlaylist({}, at(T0));
    expect(created.editToken).toMatch(/^[0-9a-zA-Z]{24}$/);
    expect(created.editUrl).toBe(`https://sereno.example.com/e/${created.editToken}`);

    const playlist = await playlistOf(created.editToken);
    expect(playlist).toMatchObject({
      status: "draft",
      title: "",
      timezone: "America/Sao_Paulo",
      releaseTime: "08:00",
      calendarMode: "fixed",
      dayLengthSeconds: 86_400,
      publishedAt: null,
    });
    expect(playlist!.slug).toMatch(/^rascunho-[a-z2-9]{8}$/);
    // No banco fica só o hash do token.
    expect(playlist!.editTokenHash).toBe(hashToken(created.editToken));
    expect(playlist!.editTokenHash).not.toContain(created.editToken);
  });

  it("a data de início é amanhã no fuso de quem cria", async () => {
    // 2026-12-01 01:00 UTC ainda é 30/11 em São Paulo (UTC−3) e já é 1/12 em UTC.
    const now = at(T0 + 3_600_000);
    const saoPaulo = await createPlaylist({ timezone: "America/Sao_Paulo" }, now);
    const utc = await createPlaylist({ timezone: "UTC" }, now);
    expect((await playlistOf(saoPaulo.editToken))!.startDate).toBe("2026-12-01");
    expect((await playlistOf(utc.editToken))!.startDate).toBe("2026-12-02");
  });

  it("rascunhos diferentes têm tokens e slugs diferentes", async () => {
    const a = await createPlaylist({}, at(T0));
    const b = await createPlaylist({}, at(T0));
    expect(a.editToken).not.toBe(b.editToken);
    expect((await playlistOf(a.editToken))!.slug).not.toBe((await playlistOf(b.editToken))!.slug);
  });

  it("fuso inexistente: 400", async () => {
    await fails(createPlaylist({ timezone: "Marte/Olympus" }, at(T0)), 400, "VALIDATION");
  });

  describe("com CREATOR_INVITE_CODE", () => {
    beforeEach(() => {
      vi.stubEnv("CREATOR_INVITE_CODE", "segredo-da-casa");
      resetEnvForTests();
    });

    it("sem código ou com código errado: 403 INVITE_REQUIRED, e nada é criado", async () => {
      await fails(createPlaylist({}, at(T0)), 403, "INVITE_REQUIRED");
      await fails(createPlaylist({ inviteCode: "errado" }, at(T0)), 403, "INVITE_REQUIRED");
      expect(await db.select().from(playlists)).toHaveLength(0);
    });

    it("com o código certo cria", async () => {
      const created = await createPlaylist({ inviteCode: "segredo-da-casa" }, at(T0));
      expect(await playlistOf(created.editToken)).toBeDefined();
    });

    it("com CREATOR_INVITE_FREE_PLAYLISTS=3: as 3 primeiras saem sem código, a 4ª pede", async () => {
      vi.stubEnv("CREATOR_INVITE_FREE_PLAYLISTS", "3");
      resetEnvForTests();
      expect(await creatorInviteNeeded()).toBe(false);
      for (let i = 0; i < 3; i++) await createPlaylist({}, at(T0));
      expect(await playlistsRepo.countAll(db)).toBe(3);
      expect(await creatorInviteNeeded()).toBe(true);
      await fails(createPlaylist({}, at(T0)), 403, "INVITE_REQUIRED");
      await fails(createPlaylist({ inviteCode: "errado" }, at(T0)), 403, "INVITE_REQUIRED");
      expect(await db.select().from(playlists)).toHaveLength(3);
      await createPlaylist({ inviteCode: "segredo-da-casa" }, at(T0));
      expect(await db.select().from(playlists)).toHaveLength(4);
    });

    it("removidas e rascunhos contam: apagar não devolve vagas grátis a quem cria em massa", async () => {
      vi.stubEnv("CREATOR_INVITE_FREE_PLAYLISTS", "2");
      resetEnvForTests();
      const first = await createPlaylist({}, at(T0));
      await createPlaylist({}, at(T0));
      const row = await playlistOf(first.editToken);
      await db
        .update(playlists)
        .set({ removedAt: at(T0) })
        .where(eq(playlists.id, row!.id));
      await fails(createPlaylist({}, at(T0)), 403, "INVITE_REQUIRED");
    });
  });

  it("sem CREATOR_INVITE_CODE, o limite grátis sozinho não pede nada", async () => {
    vi.stubEnv("CREATOR_INVITE_FREE_PLAYLISTS", "1");
    resetEnvForTests();
    for (let i = 0; i < 3; i++) await createPlaylist({}, at(T0));
    expect(await creatorInviteNeeded()).toBe(false);
  });
});

describe("getEditor", () => {
  it("token que não existe, ou que não tem o formato: 404 igual", async () => {
    await draft(1);
    await fails(getEditor(tokenKey("a".repeat(24)), at(T0)), 404, "NOT_FOUND");
    await fails(getEditor(tokenKey(""), at(T0)), 404, "NOT_FOUND");
    await fails(getEditor(tokenKey("x".repeat(5000)), at(T0)), 404, "NOT_FOUND");
    await fails(getEditor(tokenKey("'; drop table playlists; --"), at(T0)), 404, "NOT_FOUND");
  });

  it("rascunho: tudo editável, sem link público, com os limites", async () => {
    const token = await draft(2);
    const view = await getEditor(tokenKey(token), at(T0 + 10 * DAY));
    expect(view.playlist).toMatchObject({
      status: "draft",
      publicUrl: null,
      calendarEditable: true,
      listenerCount: 0,
    });
    expect(view.tracks.map((track) => track.editable)).toEqual([true, true]);
    expect(view.limits).toEqual({ maxTracks: 60, maxNote: 600, maxEpilogue: 600 });
  });

  it("publicada: link público; só as faixas que ninguém recebeu são editáveis; as fases batem", async () => {
    const token = await published();
    const view = await getEditor(tokenKey(token), DAY_TWO);
    expect(view.playlist.publicUrl).toBe(`https://sereno.example.com/p/${view.playlist.slug}`);
    expect(view.playlist.calendarEditable).toBe(false);
    expect(view.tracks.map((track) => [track.position, track.phase, track.editable])).toEqual([
      [1, "released", false],
      [2, "released", false],
      [3, "revealing", true],
      [4, "locked", true],
      [5, "locked", true],
    ]);
  });

  it("modo presente: o início de um ouvinte trava as faixas que ele já recebeu", async () => {
    const token = await draft(4);
    await updatePlaylist(
      tokenKey(token),
      { title: "Presente", calendarMode: "per_listener" },
      BEFORE,
    );
    await publish(tokenKey(token), BEFORE);
    const playlist = (await playlistOf(token))!;

    expect((await getEditor(tokenKey(token), at(T0))).tracks.every((track) => track.editable)).toBe(
      true,
    );

    await listenersRepo.insert(db, {
      playlistId: playlist.id,
      tokenHash: hashToken("ouvinte-1"),
      startedAt: at(T0),
    });
    const view = await getEditor(tokenKey(token), at(T0 + DAY + 1000));
    expect(view.playlist).toMatchObject({ listenerCount: 1, calendarEditable: false });
    expect(view.tracks.map((track) => track.editable)).toEqual([false, false, true, true]);
  });

  it("o texto do bilhete, a letra, a tradução e a cifra chegam inteiros ao criador, mesmo antes da hora", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    await updateTrack(
      tokenKey(token),
      track!.id,
      {
        note: "Para ouvir de manhã",
        lyrics: { lang: "pt-BR", body: "la la" },
        translation: { lang: "es", body: "la la es" },
        chords: { body: "C G Am" },
      },
      BEFORE,
    );
    const [full] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    expect(full).toMatchObject({
      phase: "locked",
      note: "Para ouvir de manhã",
      lyrics: { lang: "pt-BR", body: "la la" },
      translation: { lang: "es", body: "la la es" },
      chords: { body: "C G Am" },
    });
  });
});

describe("addTrack", () => {
  it("as faixas entram nas posições 1, 2, 3, com título, artista e link vindos do oEmbed", async () => {
    const token = await draft();
    await addTrack(tokenKey(token), { url: yt(1) }, BEFORE);
    await addTrack(tokenKey(token), { url: sp(2) }, BEFORE);
    const view = await addTrack(tokenKey(token), { url: yt(3, "&t=90") }, BEFORE);

    expect(view.tracks.map((track) => track.position)).toEqual([1, 2, 3]);
    expect(view.tracks[0]).toMatchObject({
      title: `Faixa ${ytId(1)}`,
      artist: `Artista ${ytId(1)}`,
      youtube: { id: ytId(1), start: 0, music: false, url: yt(1) },
      spotify: null,
      linkStatus: "ok",
      note: "",
      lyrics: null,
      editable: true,
    });
    expect(view.tracks[1]).toMatchObject({
      title: `Faixa ${spId(2)}`,
      youtube: null,
      spotify: { id: spId(2), url: sp(2) },
    });
    expect(view.tracks[2]!.youtube).toMatchObject({ id: ytId(3), start: 90 });
  });

  it("a 61ª faixa dá 409 LIMIT, e a playlist continua com 60", async () => {
    const token = await draft(60);
    await fails(addTrack(tokenKey(token), { url: yt(61) }, BEFORE), 409, "LIMIT");
    expect(await idsOf(token)).toHaveLength(60);
  });

  it("playlist cheia: o LIMIT vem antes da rede (com o oEmbed de verdade, nenhuma chamada sai)", async () => {
    const token = await draft(60);
    vi.stubEnv("SERENO_FAKE_OEMBED", "0");
    resetEnvForTests();
    await fails(addTrack(tokenKey(token), { url: yt(61), altUrl: sp(61) }, BEFORE), 409, "LIMIT");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("o link alternativo é da outra plataforma e a faixa fica com os dois", async () => {
    const token = await draft();
    const view = await addTrack(tokenKey(token), { url: yt(1), altUrl: sp(1) }, BEFORE);
    expect(view.tracks[0]).toMatchObject({
      youtube: { id: ytId(1) },
      spotify: { id: spId(1) },
    });
    // O link principal manda no título; o alternativo só completa o que faltar.
    expect(view.tracks[0]!.title).toBe(`Faixa ${ytId(1)}`);
  });

  it("o link alternativo da mesma plataforma: 422, e nada é gravado", async () => {
    const token = await draft();
    await fails(
      addTrack(tokenKey(token), { url: yt(1), altUrl: yt(2) }, BEFORE),
      422,
      "LINK_UNSUPPORTED",
    );
    await fails(
      addTrack(tokenKey(token), { url: sp(1), altUrl: sp(2) }, BEFORE),
      422,
      "LINK_UNSUPPORTED",
    );
    expect(await idsOf(token)).toHaveLength(0);
  });

  it("link que não é de faixa, ou alternativo que não é de faixa: 422", async () => {
    const token = await draft();
    await fails(
      addTrack(tokenKey(token), { url: "https://example.com/x" }, BEFORE),
      422,
      "LINK_UNSUPPORTED",
    );
    await fails(addTrack(tokenKey(token), { url: "tchau" }, BEFORE), 422, "LINK_UNSUPPORTED");
    await fails(
      addTrack(tokenKey(token), { url: yt(1), altUrl: "https://example.com/x" }, BEFORE),
      422,
      "LINK_UNSUPPORTED",
    );
    expect(await idsOf(token)).toHaveLength(0);
  });

  it("altUrl vazio ou nulo vale como ausente", async () => {
    const token = await draft();
    await addTrack(tokenKey(token), { url: yt(1), altUrl: "" }, BEFORE);
    const view = await addTrack(tokenKey(token), { url: yt(2), altUrl: null }, BEFORE);
    expect(view.tracks.map((track) => track.spotify)).toEqual([null, null]);
  });

  it("token errado: 404 antes de qualquer outra coisa", async () => {
    await fails(addTrack(tokenKey("z".repeat(24)), { url: "tchau" }, BEFORE), 404, "NOT_FOUND");
  });

  it("depois de publicada e com faixas liberadas, ainda se adiciona no fim", async () => {
    const token = await published();
    const view = await addTrack(tokenKey(token), { url: yt(6) }, DAY_TWO);
    expect(view.tracks).toHaveLength(6);
    expect(view.tracks[5]).toMatchObject({ position: 6, phase: "locked", editable: true });
  });
});

describe("updateTrack", () => {
  it("note grava track_notes com uma permutação válida", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    const body = "Uma saudade que não cabe no peito, mas cabe na canção";

    const view = await updateTrack(tokenKey(token), track!.id, { note: body }, BEFORE);
    expect(view.tracks[0]!.note).toBe(body);

    const row = (await notesRepo.getMany(db, [track!.id])).get(track!.id)!;
    const n = tokenize(body).length;
    expect(row.body).toBe(body);
    expect(row.tokens).toEqual(tokenize(body));
    expect([...row.initialOrder].sort((a, b) => a - b)).toEqual(
      Array.from({ length: n }, (_, i) => i),
    );
    expect([...row.settleOrder].sort((a, b) => a - b)).toEqual(
      Array.from({ length: n }, (_, i) => i),
    );
    expect(new Set(row.tokenIds).size).toBe(n);
  });

  it('note: "" apaga a linha; texto em branco também; apagar o que não existe não falha', async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    await updateTrack(tokenKey(token), track!.id, { note: "um bilhete qualquer aqui" }, BEFORE);
    expect((await notesRepo.getMany(db, [track!.id])).size).toBe(1);

    const view = await updateTrack(tokenKey(token), track!.id, { note: "" }, BEFORE);
    expect(view.tracks[0]!.note).toBe("");
    expect((await notesRepo.getMany(db, [track!.id])).size).toBe(0);

    await updateTrack(tokenKey(token), track!.id, { note: "outro bilhete mais" }, BEFORE);
    await updateTrack(tokenKey(token), track!.id, { note: "  \n " }, BEFORE);
    expect((await notesRepo.getMany(db, [track!.id])).size).toBe(0);
    await updateTrack(tokenKey(token), track!.id, { note: "" }, BEFORE);
  });

  it("o mesmo texto não embaralha de novo; um texto novo, sim", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    await updateTrack(
      tokenKey(token),
      track!.id,
      { note: "um dois três quatro cinco seis sete" },
      BEFORE,
    );
    const first = (await notesRepo.getMany(db, [track!.id])).get(track!.id)!;

    await updateTrack(
      tokenKey(token),
      track!.id,
      { note: "um dois três quatro cinco seis sete" },
      BEFORE,
    );
    const same = (await notesRepo.getMany(db, [track!.id])).get(track!.id)!;
    expect(same.tokenIds).toEqual(first.tokenIds);
    expect(same.initialOrder).toEqual(first.initialOrder);

    await updateTrack(
      tokenKey(token),
      track!.id,
      { note: "um dois três quatro cinco seis sete oito" },
      BEFORE,
    );
    const changed = (await notesRepo.getMany(db, [track!.id])).get(track!.id)!;
    expect(changed.tokens).toHaveLength(8);
    expect(changed.tokenIds).not.toEqual(first.tokenIds);
  });

  it("título e artista: o criador sobrescreve o que veio do oEmbed", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    const view = await updateTrack(
      tokenKey(token),
      track!.id,
      { title: "Meu título", artist: "" },
      BEFORE,
    );
    expect(view.tracks[0]).toMatchObject({ title: "Meu título", artist: "" });
  });

  it("trocar o link rebusca título, artista e capa; o pedido manda no que traz", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;

    const swapped = await updateTrack(
      tokenKey(token),
      track!.id,
      { youtubeUrl: yt(7, "&t=30") },
      BEFORE,
    );
    expect(swapped.tracks[0]).toMatchObject({
      title: `Faixa ${ytId(7)}`,
      artist: `Artista ${ytId(7)}`,
      youtube: { id: ytId(7), start: 30 },
      linkStatus: "ok",
    });

    const mixed = await updateTrack(
      tokenKey(token),
      track!.id,
      { youtubeUrl: yt(8), title: "Só o título" },
      BEFORE,
    );
    expect(mixed.tracks[0]).toMatchObject({ title: "Só o título", artist: `Artista ${ytId(8)}` });
  });

  it("título e artista no mesmo pedido: o link novo não é consultado (fica como 'unknown')", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    const view = await updateTrack(
      tokenKey(token),
      track!.id,
      { youtubeUrl: yt(9), title: "T", artist: "A" },
      BEFORE,
    );
    expect(view.tracks[0]).toMatchObject({
      title: "T",
      artist: "A",
      youtube: { id: ytId(9) },
      linkStatus: "unknown",
    });
  });

  it("acrescentar o Spotify a uma faixa do YouTube", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    const view = await updateTrack(tokenKey(token), track!.id, { spotifyUrl: sp(1) }, BEFORE);
    expect(view.tracks[0]).toMatchObject({ youtube: { id: ytId(1) }, spotify: { id: spId(1) } });
  });

  it("tirar um link só se sobrar o outro; tirar o único: 400, e nada muda", async () => {
    const token = await draft();
    await addTrack(tokenKey(token), { url: yt(1), altUrl: sp(1) }, BEFORE);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;

    expect((await getEditor(tokenKey(token), BEFORE)).tracks[0]!.linkStatus).toBe("ok");
    const view = await updateTrack(tokenKey(token), track!.id, { youtubeUrl: null }, BEFORE);
    expect(view.tracks[0]).toMatchObject({ youtube: null, spotify: { id: spId(1) } });
    // Sem o link que saiu, o "ok" (ou o "Link indisponível") dele não vale mais: a checagem olha de novo.
    expect(view.tracks[0]!.linkStatus).toBe("unknown");

    await fails(
      updateTrack(tokenKey(token), track!.id, { spotifyUrl: null }, BEFORE),
      400,
      "VALIDATION",
    );
    await fails(
      updateTrack(tokenKey(token), track!.id, { spotifyUrl: "  " }, BEFORE),
      400,
      "VALIDATION",
    );
    await fails(
      updateTrack(tokenKey(token), track!.id, { spotifyUrl: null, title: "não grava" }, BEFORE),
      400,
      "VALIDATION",
    );
    const [after] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    expect(after).toMatchObject({ spotify: { id: spId(1) }, title: `Faixa ${ytId(1)}` });

    // Trocar um pelo outro no mesmo pedido é permitido.
    const both = await updateTrack(
      tokenKey(token),
      track!.id,
      { spotifyUrl: null, youtubeUrl: yt(2) },
      BEFORE,
    );
    expect(both.tracks[0]).toMatchObject({ youtube: { id: ytId(2) }, spotify: null });
  });

  it("link de uma plataforma no campo da outra, ou que não é de faixa: 422", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    await fails(
      updateTrack(tokenKey(token), track!.id, { youtubeUrl: sp(1) }, BEFORE),
      422,
      "LINK_UNSUPPORTED",
    );
    await fails(
      updateTrack(tokenKey(token), track!.id, { spotifyUrl: yt(1) }, BEFORE),
      422,
      "LINK_UNSUPPORTED",
    );
    await fails(
      updateTrack(tokenKey(token), track!.id, { youtubeUrl: "https://example.com" }, BEFORE),
      422,
      "LINK_UNSUPPORTED",
    );
  });

  it("letra, tradução e cifra: gravam, substituem e apagam", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    const view = await updateTrack(
      tokenKey(token),
      track!.id,
      {
        lyrics: { lang: "pt-BR", body: "primeira" },
        translation: { lang: "es", body: "traducción" },
        chords: { body: "C G" },
      },
      BEFORE,
    );
    expect(view.tracks[0]).toMatchObject({
      lyrics: { lang: "pt-BR", body: "primeira" },
      translation: { lang: "es", body: "traducción" },
      chords: { body: "C G" },
    });

    const replaced = await updateTrack(
      tokenKey(token),
      track!.id,
      { lyrics: { lang: "en", body: "second" } },
      BEFORE,
    );
    expect(replaced.tracks[0]!.lyrics).toEqual({ lang: "en", body: "second" });

    const cleared = await updateTrack(
      tokenKey(token),
      track!.id,
      { lyrics: null, translation: { lang: "es", body: "   " } },
      BEFORE,
    );
    expect(cleared.tracks[0]).toMatchObject({
      lyrics: null,
      translation: null,
      chords: { body: "C G" },
    });
    expect(await textsRepo.getMany(db, [track!.id])).toHaveLength(1);
  });

  it("faixa liberada: recusa link, título, artista e bilhete (409), mas aceita letra, tradução e cifra", async () => {
    const token = await published();
    const [released] = (await getEditor(tokenKey(token), DAY_TWO)).tracks;
    expect(released).toMatchObject({ phase: "released", editable: false });
    // A fronteira: a última faixa liberada (a 2ª) trava; a primeira em revelação (a 3ª) não.
    const [, lastReleased, revealing] = (await getEditor(tokenKey(token), DAY_TWO)).tracks;
    await fails(
      updateTrack(tokenKey(token), lastReleased!.id, { title: "x" }, DAY_TWO),
      409,
      "LOCKED",
    );
    await expect(
      updateTrack(tokenKey(token), revealing!.id, { title: "x" }, DAY_TWO),
    ).resolves.toBeDefined();

    for (const patch of [
      { youtubeUrl: yt(40) },
      { spotifyUrl: sp(40) },
      { youtubeUrl: null },
      { title: "outro" },
      { artist: "outra" },
      { note: "bilhete novo" },
      { note: "" },
      { title: "outro", lyrics: { lang: "pt", body: "vale a letra, mas o título trava o pedido" } },
    ]) {
      await fails(updateTrack(tokenKey(token), released!.id, patch, DAY_TWO), 409, "LOCKED");
    }
    // O pedido recusado não gravou nada, nem a parte permitida.
    const [untouched] = (await getEditor(tokenKey(token), DAY_TWO)).tracks;
    expect(untouched).toMatchObject({
      title: released!.title,
      youtube: released!.youtube,
      lyrics: null,
    });

    const view = await updateTrack(
      tokenKey(token),
      released!.id,
      {
        lyrics: { lang: "pt-BR", body: "letra nova" },
        translation: { lang: "en", body: "new lyrics" },
        chords: { body: "Am F" },
      },
      DAY_TWO,
    );
    expect(view.tracks[0]).toMatchObject({
      lyrics: { lang: "pt-BR", body: "letra nova" },
      translation: { lang: "en", body: "new lyrics" },
      chords: { body: "Am F" },
    });
  });

  it("faixa em revelação ainda é editável (o bilhete é reembaralhado)", async () => {
    const token = await published();
    const revealing = (await getEditor(tokenKey(token), DAY_TWO)).tracks[2]!;
    expect(revealing.phase).toBe("revealing");
    const view = await updateTrack(
      tokenKey(token),
      revealing.id,
      { title: "mudei", note: "um dois três quatro" },
      DAY_TWO,
    );
    expect(view.tracks[2]).toMatchObject({ title: "mudei", note: "um dois três quatro" });
  });

  it("o pedido de uma faixa liberada nem sai para a rede (o 409 vem antes)", async () => {
    const token = await published();
    const [released] = (await getEditor(tokenKey(token), DAY_TWO)).tracks;
    await fails(
      updateTrack(tokenKey(token), released!.id, { youtubeUrl: yt(40) }, DAY_TWO),
      409,
      "LOCKED",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("faixa de outra playlist, id que não é UUID e id que não existe: 404", async () => {
    const mine = await draft(1);
    const theirs = await draft(1);
    const [theirTrack] = (await getEditor(tokenKey(theirs), BEFORE)).tracks;
    for (const id of [theirTrack!.id, "nao-e-uuid", "00000000-0000-4000-8000-000000000000", ""]) {
      await fails(updateTrack(tokenKey(mine), id, { title: "x" }, BEFORE), 404, "NOT_FOUND");
      await fails(updateTrack(tokenKey(mine), id, { youtubeUrl: yt(1) }, BEFORE), 404, "NOT_FOUND");
      await fails(deleteTrack(tokenKey(mine), id, BEFORE), 404, "NOT_FOUND");
    }
    expect((await getEditor(tokenKey(theirs), BEFORE)).tracks[0]!.title).toBe(theirTrack!.title);
  });

  it("pedido vazio não muda nada e devolve a view", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    const view = await updateTrack(tokenKey(token), track!.id, {}, BEFORE);
    expect(view.tracks[0]).toEqual(track);
  });
});

describe("reorderTracks", () => {
  it("rascunho: troca a ordem de todas", async () => {
    const token = await draft(4);
    const [a, b, c, d] = await idsOf(token);
    const view = await reorderTracks(tokenKey(token), [d!, b!, a!, c!], BEFORE);
    expect(view.tracks.map((track) => [track.position, track.id])).toEqual([
      [1, d],
      [2, b],
      [3, a],
      [4, c],
    ]);
  });

  it("publicada: as liberadas e a que se revela ficam no topo e só as outras são embaralhadas", async () => {
    const token = await published();
    const [one, two, three, four, five] = await idsOf(token, DAY_TWO);
    const view = await reorderTracks(tokenKey(token), [five!, four!], DAY_TWO);
    expect(view.tracks.map((track) => track.id)).toEqual([one, two, three, five, four]);
    expect(view.tracks.map((track) => track.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it("a faixa em revelação não muda de lugar: 409 moveRevealing, mesmo com a lista que o cliente antigo mandava (T100)", async () => {
    const token = await published();
    const [, , three, four, five] = await idsOf(token, DAY_TWO);
    const before = await idsOf(token, DAY_TWO);
    // mover a 3 para depois (a brecha b), com ou sem as outras
    await failsWith(
      reorderTracks(tokenKey(token), [five!, three!, four!], DAY_TWO),
      409,
      "LOCKED",
      "error.moveRevealing",
    );
    await failsWith(
      reorderTracks(tokenKey(token), [three!, four!, five!], DAY_TWO),
      409,
      "LOCKED",
      "error.moveRevealing",
    );
    expect(await idsOf(token, DAY_TWO)).toEqual(before);
  });

  it("IDs faltando, sobrando, repetidos ou de uma faixa liberada: 400, e a ordem não muda", async () => {
    const token = await published();
    const [one, , , four, five] = await idsOf(token, DAY_TWO);
    const before = await idsOf(token, DAY_TWO);
    const alien = (await getEditor(tokenKey(await draft(1)), BEFORE)).tracks[0]!.id;

    for (const ids of [
      [four!], // falta a quinta
      [four!, five!, five!], // repetida
      [four!, four!], // repetida e falta uma
      [one!, four!, five!], // a liberada não entra
      [one!, four!], // a liberada no lugar de uma editável
      [four!, alien], // de outra playlist
      [four!, "lixo"],
      [],
    ]) {
      await fails(reorderTracks(tokenKey(token), ids, DAY_TWO), 400, "VALIDATION");
    }
    expect(await idsOf(token, DAY_TWO)).toEqual(before);
  });

  it("com tudo liberado, só a lista vazia é válida", async () => {
    const token = await published(2);
    const all = at(T0 + 10 * DAY);
    const before = await idsOf(token, all);
    expect((await reorderTracks(tokenKey(token), [], all)).tracks.map((track) => track.id)).toEqual(
      before,
    );
    await fails(reorderTracks(tokenKey(token), before, all), 400, "VALIDATION");
  });

  it("60 faixas de uma vez", async () => {
    const token = await draft(60);
    const ids = await idsOf(token);
    const reversed = ids.slice().reverse();
    const view = await reorderTracks(tokenKey(token), reversed, BEFORE);
    expect(view.tracks.map((track) => track.id)).toEqual(reversed);
  });
});

describe("deleteTrack", () => {
  it("remove e renumera sem buracos", async () => {
    const token = await draft(5);
    const [a, b, c, d, e] = await idsOf(token);
    await deleteTrack(tokenKey(token), c!, BEFORE);
    const view = await deleteTrack(tokenKey(token), a!, BEFORE);
    expect(view.tracks.map((track) => [track.position, track.id])).toEqual([
      [1, b],
      [2, d],
      [3, e],
    ]);
    const next = await addTrack(tokenKey(token), { url: yt(9) }, BEFORE);
    expect(next.tracks.map((track) => track.position)).toEqual([1, 2, 3, 4]);
  });

  it("leva o bilhete e os textos junto", async () => {
    const token = await draft(1);
    const [track] = (await getEditor(tokenKey(token), BEFORE)).tracks;
    await updateTrack(
      tokenKey(token),
      track!.id,
      { note: "um bilhete", lyrics: { lang: "pt", body: "la" } },
      BEFORE,
    );
    await deleteTrack(tokenKey(token), track!.id, BEFORE);
    expect((await notesRepo.getMany(db, [track!.id])).size).toBe(0);
    expect(await textsRepo.getMany(db, [track!.id])).toHaveLength(0);
  });

  it("faixa liberada ou em revelação: 409 LOCKED, e a lista fica igual", async () => {
    const token = await published();
    const before = await idsOf(token, DAY_TWO);
    await failsWith(
      deleteTrack(tokenKey(token), before[0]!, DAY_TWO),
      409,
      "LOCKED",
      "error.removeReleased",
    );
    await failsWith(
      deleteTrack(tokenKey(token), before[1]!, DAY_TWO),
      409,
      "LOCKED",
      "error.removeReleased",
    );
    // A que está em revelação também não sai: apagar e pôr de novo daria um segundo sorteio (T100).
    await failsWith(
      deleteTrack(tokenKey(token), before[2]!, DAY_TWO),
      409,
      "LOCKED",
      "error.removeRevealing",
    );
    expect(await idsOf(token, DAY_TWO)).toEqual(before);
    // A fechada pode sair, e a de baixo sobe.
    const view = await deleteTrack(tokenKey(token), before[3]!, DAY_TWO);
    expect(view.tracks.map((track) => track.id)).toEqual([
      before[0],
      before[1],
      before[2],
      before[4],
    ]);
  });

  it("apagar e readicionar a faixa em revelação (o atacante da D-021) é recusado pela API", async () => {
    const token = await published();
    const [, , three] = (await getEditor(tokenKey(token), DAY_TWO)).tracks;
    await updateTrack(
      tokenKey(token),
      three!.id,
      { note: "um dois três quatro cinco seis" },
      BEFORE,
    );
    const seen = (await getEditor(tokenKey(token), DAY_TWO)).tracks[2]!;
    expect(seen.phase).toBe("revealing");
    await failsWith(
      deleteTrack(tokenKey(token), seen.id, DAY_TWO),
      409,
      "LOCKED",
      "error.removeRevealing",
    );
    expect((await getEditor(tokenKey(token), DAY_TWO)).tracks[2]!.id).toBe(seen.id);
    expect((await getEditor(tokenKey(token), DAY_TWO)).tracks[2]!.note).toBe(seen.note);
  });
});

describe("publish", () => {
  it("gera o slug definitivo a partir do título e marca a data", async () => {
    const token = await draft(2);
    await updatePlaylist(
      tokenKey(token),
      { title: "Doze canções para atravessar dezembro" },
      BEFORE,
    );
    const draftSlug = (await playlistOf(token))!.slug;

    const view = await publish(tokenKey(token), BEFORE);
    expect(view.playlist.status).toBe("published");
    expect(view.playlist.slug).toMatch(/^doze-cancoes-para-atravessar-dezembro-[a-z2-9]{8}$/);
    expect(view.playlist.slug).not.toBe(draftSlug);
    expect(view.playlist.publicUrl).toBe(`https://sereno.example.com/p/${view.playlist.slug}`);
    expect((await playlistOf(token))!.publishedAt).toEqual(BEFORE);
  });

  it("só para convidados (D-027): o endereço nasce sem o título, e a audiência `link` continua com ele", async () => {
    const hidden = await draft(1);
    await updatePlaylist(
      tokenKey(hidden),
      { title: "Para a Ana, 30 anos", audience: "invite" },
      BEFORE,
    );
    const { playlist } = await publish(tokenKey(hidden), BEFORE);
    expect(playlist.slug).toMatch(/^playlist-[a-z2-9]{8}$/);
    expect(playlist.slug).not.toContain("ana");
    expect(playlist.publicUrl).toBe(`https://sereno.example.com/p/${playlist.slug}`);
    expect(playlist.title).toBe("Para a Ana, 30 anos"); // o título é o mesmo; só o endereço o esconde

    const open = await draft(1);
    await updatePlaylist(tokenKey(open), { title: "Para a Ana, 30 anos" }, BEFORE);
    expect((await publish(tokenKey(open), BEFORE)).playlist.slug).toMatch(
      /^para-a-ana-30-anos-[a-z2-9]{8}$/,
    );
  });

  it("D-027, o limite: mudar a audiência depois de publicar não troca o endereço, e pausar e publicar de novo também não", async () => {
    const token = await draft(1);
    await updatePlaylist(tokenKey(token), { title: "Para a Ana, 30 anos" }, BEFORE);
    const { playlist } = await publish(tokenKey(token), BEFORE);
    await updatePlaylist(tokenKey(token), { audience: "invite" }, BEFORE);
    expect((await playlistOf(token))!.slug).toBe(playlist.slug);
    await unpublish(tokenKey(token), BEFORE);
    expect((await publish(tokenKey(token), BEFORE)).playlist.slug).toBe(playlist.slug);
  });

  it("é idempotente: publicar de novo não troca o slug nem a data", async () => {
    const token = await draft(1);
    await updatePlaylist(tokenKey(token), { title: "Minha lista" }, BEFORE);
    const first = await publish(tokenKey(token), BEFORE);
    const second = await publish(tokenKey(token), at(T0));
    expect(second.playlist.slug).toBe(first.playlist.slug);
    expect((await playlistOf(token))!.publishedAt).toEqual(BEFORE);
  });

  it("sem título (ou só com espaços): 400, e continua rascunho", async () => {
    const token = await draft(1);
    await fails(publish(tokenKey(token), BEFORE), 400, "VALIDATION");
    await updatePlaylist(tokenKey(token), { title: "   " }, BEFORE);
    await fails(publish(tokenKey(token), BEFORE), 400, "VALIDATION");
    expect((await getEditor(tokenKey(token), BEFORE)).playlist.status).toBe("draft");
  });

  it("sem faixas: 400", async () => {
    const token = await draft(0);
    await updatePlaylist(tokenKey(token), { title: "Vazia" }, BEFORE);
    await fails(publish(tokenKey(token), BEFORE), 400, "VALIDATION");
  });

  it("a página do ouvinte passa a existir, e só com a contagem de faixas", async () => {
    const token = await draft(3);
    await updatePlaylist(tokenKey(token), { title: "Para você", creatorName: "Ana" }, BEFORE);
    const { slug } = (await getEditor(tokenKey(token), BEFORE)).playlist;
    expect(await getListenerPage(slug, BEFORE)).toEqual({ kind: "not-found" });

    const { playlist } = await publish(tokenKey(token), BEFORE);
    const page = await getListenerPage(playlist.slug, BEFORE);
    if (page.kind !== "ready") throw new Error("esperava ready");
    expect(page.playlist).toMatchObject({ title: "Para você", creatorName: "Ana", trackCount: 3 });
    expect(page.tracks.map((track) => track.phase)).toEqual(["locked", "locked", "locked"]);
    expect(JSON.stringify(page)).not.toContain(ytId(1));
  });
});

describe("updatePlaylist", () => {
  it("rascunho: muda tudo", async () => {
    const token = await draft(1);
    const view = await updatePlaylist(
      tokenKey(token),
      {
        title: "Título",
        description: "Descrição",
        creatorName: "Ana",
        timezone: "America/Recife",
        releaseTime: "21:30",
        startDate: "2027-01-15",
        calendarMode: "per_listener",
        dayLengthSeconds: 86_400,
      },
      BEFORE,
    );
    expect(view.playlist).toMatchObject({
      title: "Título",
      description: "Descrição",
      creatorName: "Ana",
      timezone: "America/Recife",
      releaseTime: "21:30",
      startDate: "2027-01-15",
      calendarMode: "per_listener",
      dayLengthSeconds: 86_400,
    });
  });

  it("descrição e nome em branco viram null; o resto do rascunho segue igual", async () => {
    const token = await draft(1);
    await updatePlaylist(tokenKey(token), { description: "algo", creatorName: "Ana" }, BEFORE);
    const view = await updatePlaylist(
      tokenKey(token),
      { description: "  ", creatorName: null },
      BEFORE,
    );
    await updatePlaylist(tokenKey(token), { creatorName: "Bia" }, BEFORE);
    expect(
      (await updatePlaylist(tokenKey(token), { creatorName: "   " }, BEFORE)).playlist.creatorName,
    ).toBeNull();
    expect(view.playlist).toMatchObject({
      description: null,
      creatorName: null,
      releaseTime: "00:00",
    });
  });

  it("pedido vazio devolve a view sem mexer em nada", async () => {
    const token = await draft(1);
    const before = await playlistOf(token);
    await updatePlaylist(tokenKey(token), {}, BEFORE);
    expect((await playlistOf(token))!.updatedAt).toEqual(before!.updatedAt);
  });

  it("calendário fixo: depois da primeira liberação os campos do calendário travam (409), os outros não", async () => {
    const token = await published();
    await expect(
      updatePlaylist(tokenKey(token), { releaseTime: "09:00" }, BEFORE),
    ).resolves.toBeDefined();
    await updatePlaylist(tokenKey(token), { releaseTime: "00:00" }, BEFORE);

    for (const patch of [
      { timezone: "UTC" },
      { releaseTime: "09:00" },
      { startDate: "2027-01-01" },
      { calendarMode: "per_listener" as const },
      { dayLengthSeconds: 86_400 },
      { title: "Novo título", releaseTime: "10:00" },
    ]) {
      await fails(updatePlaylist(tokenKey(token), patch, at(T0)), 409, "LOCKED");
    }
    const view = await updatePlaylist(
      tokenKey(token),
      { title: "Novo título", description: "d", creatorName: "Bia" },
      at(T0 + DAY),
    );
    expect(view.playlist).toMatchObject({
      title: "Novo título",
      description: "d",
      creatorName: "Bia",
      releaseTime: "00:00",
    });
  });

  it("calendário fixo: trava quando a revelação da faixa 1 começa, 24 h antes da liberação (T100)", async () => {
    const token = await published();
    const windowOpens = T0 - DAY; // a janela da faixa 1 abre 24 h antes das 00:00 de 12-01
    // Uma hora antes da janela: tudo passa.
    await updatePlaylist(
      tokenKey(token),
      { releaseTime: "00:00", startDate: "2026-12-01" },
      at(windowOpens - 3_600_000),
    );
    // Na janela, ainda sem faixa liberada: 409 com a mensagem do calendário em revelação.
    for (const patch of [
      { startDate: "2026-12-10" },
      { releaseTime: "09:00" },
      { timezone: "America/Sao_Paulo" },
      { dayLengthSeconds: 86_400 },
      { calendarMode: "per_listener" as const },
    ]) {
      await failsWith(
        updatePlaylist(tokenKey(token), patch, at(windowOpens)),
        409,
        "LOCKED",
        "error.calendarRevealing",
      );
    }
    expect((await getEditor(tokenKey(token), at(windowOpens))).playlist.calendarEditable).toBe(
      false,
    );
    // Depois da liberação, a mensagem é a de antes.
    await failsWith(
      updatePlaylist(tokenKey(token), { startDate: "2026-12-10" }, at(T0 + 1)),
      409,
      "LOCKED",
      "error.calendarReleased",
    );
  });

  it("publicada: o título não pode ficar vazio", async () => {
    const token = await published();
    await fails(updatePlaylist(tokenKey(token), { title: " " }, BEFORE), 400, "VALIDATION");
    await fails(updatePlaylist(tokenKey(token), { title: "" }, BEFORE), 400, "VALIDATION");
    expect((await getEditor(tokenKey(token), BEFORE)).playlist.title).toBe("Doze canções");
  });

  it("modo presente: com um ouvinte na janela da faixa 2, apagar ou mover a 2 é 409 (T100)", async () => {
    const token = await draft(3);
    await updatePlaylist(
      tokenKey(token),
      { title: "Presente", calendarMode: "per_listener" },
      BEFORE,
    );
    const { playlist } = await publish(tokenKey(token), BEFORE);
    await startListener(playlist.slug, at(T0));
    const now = at(T0 + 1); // a faixa 1 liberada e a 2 em revelação para esse ouvinte
    const [one, two, three] = await idsOf(token, now);
    await failsWith(
      deleteTrack(tokenKey(token), two!, now),
      409,
      "LOCKED",
      "error.removeRevealing",
    );
    await failsWith(
      reorderTracks(tokenKey(token), [two!, three!], now),
      409,
      "LOCKED",
      "error.moveRevealing",
    );
    // a faixa 3 ainda não apareceu para ninguém
    expect((await deleteTrack(tokenKey(token), three!, now)).tracks.map((t) => t.id)).toEqual([
      one,
      two,
    ]);
  });

  it("modo presente: o primeiro ouvinte trava o calendário", async () => {
    const token = await draft(2);
    await updatePlaylist(
      tokenKey(token),
      { title: "Presente", calendarMode: "per_listener" },
      BEFORE,
    );
    const { playlist } = await publish(tokenKey(token), BEFORE);
    await updatePlaylist(tokenKey(token), { releaseTime: "07:00" }, at(T0));

    const started = await startListener(playlist.slug, at(T0));
    expect(started.kind).toBe("started");
    await fails(updatePlaylist(tokenKey(token), { releaseTime: "09:00" }, at(T0)), 409, "LOCKED");
    await updatePlaylist(tokenKey(token), { title: "Presente 2" }, at(T0));
  });
});

describe("epílogo (T76)", () => {
  // 3 faixas: o epílogo chega no instante da posição 4, T0 + 3 dias.
  const EPILOGUE_AT = T0 + 3 * DAY;

  it("grava, apaga com texto em branco e aparece para quem ouve só na hora", async () => {
    const token = await published(3);
    const view = await updatePlaylist(tokenKey(token), { epilogue: "Obrigado por ouvir" }, BEFORE);
    expect(view.playlist.epilogue).toBe("Obrigado por ouvir");
    expect(view.playlist.epilogueReleaseAt).toBe(at(EPILOGUE_AT).toISOString());

    const { slug } = view.playlist;
    const before = await getListenerPage(slug, at(EPILOGUE_AT - 1));
    const after = await getListenerPage(slug, at(EPILOGUE_AT));
    expect(before.kind === "ready" && before.epilogue).toEqual({
      releaseAt: at(EPILOGUE_AT).toISOString(),
    });
    expect(after.kind === "ready" && after.epilogue).toEqual({
      releaseAt: at(EPILOGUE_AT).toISOString(),
      body: "Obrigado por ouvir",
    });

    const cleared = await updatePlaylist(tokenKey(token), { epilogue: "   " }, BEFORE);
    expect(cleared.playlist.epilogue).toBe("");
    expect((await playlistOf(token))!.epilogue).toBeNull();
  });

  it("acima de 600 caracteres o banco também recusa", async () => {
    const token = await draft(1);
    const playlist = (await playlistOf(token))!;
    await expect(
      db
        .update(playlists)
        .set({ epilogue: "x".repeat(601) })
        .where(eq(playlists.id, playlist.id)),
    ).rejects.toThrow();
  });

  it("trava como uma faixa liberada: até 1 ms antes muda, na hora não", async () => {
    const token = await published(3);
    await updatePlaylist(tokenKey(token), { epilogue: "Primeiro" }, BEFORE);
    await updatePlaylist(tokenKey(token), { epilogue: "Segundo" }, at(EPILOGUE_AT - 1));
    await fails(
      updatePlaylist(tokenKey(token), { epilogue: "Terceiro" }, at(EPILOGUE_AT)),
      409,
      "LOCKED",
    );
    await fails(
      updatePlaylist(tokenKey(token), { epilogue: null }, at(EPILOGUE_AT)),
      409,
      "LOCKED",
    );
    const view = await getEditor(tokenKey(token), at(EPILOGUE_AT));
    expect(view.playlist.epilogue).toBe("Segundo");
    expect(view.playlist.epilogueEditable).toBe(false);
    // O resto da playlist segue editável.
    await updatePlaylist(tokenKey(token), { title: "Outro título" }, at(EPILOGUE_AT));
  });

  it("depois que o epílogo chegou, a playlist não ganha faixa (R-21); antes, ganha", async () => {
    const token = await published(3);
    await updatePlaylist(tokenKey(token), { epilogue: "Fim" }, BEFORE);
    await addTrack(tokenKey(token), { url: yt(4) }, at(T0 + 3 * DAY - 1));
    // Com 4 faixas, o epílogo passou para T0 + 4 dias.
    await fails(addTrack(tokenKey(token), { url: yt(5) }, at(T0 + 4 * DAY)), 409, "LOCKED");
    expect(await idsOf(token)).toHaveLength(4);
  });

  it("sem epílogo, acrescentar faixa no fim continua valendo sempre", async () => {
    const token = await published(3);
    await addTrack(tokenKey(token), { url: yt(4) }, at(T0 + 30 * DAY));
    expect(await idsOf(token)).toHaveLength(4);
  });

  it("modo presente: trava quando chega para o ouvinte mais adiantado", async () => {
    const token = await draft(2);
    await updatePlaylist(
      tokenKey(token),
      { title: "Presente", calendarMode: "per_listener", epilogue: "Fim" },
      BEFORE,
    );
    const { playlist } = await publish(tokenKey(token), BEFORE);
    const started = await startListener(playlist.slug, at(T0));
    expect(started.kind).toBe("started");
    await updatePlaylist(tokenKey(token), { epilogue: "Fim 2" }, at(T0 + 2 * DAY - 1));
    await fails(
      updatePlaylist(tokenKey(token), { epilogue: "Fim 3" }, at(T0 + 2 * DAY)),
      409,
      "LOCKED",
    );
  });
});

describe("deletePlaylist", () => {
  it("apaga a playlist e tudo o que depende dela", async () => {
    const token = await published(3);
    const playlist = (await playlistOf(token))!;
    const [first] = await idsOf(token);
    await updateTrack(
      tokenKey(token),
      first!,
      { note: "bilhete", lyrics: { lang: "pt", body: "la" } },
      BEFORE,
    );

    await deletePlaylist(tokenKey(token));
    await fails(getEditor(tokenKey(token), BEFORE), 404, "NOT_FOUND");
    expect(await playlistsRepo.findById(db, playlist.id)).toBeUndefined();
    expect(await tracksRepo.countByPlaylist(db, playlist.id)).toBe(0);
    expect((await notesRepo.getMany(db, [first!])).size).toBe(0);
    expect(await getListenerPage(playlist.slug, BEFORE)).toEqual({ kind: "not-found" });
  });

  it("token errado: 404, e a playlist de verdade continua lá", async () => {
    const token = await draft(1);
    await fails(deletePlaylist(tokenKey("q".repeat(24))), 404, "NOT_FOUND");
    expect(await getEditor(tokenKey(token), BEFORE)).toBeDefined();
  });
});

describe("playlist removida pela moderação", () => {
  async function removed() {
    const token = await published(2);
    const playlist = (await playlistOf(token))!;
    await playlistsRepo.update(db, playlist.id, { status: "removed", removedAt: at(T0) });
    return token;
  }

  it("o criador ainda vê, mas nada é editável", async () => {
    const view = await getEditor(tokenKey(await removed()), at(T0));
    expect(view.playlist).toMatchObject({
      status: "removed",
      publicUrl: null,
      calendarEditable: false,
    });
    expect(view.tracks.every((track) => !track.editable)).toBe(true);
  });

  it("qualquer mudança: 410 GONE", async () => {
    const token = await removed();
    const [first] = await idsOf(token);
    await fails(updatePlaylist(tokenKey(token), { title: "x" }, at(T0)), 410, "GONE");
    await fails(addTrack(tokenKey(token), { url: yt(1) }, at(T0)), 410, "GONE");
    await fails(updateTrack(tokenKey(token), first!, { title: "x" }, at(T0)), 410, "GONE");
    await fails(updateTrack(tokenKey(token), first!, { youtubeUrl: yt(3) }, at(T0)), 410, "GONE");
    await fails(deleteTrack(tokenKey(token), first!, at(T0)), 410, "GONE");
    await fails(reorderTracks(tokenKey(token), [], at(T0)), 410, "GONE");
    await fails(publish(tokenKey(token), at(T0)), 410, "GONE");
    await fails(deletePlaylist(tokenKey(token)), 410, "GONE");
    expect(await idsOf(token)).toHaveLength(2);
  });
});

describe("concorrência", () => {
  it("dois pedidos para a última vaga: um entra e o outro leva LIMIT, sem posição repetida", async () => {
    const token = await draft(59);
    const results = await Promise.allSettled([
      addTrack(tokenKey(token), { url: yt(100) }, BEFORE),
      addTrack(tokenKey(token), { url: yt(101) }, BEFORE),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((result) => result.status === "rejected");
    expect(failure).toMatchObject({ reason: { status: 409, code: "LIMIT" } });

    const view = await getEditor(tokenKey(token), BEFORE);
    expect(view.tracks.map((track) => track.position)).toEqual(
      Array.from({ length: 60 }, (_, i) => i + 1),
    );
  });

  it("vários pedidos juntos numa playlist vazia ganham posições distintas e contíguas", async () => {
    const token = await draft(0);
    const results = await Promise.allSettled(
      [1, 2, 3, 4, 5, 6].map((n) => addTrack(tokenKey(token), { url: yt(n) }, BEFORE)),
    );
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    expect(
      (await getEditor(tokenKey(token), BEFORE)).tracks.map((track) => track.position),
    ).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(await titlesOf(token)).size).toBe(6);
  });

  it("remover e reordenar ao mesmo tempo não deixa buraco nem repetição", async () => {
    const token = await draft(6);
    const ids = await idsOf(token);
    await Promise.allSettled([
      deleteTrack(tokenKey(token), ids[0]!, BEFORE),
      reorderTracks(tokenKey(token), ids.slice().reverse(), BEFORE),
    ]);
    const positions = (await getEditor(tokenKey(token), BEFORE)).tracks.map(
      (track) => track.position,
    );
    expect(positions).toEqual(positions.map((_, i) => i + 1));
  });

  it("enquanto o criador muda a playlist, o ouvinte do modo presente espera a transação acabar", async () => {
    const token = await draft(2);
    await updatePlaylist(
      tokenKey(token),
      { title: "Presente", calendarMode: "per_listener" },
      BEFORE,
    );
    const { playlist } = await publish(tokenKey(token), BEFORE);
    const row = (await playlistOf(token))!;

    let committed = false;
    const holding = db.transaction(async (tx) => {
      await playlistsRepo.lockByEditTokenHash(tx, row.editTokenHash);
      await new Promise((resolve) => setTimeout(resolve, 400));
      committed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 100));

    let started = false;
    const listening = startListener(playlist.slug, at(T0)).then(() => {
      started = true;
      return committed;
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(started, "o ouvinte não deveria ter começado com a trava do criador").toBe(false);

    await holding;
    expect(await listening, "só depois do commit do criador").toBe(true);
  });
});
