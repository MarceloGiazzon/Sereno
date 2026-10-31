import { describe, expect, it } from "vitest";
import { seededRandom } from "../../core/random";
import { prepareNote } from "../../core/reveal";
import { db } from "../db/client";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as tracksRepo from "../repos/tracks";
import { hashToken, newToken } from "../security/tokens";
import { DAY, T0, at, isReleased, noteBody, secrets, seedPlaylist as seed } from "../test/fixtures";
import { getListenerPage, getNoteState, startListener } from "./listener";

const present = { calendarMode: "per_listener" } as const;

describe("getListenerPage", () => {
  it("slug que não existe: not-found", async () => {
    expect(await getListenerPage("nao-existe", at(T0))).toEqual({ kind: "not-found" });
  });

  it("rascunho: not-found, mesmo com o slug certo e com faixas", async () => {
    const draft = await seed({ status: "draft" });
    expect(await getListenerPage(draft.slug, at(T0 + 10 * DAY))).toEqual({ kind: "not-found" });
  });

  it("removida pela moderação: gone", async () => {
    const removed = await seed({ status: "removed", removedAt: at(T0) });
    expect(await getListenerPage(removed.slug, at(T0 + 10 * DAY))).toEqual({ kind: "gone" });
  });

  it("publicada: nada de faixa não liberada no JSON, em vários instantes (do banco à view)", async () => {
    const playlist = await seed();
    const instants = [
      at(T0 - 20 * DAY),
      at(T0 - DAY),
      at(T0 + DAY + 15 * 3_600_000),
      at(T0 + 2 * DAY - 1),
      at(T0 + 2 * DAY),
      at(T0 + 20 * DAY),
    ];
    for (const now of instants) {
      const view = await getListenerPage(playlist.slug, now);
      expect(view.kind, now.toISOString()).toBe("ready");
      const json = JSON.stringify(view);
      for (let n = 1; n <= 5; n++) {
        for (const value of secrets(n)) {
          if (isReleased(n, now)) expect(json, `faixa ${n}`).toContain(value);
          else
            expect(json, `${now.toISOString()}: faixa ${n} vazou "${value}"`).not.toContain(value);
        }
      }
      expect(json).not.toContain(playlist.id);
      expect(json).not.toContain("hash-");
    }
  });

  it("a view traz as faixas na ordem e com as fases certas", async () => {
    const playlist = await seed();
    const view = await getListenerPage(playlist.slug, at(T0 + 2 * DAY - 1));
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks.map((t) => [t.position, t.phase])).toEqual([
      [1, "released"],
      [2, "released"],
      [3, "revealing"],
      [4, "locked"],
      [5, "locked"],
    ]);
    expect(view.playlist).toMatchObject({
      slug: playlist.slug,
      trackCount: 5,
      releasedCount: 2,
      finished: false,
    });
  });

  it("os três textos de cada faixa liberada chegam", async () => {
    const playlist = await seed();
    const view = await getListenerPage(playlist.slug, at(T0 + 20 * DAY));
    if (view.kind !== "ready") throw new Error("esperava ready");
    expect(view.tracks[2]).toMatchObject({
      note: noteBody(3),
      lyrics: { lang: "pt-BR", body: "SEGREDO_LETRA_3" },
      translation: { lang: "es", body: "SEGREDO_TRADUCAO_3" },
      chords: { body: "SEGREDO_CIFRA_3" },
    });
  });

  describe("modo presente", () => {
    it("sem cookie: needs-start, e nenhuma faixa no JSON", async () => {
      const playlist = await seed(present);
      const view = await getListenerPage(playlist.slug, at(T0 + 20 * DAY));
      expect(view.kind).toBe("needs-start");
      const json = JSON.stringify(view);
      expect(json).not.toContain("SEGREDO");
      expect(json).not.toContain("releaseAt");
      expect(json).not.toContain("tracks");
    });

    it("com o cookie do ouvinte, as fases saem do início dele", async () => {
      const playlist = await seed(present);
      const started = await startListener(playlist.slug, at(T0 + 10 * DAY));
      if (started.kind !== "started") throw new Error("esperava started");

      const view = await getListenerPage(
        playlist.slug,
        at(T0 + 10 * DAY + 3_600_000),
        started.token,
      );
      if (view.kind !== "ready") throw new Error("esperava ready");
      expect(view.tracks.map((t) => t.phase)).toEqual([
        "released",
        "revealing",
        "locked",
        "locked",
        "locked",
      ]);
      const json = JSON.stringify(view);
      expect(json).toContain(secrets(1)[0]!);
      for (const n of [2, 3, 4, 5])
        for (const value of secrets(n)) expect(json).not.toContain(value);
    });

    it("cookie lixo, de outra playlist ou de ouvinte que não existe: needs-start", async () => {
      const a = await seed(present);
      const b = await seed(present);
      const startedOnB = await startListener(b.slug, at(T0));
      if (startedOnB.kind !== "started") throw new Error("esperava started");

      const bad = [
        undefined,
        null,
        "",
        "curto",
        "' OR 1=1 --",
        "x".repeat(10_000),
        newToken(), // formato certo, mas ninguém tem
        startedOnB.token, // de outra playlist
      ];
      for (const token of bad) {
        const view = await getListenerPage(a.slug, at(T0 + 20 * DAY), token);
        expect(view.kind, JSON.stringify(token)?.slice(0, 40)).toBe("needs-start");
      }
    });

    it("no calendário fixo, o cookie não muda nada", async () => {
      const playlist = await seed();
      await listenersRepo.insert(db, {
        playlistId: playlist.id,
        tokenHash: hashToken("a".repeat(24)),
        startedAt: at(T0 - 100 * DAY),
      });
      const view = await getListenerPage(playlist.slug, at(T0 - DAY - 1), "a".repeat(24));
      if (view.kind !== "ready") throw new Error("esperava ready");
      expect(view.tracks.every((t) => t.phase === "locked")).toBe(true);
    });
  });
});

describe("startListener", () => {
  it("cria o ouvinte: guarda só o hash e o início é o `now` recebido", async () => {
    const playlist = await seed(present);
    const now = at(T0 + 3 * DAY);
    const result = await startListener(playlist.slug, now);
    if (result.kind !== "started") throw new Error("esperava started");
    expect(result.token).toMatch(/^[0-9a-zA-Z]{24}$/);

    const stored = await listenersRepo.findByTokenHash(db, playlist.id, hashToken(result.token));
    expect(stored?.startedAt.toISOString()).toBe(now.toISOString());
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
    expect(JSON.stringify(stored)).not.toContain(result.token);
  });

  it("o segundo pedido com o mesmo cookie não duplica", async () => {
    const playlist = await seed(present);
    const first = await startListener(playlist.slug, at(T0));
    if (first.kind !== "started") throw new Error("esperava started");
    expect(await startListener(playlist.slug, at(T0 + DAY), first.token)).toEqual({
      kind: "already-started",
    });
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
    // e o início original não é regravado
    const stored = await listenersRepo.findByTokenHash(db, playlist.id, hashToken(first.token));
    expect(stored?.startedAt.toISOString()).toBe(at(T0).toISOString());
  });

  it("cookie lixo ou de outra playlist não conta: cria um ouvinte novo", async () => {
    const a = await seed(present);
    const b = await seed(present);
    const onB = await startListener(b.slug, at(T0));
    if (onB.kind !== "started") throw new Error("esperava started");
    for (const token of ["lixo", newToken(), onB.token]) {
      expect((await startListener(a.slug, at(T0), token)).kind).toBe("started");
    }
    expect(await listenersRepo.countByPlaylist(db, a.id)).toBe(3);
  });

  it("cada ouvinte tem o seu token", async () => {
    const playlist = await seed(present);
    const one = await startListener(playlist.slug, at(T0));
    const two = await startListener(playlist.slug, at(T0));
    if (one.kind !== "started" || two.kind !== "started") throw new Error("esperava started");
    expect(one.token).not.toBe(two.token);
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(2);
  });

  it("calendário fixo: not-per-listener; rascunho e inexistente: not-found; removida: gone", async () => {
    const fixed = await seed();
    const draft = await seed({ ...present, status: "draft" });
    const removed = await seed({ ...present, status: "removed" });
    expect(await startListener(fixed.slug, at(T0))).toEqual({ kind: "not-per-listener" });
    expect(await startListener(draft.slug, at(T0))).toEqual({ kind: "not-found" });
    expect(await startListener("nao-existe", at(T0))).toEqual({ kind: "not-found" });
    expect(await startListener(removed.slug, at(T0))).toEqual({ kind: "gone" });
    expect(await listenersRepo.countByPlaylist(db, fixed.id)).toBe(0);
  });
});

describe("getNoteState", () => {
  it("faixa trancada: só a hora em que a revelação começa", async () => {
    const playlist = await seed();
    const result = await getNoteState(playlist.slug, 5, at(T0), undefined);
    expect(result).toEqual({
      kind: "ok",
      state: { phase: "locked", revealStartAt: new Date(T0 + 3 * DAY).toISOString() }, // libera em T0 + 4 dias
    });
  });

  it("faixa em revelação: o RevealPayload, e nada da música nem o bilhete inteiro", async () => {
    const playlist = await seed();
    const now = at(T0 + 2 * DAY - 1); // a faixa 3 vai ser liberada em 1 ms
    const result = await getNoteState(playlist.slug, 3, now);
    if (result.kind !== "ok" || result.state.phase !== "revealing" || !result.state.reveal) {
      throw new Error("esperava um reveal");
    }
    const { reveal } = result.state;
    expect(reveal.total).toBe(6);
    expect(reveal.tokens.map((t) => t.t)).not.toEqual(noteBody(3).split(" "));
    const json = JSON.stringify(result);
    for (const value of secrets(3)) expect(json).not.toContain(value);
    expect(reveal.nextChangeAt).toBe(new Date(T0 + 2 * DAY).toISOString());
  });

  it("é o mesmo payload que a página recebe", async () => {
    const playlist = await seed();
    const now = at(T0 + DAY + 5 * 3_600_000);
    const page = await getListenerPage(playlist.slug, now);
    const note = await getNoteState(playlist.slug, 3, now);
    if (page.kind !== "ready" || note.kind !== "ok") throw new Error("esperava ready e ok");
    const pageTrack = page.tracks[2]!;
    expect(pageTrack.phase === "revealing" && note.state.phase === "revealing").toBe(true);
    if (pageTrack.phase === "revealing" && note.state.phase === "revealing") {
      expect(note.state.reveal).toEqual(pageTrack.reveal);
    }
  });

  it("faixa liberada: o bilhete inteiro na ordem certa para assentar, e nada da música", async () => {
    const playlist = await seed();
    const result = await getNoteState(playlist.slug, 1, at(T0 + 20 * DAY));
    if (result.kind !== "ok" || result.state.phase !== "released")
      throw new Error("esperava released");
    const reveal = result.state.reveal!;
    expect(reveal.tokens.map((token) => token.t).join(" ")).toBe(noteBody(1));
    expect(reveal.tokens.every((token) => token.settled)).toBe(true);
    expect(reveal).toMatchObject({ settled: reveal.total, progress: 1, nextChangeAt: null });
    const json = JSON.stringify(result);
    for (const value of secrets(1).filter((value) => value !== noteBody(1))) {
      expect(json).not.toContain(value);
    }
  });

  it("no instante da liberação o bilhete vem inteiro, com os mesmos ids da revelação; 1 ms antes, não", async () => {
    const playlist = await seed();
    const release = T0 + 2 * DAY; // faixa 3
    const before = await getNoteState(playlist.slug, 3, at(release - 1));
    const after = await getNoteState(playlist.slug, 3, at(release));
    if (before.kind !== "ok" || before.state.phase !== "revealing" || !before.state.reveal) {
      throw new Error("esperava revealing");
    }
    if (after.kind !== "ok" || after.state.phase !== "released")
      throw new Error("esperava released");
    expect(before.state.reveal.tokens.map((token) => token.t).join(" ")).not.toBe(noteBody(3));
    expect(after.state.reveal!.tokens.map((token) => token.t).join(" ")).toBe(noteBody(3));
    const ids = (tokens: { id: string }[]) => tokens.map((token) => token.id).sort();
    expect(ids(after.state.reveal!.tokens)).toEqual(ids(before.state.reveal.tokens));
  });

  it("posição que não existe: not-found", async () => {
    const playlist = await seed();
    for (const position of [0, -1, 1.5, Number.NaN, 6, 99]) {
      expect(
        await getNoteState(playlist.slug, position, at(T0 + 20 * DAY)),
        String(position),
      ).toEqual({
        kind: "not-found",
      });
    }
  });

  it("bilhete curto demais para embaralhar, ou faixa sem bilhete: reveal nulo", async () => {
    const playlist = await seed();
    const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
    await notesRepo.upsert(db, tracks[2]!.id, {
      body: "Oi",
      ...prepareNote("Oi", seededRandom(1)),
    });
    await notesRepo.remove(db, tracks[3]!.id);
    const now = at(T0 + 2 * DAY - 1); // faixa 3 em revelação
    expect(await getNoteState(playlist.slug, 3, now)).toEqual({
      kind: "ok",
      state: { phase: "revealing", reveal: null },
    });
    const later = at(T0 + 3 * DAY - 1); // faixa 4 em revelação
    expect(await getNoteState(playlist.slug, 4, later)).toEqual({
      kind: "ok",
      state: { phase: "revealing", reveal: null },
    });
  });

  it("bilhete de menos de 4 palavras sai por letras, com o tamanho das palavras (D-019)", async () => {
    const playlist = await seed();
    const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
    await notesRepo.upsert(db, tracks[2]!.id, {
      body: "Boa noite",
      ...prepareNote("Boa noite", seededRandom(1)),
    });
    const result = await getNoteState(playlist.slug, 3, at(T0 + 2 * DAY - 1));
    if (result.kind !== "ok" || result.state.phase !== "revealing" || !result.state.reveal) {
      throw new Error("esperava um reveal");
    }
    expect(result.state.reveal.groups).toEqual([3, 5]);
    expect(result.state.reveal.total).toBe(8);
    expect(JSON.stringify(result)).not.toContain("Boa noite");
  });

  it("rascunho: not-found; removida: gone; slug inexistente: not-found", async () => {
    const draft = await seed({ status: "draft" });
    const removed = await seed({ status: "removed" });
    expect(await getNoteState(draft.slug, 1, at(T0 + 20 * DAY))).toEqual({ kind: "not-found" });
    expect(await getNoteState(removed.slug, 1, at(T0 + 20 * DAY))).toEqual({ kind: "gone" });
    expect(await getNoteState("nao-existe", 1, at(T0))).toEqual({ kind: "not-found" });
  });

  it("modo presente: sem cookie não há faixa; com cookie vale o início do ouvinte", async () => {
    const playlist = await seed(present);
    const now = at(T0 + 10 * DAY + 3_600_000);
    expect(await getNoteState(playlist.slug, 1, now)).toEqual({ kind: "not-found" });

    const started = await startListener(playlist.slug, at(T0 + 10 * DAY));
    if (started.kind !== "started") throw new Error("esperava started");
    expect(await getNoteState(playlist.slug, 1, now, started.token)).toMatchObject({
      kind: "ok",
      state: { phase: "released", reveal: { settled: 6, total: 6 } },
    });
    const second = await getNoteState(playlist.slug, 2, now, started.token);
    expect(second).toMatchObject({ kind: "ok", state: { phase: "revealing" } });
    expect(await getNoteState(playlist.slug, 3, now, started.token)).toEqual({
      kind: "ok",
      state: { phase: "locked", revealStartAt: new Date(T0 + 11 * DAY).toISOString() }, // libera em +2 dias
    });
  });
});
