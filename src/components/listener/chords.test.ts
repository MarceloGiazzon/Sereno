import { describe, expect, it } from "vitest";
import { chordLines, parseChordSheet, type ChordLine } from "./chords";
import { clampSemitones, signedSemitones } from "./transpose";

const SHEET = [
  "{title: Se fue la lluvia}",
  "{comment: Verso 1}",
  "[C]Se fue la [G]lluvia",
  "[Am]por la ven[F]tana",
  "",
  "solo texto",
].join("\n");

const sheet = () => {
  const parsed = parseChordSheet(SHEET);
  if (!parsed) throw new Error("a cifra de exemplo deveria ser válida");
  return parsed;
};

/** Cada linha de acordes como "C|Se fue la, G|lluvia" para o teste ler de relance. */
const flat = (lines: ChordLine[]) =>
  lines.map((line) =>
    line.kind === "pairs"
      ? line.segments.map((s) => `${s.chord}|${s.text}`).join(",")
      : line.kind === "comment"
        ? `# ${line.text}`
        : "",
  );

const chordsOf = (lines: ChordLine[]) =>
  lines.flatMap((line) => (line.kind === "pairs" ? line.segments.map((s) => s.chord) : []));

const lettersOf = (lines: ChordLine[]) =>
  lines.flatMap((line) => (line.kind === "pairs" ? line.segments.map((s) => s.text) : [])).join("");

describe("parseChordSheet", () => {
  it("lê um ChordPro com acordes", () => {
    expect(parseChordSheet(SHEET)).not.toBeNull();
  });

  it("devolve null (texto puro) quando o ChordPro é inválido", () => {
    expect(parseChordSheet("[C")).toBeNull();
    expect(parseChordSheet("[C]Se fue\n{comment: sem fechar")).toBeNull();
    expect(parseChordSheet("}{")).toBeNull();
  });

  it("devolve null quando o texto não tem nenhum acorde", () => {
    expect(parseChordSheet("só a letra\nsem acordes")).toBeNull();
    expect(parseChordSheet("[]vazio")).toBeNull();
    expect(parseChordSheet("")).toBeNull();
  });

  it("não deixa o tamanho máximo virar um problema", () => {
    const big = "[Am]la ".repeat(10_000 / 7);
    expect(big.length).toBeLessThanOrEqual(10_000);
    expect(parseChordSheet(big)).not.toBeNull();
  });
});

describe("chordLines", () => {
  it("põe cada acorde sobre o trecho de letra que vem depois dele", () => {
    const lines = flat(chordLines(sheet(), 0));
    expect(lines).toContain("# Verso 1");
    const verse = lines.filter((l) => l.includes("|"));
    expect(verse[0]).toMatch(/^C\|Se /);
    expect(verse[0]).toMatch(/,G\|lluvia$/);
    expect(verse[1]).toMatch(/^Am\|por /);
    expect(verse[1]).toMatch(/,F\|tana$/);
  });

  it("junta de volta as letras como foram escritas, sem os colchetes", () => {
    const lines = chordLines(sheet(), 0);
    expect(lettersOf(lines)).toBe("Se fue la lluviapor la ventanasolo texto");
    expect(lettersOf(lines)).not.toContain("[");
  });

  it("não mostra a diretiva de título", () => {
    expect(flat(chordLines(sheet(), 0)).some((l) => l.includes("title"))).toBe(false);
  });

  it("mantém a linha em branco e a linha só de letra", () => {
    const lines = chordLines(sheet(), 0);
    expect(lines.some((l) => l.kind === "blank")).toBe(true);
    expect(lines.at(-1)).toEqual({ kind: "pairs", segments: [{ chord: "", text: "solo texto" }] });
  });

  it("transpõe todos os acordes e deixa a letra intacta", () => {
    const original = chordLines(sheet(), 0);
    const up2 = chordLines(sheet(), 2);
    expect(chordsOf(up2).filter(Boolean)).toEqual(["D", "A", "Bm", "G"]);
    expect(lettersOf(up2)).toBe(lettersOf(original));
  });

  it("transpõe para baixo", () => {
    expect(chordsOf(chordLines(sheet(), -2)).filter(Boolean)).toEqual(["Bb", "F", "Gm", "Eb"]);
  });

  it("escreve a nota certa onde a biblioteca deixaria Fb e B#", () => {
    const flats = parseChordSheet("[Bb]a [A#]b")!;
    expect(chordsOf(chordLines(flats, -6))).toEqual(["E", "E"]);
    expect(chordsOf(chordLines(flats, 2))).toEqual(["C", "C"]);
  });

  it("volta ao mesmo acorde dando a volta na escala (+6 e −6 caem na mesma nota)", () => {
    const one = parseChordSheet("[C]a [Em]b")!;
    expect(chordsOf(chordLines(one, 6))[0]).toBe("F#");
    expect(chordsOf(chordLines(one, -6))[0]).toBe("Gb");
  });

  it("mantém o sufixo do acorde como o autor escreveu e transpõe o baixo", () => {
    const suffix = parseChordSheet("[Cmaj7]a [C/E]b [Am7]c [Dsus4]d")!;
    expect(chordsOf(chordLines(suffix, 2))).toEqual(["Dmaj7", "D/F#", "Bm7", "Esus4"]);
  });

  it("transpõe acordes em solfejo", () => {
    expect(chordsOf(chordLines(parseChordSheet("[Do]a [Sol7]b")!, 2))).toEqual(["Re", "La7"]);
  });

  it("o que não é acorde de nota fica como foi escrito, em qualquer transposição", () => {
    const odd = parseChordSheet("[N.C.]foo [C]bar [Xyz]baz [1]qux")!;
    for (const n of [0, 3, -4]) {
      const chords = chordsOf(chordLines(odd, n));
      expect(chords).toContain("N.C.");
      expect(chords).toContain("Xyz");
      expect(chords).toContain("1");
    }
  });

  it("transpor não muda a cifra lida: voltar a 0 devolve o original", () => {
    const s = sheet();
    const before = flat(chordLines(s, 0));
    chordLines(s, 5);
    chordLines(s, -3);
    expect(flat(chordLines(s, 0))).toEqual(before);
  });

  it("fora do intervalo vale o limite", () => {
    const s = sheet();
    expect(chordLines(s, 40)).toEqual(chordLines(s, 6));
    expect(chordLines(s, -40)).toEqual(chordLines(s, -6));
    expect(chordLines(s, Number.NaN)).toEqual(chordLines(s, 0));
  });

  it("um acorde sem letra (intro) continua aparecendo", () => {
    const intro = parseChordSheet("[C] [G]\n[Am]fim")!;
    expect(chordsOf(chordLines(intro, 0)).filter(Boolean)).toEqual(["C", "G", "Am"]);
  });
});

describe("signedSemitones", () => {
  it("mostra o sinal, com menos de verdade, e 0 sem sinal", () => {
    expect(signedSemitones(3)).toBe("+3");
    expect(signedSemitones(-4)).toBe("\u22124");
    expect(signedSemitones(0)).toBe("0");
  });
});

describe("clampSemitones", () => {
  it("corta em −6 e +6 e trata o que não é número como 0", () => {
    expect(clampSemitones(7)).toBe(6);
    expect(clampSemitones(-7)).toBe(-6);
    expect(clampSemitones(2.9)).toBe(2);
    expect(clampSemitones(Number.NaN)).toBe(0);
  });
});
