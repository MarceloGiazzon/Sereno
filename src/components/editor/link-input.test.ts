import { describe, expect, it } from "vitest";
import { recognizeLink, textToKeep } from "./link-input";

const SPOTIFY = "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT";
const YOUTUBE = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

describe("recognizeLink", () => {
  it("campo vazio (ou só espaço) não diz nada", () => {
    for (const text of ["", "   ", "\n"]) {
      expect(recognizeLink(text)).toEqual({ state: "", key: null, link: null });
    }
  });

  it("link que não é de uma faixa do YouTube ou do Spotify é erro", () => {
    for (const text of [
      "oi",
      "https://example.com/x",
      "https://open.spotify.com/album/abc",
      "https://youtu.be/curto",
    ]) {
      expect(recognizeLink(text), text).toMatchObject({
        state: "error",
        key: "editor.linkUnknown",
        link: null,
      });
    }
  });

  it("sem plataforma exigida, aceita as duas e diz qual é", () => {
    expect(recognizeLink(YOUTUBE)).toMatchObject({ state: "ok", key: "editor.linkOk.youtube" });
    expect(recognizeLink("https://music.youtube.com/watch?v=dQw4w9WgXcQ")).toMatchObject({
      state: "ok",
      key: "editor.linkOk.ytMusic",
    });
    expect(recognizeLink(SPOTIFY)).toMatchObject({ state: "ok", key: "editor.linkOk.spotify" });
    expect(recognizeLink("https://spotify.link/AbCdEf123")).toMatchObject({
      state: "ok",
      key: "editor.linkOk.spotifyShort",
    });
    expect(recognizeLink("spotify:track:4cOdK2wGLETKBW3PvgPWqT")).toMatchObject({ state: "ok" });
  });

  it("devolve o link interpretado", () => {
    expect(recognizeLink(` ${YOUTUBE} `).link).toEqual({
      platform: "youtube",
      id: "dQw4w9WgXcQ",
      start: 0,
      music: false,
    });
    expect(recognizeLink(SPOTIFY).link).toEqual({
      platform: "spotify",
      id: "4cOdK2wGLETKBW3PvgPWqT",
    });
  });

  it("com plataforma exigida, o link da outra é recusado e a mensagem diz qual vai ali", () => {
    expect(recognizeLink(YOUTUBE, "spotify")).toMatchObject({
      state: "error",
      key: "editor.linkNeedSpotify",
    });
    expect(recognizeLink(SPOTIFY, "youtube")).toMatchObject({
      state: "error",
      key: "editor.linkNeedYoutube",
    });
    expect(recognizeLink("https://spotify.link/AbCdEf123", "youtube")).toMatchObject({
      state: "error",
      key: "editor.linkNeedYoutube",
    });
  });

  it("com plataforma exigida, o link certo passa", () => {
    expect(recognizeLink(SPOTIFY, "spotify")).toMatchObject({
      state: "ok",
      key: "editor.linkOk.spotify",
    });
    expect(recognizeLink(YOUTUBE, "youtube")).toMatchObject({
      state: "ok",
      key: "editor.linkOk.youtube",
    });
  });

  it("o que não é link continua sendo 'não reconheci', mesmo com plataforma exigida", () => {
    expect(recognizeLink("oi", "spotify")).toMatchObject({
      state: "error",
      key: "editor.linkUnknown",
    });
  });
});

describe("textToKeep", () => {
  it("com título e artista, os dois vão junto do link novo (o servidor não os sobrescreve)", () => {
    expect(textToKeep("Primeiro café", "Banda Norte")).toEqual({
      title: "Primeiro café",
      artist: "Banda Norte",
    });
  });

  it("faltando um deles (ou os dois, ou só espaço), manda só o link: o servidor preenche", () => {
    expect(textToKeep("", "Banda Norte")).toBeNull();
    expect(textToKeep("Primeiro café", "")).toBeNull();
    expect(textToKeep("", "")).toBeNull();
    expect(textToKeep("  ", "Banda")).toBeNull();
    expect(textToKeep("Título", "\n")).toBeNull();
  });

  it("não apara o que a pessoa escreveu", () => {
    expect(textToKeep(" Título ", " Artista ")).toEqual({ title: " Título ", artist: " Artista " });
  });
});
