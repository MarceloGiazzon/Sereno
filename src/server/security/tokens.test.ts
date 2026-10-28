import { describe, expect, it } from "vitest";
import { hashToken, newToken, safeEqual } from "./tokens";

describe("newToken", () => {
  it("tem 24 caracteres base62", () => {
    for (let i = 0; i < 200; i++) expect(newToken()).toMatch(/^[0-9a-zA-Z]{24}$/);
  });

  it("dois tokens seguidos são diferentes (mil sorteios, nenhum repetido)", () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => newToken()));
    expect(tokens.size).toBe(1000);
  });

  it("usa o alfabeto todo: maiúsculas, minúsculas e dígitos aparecem", () => {
    const sample = Array.from({ length: 200 }, () => newToken()).join("");
    expect(sample).toMatch(/[0-9]/);
    expect(sample).toMatch(/[a-z]/);
    expect(sample).toMatch(/[A-Z]/);
  });
});

describe("hashToken", () => {
  it("é determinístico e tem 64 caracteres hexadecimais", () => {
    const token = newToken();
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("é o SHA-256 (vetor conhecido)", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hashToken("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("tokens diferentes dão hashes diferentes, e o hash não contém o token", () => {
    const a = newToken();
    const b = newToken();
    expect(hashToken(a)).not.toBe(hashToken(b));
    expect(hashToken(a)).not.toContain(a);
  });
});

describe("safeEqual", () => {
  it("iguais → true; diferentes → false", () => {
    expect(safeEqual("segredo", "segredo")).toBe(true);
    expect(safeEqual("segredo", "segredx")).toBe(false);
    expect(safeEqual("segredo", "Segredo")).toBe(false);
  });

  it("tamanhos diferentes → false, sem lançar erro", () => {
    expect(safeEqual("curto", "bem mais comprido")).toBe(false);
    expect(safeEqual("bem mais comprido", "curto")).toBe(false);
    expect(safeEqual("", "x")).toBe(false);
    expect(safeEqual("x", "")).toBe(false);
  });

  it("vazio com vazio é igual; um prefixo não basta", () => {
    expect(safeEqual("", "")).toBe(true);
    expect(safeEqual("abcdef", "abc")).toBe(false);
  });

  it("funciona com acentos e emojis (compara os bytes UTF-8)", () => {
    expect(safeEqual("ação 🎵", "ação 🎵")).toBe(true);
    expect(safeEqual("ação 🎵", "acao 🎵")).toBe(false);
  });

  it("compara tokens de verdade", () => {
    const token = newToken();
    expect(safeEqual(hashToken(token), hashToken(token))).toBe(true);
    expect(safeEqual(hashToken(token), hashToken(newToken()))).toBe(false);
  });
});
