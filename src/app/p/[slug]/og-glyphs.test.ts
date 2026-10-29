import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { coveredCodePoints, keepCovered } from "./og-glyphs";

type Subtable = Uint8Array | { bytes: Uint8Array; platform: number; encoding: number };

/**
 * Uma "fonte" com só a tabela `cmap`, com as subtabelas dadas (bytes já no formato). Sem plataforma
 * explícita, cada uma entra como Windows Unicode (3, 1).
 */
function fontWith(entries: Subtable[]): Uint8Array {
  const subtables = entries.map((e) =>
    e instanceof Uint8Array ? { bytes: e, platform: 3, encoding: 1 } : e,
  );
  const cmapHeader = 4 + subtables.length * 8;
  const cmapLength = cmapHeader + subtables.reduce((sum, s) => sum + s.bytes.length, 0);
  const font = new Uint8Array(12 + 16 + cmapLength);
  const view = new DataView(font.buffer);
  view.setUint16(4, 1); // uma tabela
  font.set(
    [..."cmap"].map((c) => c.charCodeAt(0)),
    12,
  );
  const cmap = 28;
  view.setUint32(12 + 8, cmap);
  view.setUint16(cmap + 2, subtables.length);
  let at = cmapHeader;
  subtables.forEach(({ bytes, platform, encoding }, i) => {
    view.setUint16(cmap + 4 + i * 8, platform);
    view.setUint16(cmap + 4 + i * 8 + 2, encoding);
    view.setUint32(cmap + 4 + i * 8 + 4, at);
    font.set(bytes, cmap + at);
    at += bytes.length;
  });
  return font;
}

type Segment = { start: number; end: number; delta: number; glyphs?: number[] };

/**
 * Formato 4. Um segmento com `glyphs` usa idRangeOffset. O 0xFFFF final é acrescentado aqui, com
 * delta 0 (daria o glifo 0xFFFF): a especificação manda ignorá-lo de qualquer jeito.
 */
function format4(segments: Segment[]): Uint8Array {
  const all = [...segments, { start: 0xffff, end: 0xffff, delta: 0 }];
  const n = all.length;
  const glyphArray = all.flatMap((s) => ("glyphs" in s && s.glyphs ? s.glyphs : []));
  const bytes = new Uint8Array(16 + n * 8 + glyphArray.length * 2);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 4);
  view.setUint16(6, n * 2);
  const ends = 14;
  const starts = ends + n * 2 + 2;
  const deltas = starts + n * 2;
  const rangeOffsets = deltas + n * 2;
  const glyphStart = rangeOffsets + n * 2;
  let glyphIndex = 0;
  all.forEach((s, i) => {
    view.setUint16(ends + i * 2, s.end);
    view.setUint16(starts + i * 2, s.start);
    view.setUint16(deltas + i * 2, (s.delta + 0x10000) & 0xffff);
    if ("glyphs" in s && s.glyphs) {
      const own = rangeOffsets + i * 2;
      view.setUint16(own, glyphStart + glyphIndex * 2 - own);
      for (const g of s.glyphs) view.setUint16(glyphStart + glyphIndex++ * 2, g);
    }
  });
  return bytes;
}

function format12(groups: [start: number, end: number, firstGlyph: number][]): Uint8Array {
  const bytes = new Uint8Array(16 + groups.length * 12);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 12);
  view.setUint32(12, groups.length);
  groups.forEach(([start, end, glyph], i) => {
    view.setUint32(16 + i * 12, start);
    view.setUint32(16 + i * 12 + 4, end);
    view.setUint32(16 + i * 12 + 8, glyph);
  });
  return bytes;
}

const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b);

describe("coveredCodePoints", () => {
  it("lê o formato 4 por delta, sem o glifo 0 e sem o 0xFFFF final", () => {
    const font = fontWith([
      format4([
        { start: 0x41, end: 0x43, delta: -0x40 }, // A, B e C → glifos 1, 2 e 3
        { start: 0x61, end: 0x62, delta: -0x61 }, // a → glifo 0 (não desenha), b → 1
      ]),
    ]);
    expect(sorted(coveredCodePoints(font))).toEqual([0x41, 0x42, 0x43, 0x62]);
  });

  it("lê o formato 4 por idRangeOffset, que conta a partir da própria posição", () => {
    const font = fontWith([
      format4([
        { start: 0x20, end: 0x20, delta: -0x1f },
        { start: 0x30, end: 0x32, delta: 0, glyphs: [5, 0, 7] },
        // 0 no glyphIdArray é "sem glifo" mesmo com delta; 0xFFFD + 3 dá a volta para 0
        { start: 0x40, end: 0x42, delta: 3, glyphs: [0, 0xfffd, 9] },
      ]),
    ]);
    expect(sorted(coveredCodePoints(font))).toEqual([0x20, 0x30, 0x32, 0x42]);
  });

  it("lê o formato 12 e prefere-o ao 4", () => {
    const font = fontWith([
      format4([{ start: 0x41, end: 0x41, delta: 1 }]),
      format12([
        [0x20, 0x21, 0], // o 0x20 cai no glifo 0
        [0x1f600, 0x1f601, 10],
      ]),
    ]);
    expect(sorted(coveredCodePoints(font))).toEqual([0x21, 0x1f600, 0x1f601]);
  });

  it("ignora subtabelas que não são Unicode, como a de símbolos (3, 0)", () => {
    const symbol = {
      bytes: format4([{ start: 0xf041, end: 0xf041, delta: 1 }]),
      platform: 3,
      encoding: 0,
    };
    const mac = { bytes: format12([[0x42, 0x42, 1]]), platform: 1, encoding: 0 };
    const unicode = {
      bytes: format4([{ start: 0x41, end: 0x41, delta: 1 }]),
      platform: 0,
      encoding: 3,
    };
    expect(sorted(coveredCodePoints(fontWith([symbol, mac, unicode])))).toEqual([0x41]);
    expect(() => coveredCodePoints(fontWith([symbol]))).toThrow("formato 4 ou 12");
  });

  it("recusa fonte sem cmap ou sem subtabela conhecida", () => {
    expect(() => coveredCodePoints(new Uint8Array(12))).toThrow("cmap");
    const format6 = new Uint8Array(10);
    new DataView(format6.buffer).setUint16(0, 6);
    expect(() => coveredCodePoints(fontWith([format6]))).toThrow("formato 4 ou 12");
  });

  it("na Noto Serif do projeto, cobre o português e não cobre emoji nem CJK", () => {
    const font = readFileSync(join(process.cwd(), "assets/fonts/NotoSerif-Regular.ttf"));
    const covered = coveredCodePoints(font);
    for (const char of "AzçãéÔ—€“”«»¿¡ñ")
      expect(covered.has(char.codePointAt(0)!), char).toBe(true);
    for (const char of ["😀", "音"]) expect(covered.has(char.codePointAt(0)!), char).toBe(false);
  });
});

describe("keepCovered", () => {
  const latin = new Set([..."Natal com&1é©❤ "].map((c) => c.codePointAt(0)!));

  it("tira o que a fonte não desenha e junta os espaços", () => {
    expect(keepCovered("  Natal\n\t音楽 com  & ", latin)).toBe("Natal com &");
  });

  it("tira emoji mesmo quando a fonte tem o símbolo", () => {
    expect(keepCovered("Natal ❤️ © 🎄 🇧🇷 👍🏽 1️⃣", latin)).toBe("Natal 1");
  });

  it("normaliza para NFC antes de conferir", () => {
    expect(keepCovered("Naté", latin)).toBe("Naté");
  });

  it("devolve vazio quando nada é desenhável", () => {
    expect(keepCovered("音楽 🎄", latin)).toBe("");
  });
});
