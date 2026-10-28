import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cryptoRandom, seededRandom } from "./random";
import { makeSlug, slugify } from "./slug";

const SUFFIX = /^[abcdefghijkmnpqrstuvwxyz23456789]{8}$/;

describe("slugify", () => {
  it.each([
    ["Doze Canções p/ Dezembro!", "doze-cancoes-p-dezembro"],
    ["  Espaços   e --- hífens  ", "espacos-e-hifens"],
    ["Ação & Reação", "acao-reacao"],
    ["MAIÚSCULAS", "maiusculas"],
    ["ñandú, güira", "nandu-guira"],
    ["2026: o ano", "2026-o-ano"],
    ["", ""],
    ["!!!", ""],
    ["日本語", ""],
    ["🎵🎶", ""],
  ])("%j → %j", (title, expected) => {
    expect(slugify(title)).toBe(expected);
  });

  it("corta em 40 caracteres e não deixa hífen no fim", () => {
    const slug = slugify("a".repeat(39) + " b" + " c".repeat(10));
    expect(slug).toBe("a".repeat(39));
    expect(slugify("palavra ".repeat(20)).length).toBeLessThanOrEqual(40);
  });

  it("propriedade: só a-z, 0-9 e hífens no meio, até 40 caracteres", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 200 }), (title) => {
        const slug = slugify(title);
        expect(slug.length).toBeLessThanOrEqual(40);
        expect(slug).toMatch(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/);
      }),
      { numRuns: 500 },
    );
  });
});

describe("makeSlug", () => {
  it("junta o título e um sufixo de 8 caracteres sem ambiguidade", () => {
    const slug = makeSlug("Doze Canções p/ Dezembro!", seededRandom(1));
    expect(slug).toMatch(/^doze-cancoes-p-dezembro-[a-z0-9]{8}$/);
    expect(slug.slice(-8)).toMatch(SUFFIX);
  });

  it("o sufixo nunca tem l, o, 0 nem 1", () => {
    for (let i = 0; i < 300; i++) {
      const suffix = makeSlug("x", cryptoRandom).slice(-8);
      expect(suffix).toMatch(SUFFIX);
      expect(suffix).not.toMatch(/[lo01]/);
    }
  });

  it("título vazio ou sem letras vira 'playlist'", () => {
    expect(makeSlug("", seededRandom(2))).toMatch(/^playlist-[a-z0-9]{8}$/);
    expect(makeSlug("日本語", seededRandom(2))).toMatch(/^playlist-[a-z0-9]{8}$/);
  });

  it("rascunho: 'rascunho' + 8 caracteres", () => {
    expect(makeSlug("rascunho", seededRandom(3))).toMatch(/^rascunho-[a-z0-9]{8}$/);
  });

  it("é determinístico com a mesma semente e muda com outra", () => {
    expect(makeSlug("Meu título", seededRandom(7))).toBe(makeSlug("Meu título", seededRandom(7)));
    expect(makeSlug("Meu título", seededRandom(7))).not.toBe(
      makeSlug("Meu título", seededRandom(8)),
    );
  });

  it("não repete em mil sorteios com a fonte criptográfica", () => {
    const seen = new Set(Array.from({ length: 1000 }, () => makeSlug("igual", cryptoRandom)));
    expect(seen.size).toBe(1000);
  });

  it("propriedade: sempre cabe numa URL, com até 49 caracteres", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 200 }), fc.integer(), (title, seed) => {
        const slug = makeSlug(title, seededRandom(seed));
        expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
        expect(slug.length).toBeLessThanOrEqual(40 + 1 + 8);
        expect(slug.at(-9)).toBe("-");
        expect(slug.slice(-8)).toMatch(SUFFIX);
      }),
      { numRuns: 500 },
    );
  });
});
