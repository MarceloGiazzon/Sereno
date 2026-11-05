import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MAX_DISPLAY_NAME,
  MAX_EMAIL,
  MAX_INVITES_PER_PLAYLIST,
  MAX_INVITES_PER_REQUEST,
  MAX_INVITE_LABEL,
  MAX_PASSWORD,
  MIN_PASSWORD,
  normalizeEmail,
  passwordProblem,
  safeNextPath,
} from "./auth";

describe("safeNextPath", () => {
  it.each([
    "/p/x",
    "/",
    "/conta",
    "/c/abc?x=1#y",
    "/e/0a1b2c3d-0000-4000-8000-000000000000",
    "/p/doze-cancoes-k7qx9m2p/encarte",
    "/%2F/mal.com", // codificado: continua sendo um caminho deste site
    "/a//b",
  ])("deixa passar %j", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    ["//mal.com"],
    ["/\\mal.com"],
    ["\\\\mal.com"],
    ["https://mal.com"],
    ["http://mal.com/p/x"],
    ["javascript:alert(1)"],
    ["data:text/html,<b>x</b>"],
    ["mal.com"],
    ["p/x"],
    ["/a\nb"],
    ["/a\rb"],
    ["/\t/mal.com"], // o navegador tira o TAB e sobra "//mal.com"
    ["/a\u0000b"],
    ["/a\u007fb"],
    ["/a\\b"],
    [" /p/x"],
    [""],
    ["/" + "a".repeat(300)], // 301 caracteres
  ])("%j cai no fallback", (raw) => {
    expect(safeNextPath(raw)).toBe("/conta");
  });

  it("aceita 300 caracteres e recusa 301", () => {
    expect(safeNextPath("/" + "a".repeat(299))).toHaveLength(300);
    expect(safeNextPath("/" + "a".repeat(300))).toBe("/conta");
  });

  it.each([[null], [undefined], [42], [{}], [["/p/x"]], [true]])(
    "%j (não é texto) cai no fallback",
    (raw) => {
      expect(safeNextPath(raw)).toBe("/conta");
    },
  );

  it("usa o fallback que a chamada pede", () => {
    expect(safeNextPath("//mal.com", "/")).toBe("/");
    expect(safeNextPath(null, "/entrar")).toBe("/entrar");
    expect(safeNextPath("/p/x", "/entrar")).toBe("/p/x");
  });

  // Gera mesmo as formas que costumam furar um filtro: barras, barras invertidas, TAB, "@", ":" e "..".
  const nasty = fc
    .array(
      fc.constantFrom(
        "/",
        "\\",
        "\t",
        "\n",
        "\r",
        ".",
        "..",
        "@",
        ":",
        "%2F",
        "%5C",
        "a",
        "x.com",
        " ",
        "\u0000",
      ),
      { maxLength: 12 },
    )
    .map((parts) => parts.join(""));
  const anyInput = fc.oneof(
    fc.string({ unit: "binary" }),
    fc.string({ unit: "grapheme-ascii" }),
    nasty,
    nasty.map((s) => "/" + s),
    nasty.map((s) => "//" + s),
  );

  it("propriedade: o resultado sempre começa com uma barra e nunca com duas", () => {
    fc.assert(
      fc.property(anyInput, (raw) => {
        const result = safeNextPath(raw);
        expect(result.startsWith("/")).toBe(true);
        expect(result.startsWith("//")).toBe(false);
      }),
      { numRuns: 2000 },
    );
  });

  it("propriedade: quem recebe o resultado nunca sai deste site", () => {
    const base = "https://sereno.test";
    fc.assert(
      fc.property(anyInput, (raw) => {
        const result = safeNextPath(raw);
        expect(new URL(result, base).origin).toBe(base);
      }),
      { numRuns: 2000 },
    );
  });

  it("propriedade: devolve o próprio texto ou o fallback, nunca uma versão mexida", () => {
    fc.assert(
      fc.property(anyInput, (raw) => {
        const result = safeNextPath(raw);
        expect(result === raw || result === "/conta").toBe(true);
      }),
      { numRuns: 1000 },
    );
  });
});

describe("normalizeEmail", () => {
  it("tira espaços e põe em minúsculas", () => {
    expect(normalizeEmail(" Ana@Exemplo.COM ")).toBe("ana@exemplo.com");
    expect(normalizeEmail("\tana@exemplo.com\n")).toBe("ana@exemplo.com");
  });

  it("normaliza em NFC: a letra composta e a decomposta dão o mesmo e-mail", () => {
    const composed = "jos\u00e9@exemplo.com";
    const decomposed = "jose\u0301@exemplo.com";
    expect(composed).not.toBe(decomposed);
    expect(normalizeEmail(decomposed)).toBe(normalizeEmail(composed));
    expect(normalizeEmail(decomposed)).toBe(composed);
  });

  it.each([
    "ana@exemplo",
    "ana",
    "@exemplo.com",
    "ana@",
    "ana@@exemplo.com",
    "a na@exemplo.com",
    "ana@exe mplo.com",
    "",
    "   ",
  ])("%j não tem a forma de um e-mail", (raw) => {
    expect(normalizeEmail(raw)).toBeNull();
  });

  it("aceita até 254 caracteres e recusa 255", () => {
    const tail = "@exemplo.com";
    const ok = "a".repeat(MAX_EMAIL - tail.length) + tail;
    expect(ok).toHaveLength(MAX_EMAIL);
    expect(normalizeEmail(ok)).toBe(ok);
    expect(normalizeEmail("a" + ok)).toBeNull();
  });

  it("é idempotente", () => {
    fc.assert(
      fc.property(fc.emailAddress(), (raw) => {
        const once = normalizeEmail(raw);
        if (once !== null) expect(normalizeEmail(once)).toBe(once);
      }),
      { numRuns: 500 },
    );
  });
});

describe("passwordProblem", () => {
  it("de 8 a 128 caracteres serve, sem regra de símbolos", () => {
    expect(passwordProblem("a".repeat(MIN_PASSWORD))).toBeNull();
    expect(passwordProblem("a".repeat(MAX_PASSWORD))).toBeNull();
    expect(passwordProblem("12345678")).toBeNull();
    expect(passwordProblem("só letras minúsculas")).toBeNull();
  });

  it("7 é curta e 129 é longa", () => {
    expect(passwordProblem("a".repeat(MIN_PASSWORD - 1))).toBe("short");
    expect(passwordProblem("")).toBe("short");
    expect(passwordProblem("a".repeat(MAX_PASSWORD + 1))).toBe("long");
  });
});

describe("limites", () => {
  it("são os do plano (12 · seção 11.3)", () => {
    expect(MAX_DISPLAY_NAME).toBe(60);
    expect(MAX_INVITE_LABEL).toBe(60);
    expect(MAX_INVITES_PER_PLAYLIST).toBe(200);
    expect(MAX_INVITES_PER_REQUEST).toBe(50);
  });
});
