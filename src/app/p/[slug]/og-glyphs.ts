/**
 * O `ImageResponse` do Next, ao achar um caractere que nenhuma das fontes passadas desenha, busca a
 * fonte no Google Fonts (ou o emoji no jsDelivr) com o próprio texto na URL. Isso mandaria o título
 * da playlist a terceiros e faria um `fetch` fora dos hosts permitidos. Por isso a imagem OG só
 * recebe texto que as fontes do projeto cobrem: estes são os caracteres que cada uma desenha, lidos
 * da tabela `cmap` do arquivo TrueType.
 */

/** Pontos de código que a fonte desenha (com glifo diferente do 0, o `.notdef`). */
export function coveredCodePoints(font: Uint8Array): Set<number> {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const cmap = findTable(view, "cmap");
  if (cmap === null) throw new Error("fonte sem tabela cmap");

  // Só subtabelas Unicode: plataforma 0, ou Windows (3) com BMP (1) ou completo (10). A de símbolos
  // (3, 0) põe as letras em U+F000 e enganaria o filtro. Prefere a de 32 bits; senão, a do plano básico.
  const subtables = new Map<number, number>();
  const count = view.getUint16(cmap + 2);
  for (let i = 0; i < count; i++) {
    const record = cmap + 4 + i * 8;
    const platform = view.getUint16(record);
    const encoding = view.getUint16(record + 2);
    if (platform !== 0 && !(platform === 3 && (encoding === 1 || encoding === 10))) continue;
    const offset = cmap + view.getUint32(record + 4);
    subtables.set(view.getUint16(offset), offset);
  }
  const format12 = subtables.get(12);
  if (format12 !== undefined) return readFormat12(view, format12);
  const format4 = subtables.get(4);
  if (format4 !== undefined) return readFormat4(view, format4);
  throw new Error("fonte sem subtabela cmap de formato 4 ou 12");
}

function findTable(view: DataView, tag: string): number | null {
  const count = view.getUint16(4);
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16;
    const name = String.fromCharCode(
      view.getUint8(record),
      view.getUint8(record + 1),
      view.getUint8(record + 2),
      view.getUint8(record + 3),
    );
    if (name === tag) return view.getUint32(record + 8);
  }
  return null;
}

function readFormat4(view: DataView, offset: number): Set<number> {
  const covered = new Set<number>();
  const segments = view.getUint16(offset + 6) / 2;
  const ends = offset + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const rangeOffsets = deltas + segments * 2;
  for (let i = 0; i < segments; i++) {
    const start = view.getUint16(starts + i * 2);
    const end = view.getUint16(ends + i * 2);
    const delta = view.getUint16(deltas + i * 2);
    const rangeOffsetAt = rangeOffsets + i * 2;
    const rangeOffset = view.getUint16(rangeOffsetAt);
    for (let code = start; code <= end && code !== 0xffff; code++) {
      let glyph: number;
      if (rangeOffset === 0) {
        glyph = (code + delta) & 0xffff;
      } else {
        // O deslocamento conta a partir da própria posição em idRangeOffset (especificação OpenType).
        const raw = view.getUint16(rangeOffsetAt + rangeOffset + (code - start) * 2);
        glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
      }
      if (glyph !== 0) covered.add(code);
    }
  }
  return covered;
}

function readFormat12(view: DataView, offset: number): Set<number> {
  const covered = new Set<number>();
  const groups = view.getUint32(offset + 12);
  for (let i = 0; i < groups; i++) {
    const group = offset + 16 + i * 12;
    const start = view.getUint32(group);
    const end = view.getUint32(group + 4);
    const firstGlyph = view.getUint32(group + 8);
    for (let code = start; code <= end; code++) {
      if (firstGlyph + (code - start) !== 0) covered.add(code);
    }
  }
  return covered;
}

/** Pictogramas e as peças que compõem emoji: bandeiras, tons de pele, ZWJ, seletores, keycap e tags. */
const EMOJI_PART =
  /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}‍︎️⃣\u{e0020}-\u{e007f}]/u;

/**
 * O texto só com o que a fonte desenha. Emoji sai sempre, mesmo quando a fonte tem o símbolo (©, ❤):
 * o Satori pede emoji à rede por conta própria, sem olhar a fonte. Espaços seguidos viram um só.
 */
export function keepCovered(text: string, covered: ReadonlySet<number>): string {
  let kept = "";
  for (const char of text.normalize("NFC")) {
    if (/\s/u.test(char)) {
      kept += " ";
      continue;
    }
    if (EMOJI_PART.test(char)) continue;
    const code = char.codePointAt(0);
    if (code !== undefined && covered.has(code)) kept += char;
  }
  return kept.replace(/ {2,}/g, " ").trim();
}
