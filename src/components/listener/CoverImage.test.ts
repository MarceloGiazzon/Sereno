import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverImage, coverFallback, initials } from "./CoverImage";

describe("initials", () => {
  it.each([
    ["Luz de septiembre", "Ls"],
    ["Primeiro café", "Pc"],
    ["Ruas de vidro", "Rv"],
    ["Domingo lento", "Dl"],
    ["Casa azul", "Ca"],
    ["luz", "Lu"],
    ["Óbvio", "Ób"],
    ["A B", "Ab"],
    ["de la", "Dl"],
    ["  Rua   sem   pressa ", "Rs"],
    ["", ""],
  ])("%j → %j", (title, expected) => {
    expect(initials(title)).toBe(expected);
  });

  it("conta pontos de código, não unidades UTF-16", () => {
    // U+10428 é minúscula do alfabeto Deseret (fora do plano básico); a maiúscula é U+10400.
    expect(initials("\u{10428}abc \u{10428}def")).toBe("\u{10400}\u{10428}");
  });
});

describe("coverFallback", () => {
  it("o mesmo título e artista dão sempre a mesma capa", () => {
    expect(coverFallback("Casa azul", "Lia Moraes")).toEqual(
      coverFallback("Casa azul", "Lia Moraes"),
    );
  });

  it("espalha textos diferentes entre os pares de cores", () => {
    const pairs = new Set(
      Array.from({ length: 60 }, (_, i) => coverFallback(`Faixa ${i}`, "Artista").colors.join()),
    );
    expect(pairs.size).toBeGreaterThanOrEqual(4);
  });

  it("título e artista não se confundem: 'ab'+'c' ≠ 'a'+'bc'", () => {
    const seen = new Set<string>();
    for (const [title, artist] of [
      ["ab", "c"],
      ["a", "bc"],
      ["abc", ""],
      ["", "abc"],
    ]) {
      seen.add(coverFallback(title!, artist!).colors.join());
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe("CoverImage", () => {
  const colors = ["#d7a47a", "#5f849b"] as const;
  const render = (url: string | null, className?: string) =>
    renderToStaticMarkup(createElement(CoverImage, { url, fallbackText: "Ls", colors, className }));

  it("sem imagem: o gradiente com as iniciais, como no protótipo", () => {
    expect(render(null)).toBe(
      '<span class="cover" style="--cover-a:#d7a47a;--cover-b:#5f849b" aria-hidden="true">Ls</span>',
    );
  });

  it("com imagem https: <img> sem referrer, preguiçoso e sem texto alternativo", () => {
    const html = render("https://i.ytimg.com/vi/abc/hqdefault.jpg");
    expect(html).toContain('src="https://i.ytimg.com/vi/abc/hqdefault.jpg"');
    expect(html).toMatch(/referrerPolicy="no-referrer"/i);
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('alt=""');
    expect(html).not.toContain(">Ls<");
  });

  it.each([
    "http://i.ytimg.com/a.jpg",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "//x/y.jpg",
    "",
  ])("só aceita https: %j cai no gradiente", (url) => {
    const html = render(url);
    expect(html).not.toContain("<img");
    expect(html).toContain(">Ls<");
  });

  it("acrescenta a classe pedida", () => {
    expect(render(null, "day__thumb")).toContain('class="cover day__thumb"');
  });
});
