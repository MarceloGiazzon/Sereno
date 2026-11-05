import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { resetEnvForTests } from "../env";
import { HttpError } from "../http/errors";
import * as playlistsRepo from "../repos/playlists";
import { at } from "../test/fixtures";
import { exportPlaylist } from "./export";
import { playlistFile } from "./playlist-file";
import { seedPlaylistFromJson } from "./seed";
import { tokenKey } from "../http/editor-key";

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

/** Uma playlist com tudo o que o arquivo leva, para conferir a ida e a volta. */
const full = {
  title: "Doze canções",
  description: "Uma por dia.",
  creatorName: "Ana",
  epilogue: "Obrigado por ouvir até aqui.",
  timezone: "America/Sao_Paulo",
  releaseTime: "08:00",
  startDate: "2026-12-01",
  calendarMode: "per_listener",
  theme: "synthwave",
  tracks: [
    {
      url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ&t=42",
      altUrl: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
      title: "Primeiro café",
      artist: "Banda Norte",
      note: "Comecei esta playlist num domingo de manhã, com o rádio ligado.",
      lyrics: { lang: "pt-BR", body: "Linha um\nLinha dois" },
      translation: { lang: "es", body: "Línea uno\nLínea dos" },
      chords: "{title: Café}\n[G]Linha [D]um",
    },
    {
      url: "https://open.spotify.com/track/7ouMYWpwJ422jRcDASZB7P",
      title: "",
      artist: "",
    },
    { url: "https://www.youtube.com/watch?v=9bZkp7q19f0", title: "Só YouTube", artist: "X" },
  ],
};

async function seeded(input: unknown = full) {
  return seedPlaylistFromJson(input, at(Date.UTC(2026, 10, 20)));
}

describe("exportPlaylist", () => {
  it("o arquivo traz o que quem cria escreveu, no formato do seed", async () => {
    const { editToken, slug } = await seeded();
    const result = await exportPlaylist(tokenKey(editToken));
    expect(result.slug).toBe(slug);
    expect(result.file).toEqual({ version: 1, ...full, dayLengthSeconds: 86400 });
  });

  it("ida e volta: semear o arquivo exportado e exportar de novo dá o mesmo arquivo", async () => {
    const first = await exportPlaylist(tokenKey((await seeded()).editToken));
    const again = await exportPlaylist(tokenKey((await seeded(first.file)).editToken));
    expect(again.file).toEqual(first.file);
    expect(again.slug).not.toBe(first.slug);
    // O arquivo vale para o esquema que o seed usa.
    expect(playlistFile.safeParse(first.file).success).toBe(true);
  });

  it("não leva token, slug, status nem o sorteio do bilhete", async () => {
    const { editToken, slug } = await seeded({ ...full, publish: true });
    const playlist = (await playlistsRepo.findBySlug(db, slug))!;
    const text = JSON.stringify((await exportPlaylist(tokenKey(editToken))).file);
    for (const secret of [editToken, slug, playlist.id, playlist.editTokenHash]) {
      expect(text).not.toContain(secret);
    }
    for (const key of [
      "initialOrder",
      "settleOrder",
      "tokenIds",
      "tokens",
      "status",
      "publish",
      "slug",
    ]) {
      expect(text).not.toContain(`"${key}"`);
    }
  });

  it("o rascunho vazio também se exporta, e o arquivo semeia de volta", async () => {
    const { editToken } = await seeded({ ...full, title: "", tracks: [] });
    const { file } = await exportPlaylist(tokenKey(editToken));
    expect(file).toMatchObject({ title: "", tracks: [] });
    expect((await seeded(file)).trackCount).toBe(0);
  });

  it("tema (T79): o arquivo leva o tema; sem ele, ou com um desconhecido, volta o padrão", async () => {
    const plain: Record<string, unknown> = { ...full };
    delete plain.theme;
    expect((await exportPlaylist(tokenKey((await seeded(plain)).editToken))).file.theme).toBe(
      "sereno",
    );
    const unknown = { ...full, theme: "vaporwave" };
    expect((await exportPlaylist(tokenKey((await seeded(unknown)).editToken))).file.theme).toBe(
      "sereno",
    );
    const wrongType = { ...full, theme: 7 };
    expect((await exportPlaylist(tokenKey((await seeded(wrongType)).editToken))).file.theme).toBe(
      "sereno",
    );
  });

  it("dia curto: o arquivo guarda a duração do dia", async () => {
    vi.stubEnv("ALLOW_SHORT_DAYS", "1");
    resetEnvForTests();
    const { editToken } = await seeded({ ...full, dayLengthSeconds: 300 });
    expect((await exportPlaylist(tokenKey(editToken))).file.dayLengthSeconds).toBe(300);
  });

  it("a playlist removida pela moderação se exporta: o texto é de quem criou", async () => {
    const { editToken, slug } = await seeded({ ...full, publish: true });
    const playlist = (await playlistsRepo.findBySlug(db, slug))!;
    await playlistsRepo.update(db, playlist.id, { status: "removed", removedAt: new Date() });
    expect((await exportPlaylist(tokenKey(editToken))).file.title).toBe("Doze canções");
  });

  it("token errado dá 404", async () => {
    await seeded();
    const error = await exportPlaylist(tokenKey("x".repeat(24))).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(404);
  });
});
