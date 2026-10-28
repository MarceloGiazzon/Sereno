import { describe, expect, it } from "vitest";
import * as limits from "./limits";

describe("limites de conteúdo (01-escopo-e-decisoes.md)", () => {
  it("os valores são os da tabela", () => {
    expect({
      MAX_PLAYLIST_TITLE: limits.MAX_PLAYLIST_TITLE,
      MAX_DESCRIPTION: limits.MAX_DESCRIPTION,
      MAX_CREATOR_NAME: limits.MAX_CREATOR_NAME,
      MAX_TRACKS: limits.MAX_TRACKS,
      MAX_NOTE: limits.MAX_NOTE,
      MAX_TRACK_TITLE: limits.MAX_TRACK_TITLE,
      MAX_TRACK_ARTIST: limits.MAX_TRACK_ARTIST,
      MAX_TRACK_TEXT: limits.MAX_TRACK_TEXT,
      MAX_URL: limits.MAX_URL,
    }).toEqual({
      MAX_PLAYLIST_TITLE: 80,
      MAX_DESCRIPTION: 300,
      MAX_CREATOR_NAME: 40,
      MAX_TRACKS: 60,
      MAX_NOTE: 600,
      MAX_TRACK_TITLE: 120,
      MAX_TRACK_ARTIST: 120,
      MAX_TRACK_TEXT: 10_000,
      MAX_URL: 500,
    });
  });
});

describe("containsNul", () => {
  const NUL = String.fromCharCode(0);

  it("acha o caractere nulo em qualquer posição", () => {
    expect(limits.containsNul(NUL)).toBe(true);
    expect(limits.containsNul(`${NUL}abc`)).toBe(true);
    expect(limits.containsNul(`abc${NUL}`)).toBe(true);
    expect(limits.containsNul(`a${NUL}b`)).toBe(true);
  });

  it("texto comum, vazio, com acentos, emojis e outros controles não conta", () => {
    for (const text of ["", "abc", "ação 🎵", "linha\nquebrada\ttab", "\u0001\u001f", "0", "\\0"]) {
      expect(limits.containsNul(text), JSON.stringify(text)).toBe(false);
    }
  });
});
