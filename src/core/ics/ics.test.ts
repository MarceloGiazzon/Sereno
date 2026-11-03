import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildIcs, escapeText, foldLine, type IcsEvent } from "./ics";

const NOW = new Date("2026-11-20T09:15:30.000Z");
const bytes = (s: string) => new TextEncoder().encode(s).length;
/** Desdobra as linhas (RFC 5545 §3.1): remove "CRLF + espaço". */
const unfold = (s: string) => s.replace(/\r\n /g, "");
/** As linhas lógicas do arquivo, sem o CRLF final. */
const logicalLines = (ics: string) => unfold(ics).split("\r\n").slice(0, -1);

const event = (position: number, over: Partial<IcsEvent> = {}): IcsEvent => ({
  uid: `abc-${position}@sereno`,
  start: new Date(Date.UTC(2026, 11, position, 11, 0, 0)),
  summary: "Sereno: a música de hoje chegou",
  description: "Abra a playlist para ouvir.",
  url: "https://sereno.example.com/p/doze-cancoes-k7qx9m2p",
  ...over,
});

describe("escapeText", () => {
  it("escapa vírgula, ponto e vírgula, barra invertida e quebra de linha", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });

  it("CRLF vira um único \\n", () => {
    expect(escapeText("um\r\ndois")).toBe("um\\ndois");
  });

  it("CR solto e os separadores de linha do Unicode também viram \\n", () => {
    for (const separator of ["\r", "\u0085", "\u2028", "\u2029"]) {
      expect(escapeText(`um${separator}dois`)).toBe("um\\ndois");
    }
  });

  it("remove caracteres de controle, mas mantém TAB", () => {
    expect(escapeText("a\u0000b\u0007c\u001bd\u007fe\tf")).toBe("abcde\tf");
  });

  it("não mexe em texto comum, nem em acentos e emojis", () => {
    expect(escapeText("Ação, coração 🎵")).toBe("Ação\\, coração 🎵");
  });
});

describe("foldLine", () => {
  it("linha curta fica como está", () => {
    expect(foldLine("SUMMARY:oi")).toBe("SUMMARY:oi");
  });

  it("75 octetos cabem; 76 dobram", () => {
    expect(foldLine("x".repeat(75))).toBe("x".repeat(75));
    expect(foldLine("x".repeat(76))).toBe(`${"x".repeat(75)}\r\n x`);
  });

  it("as linhas de continuação começam com um espaço e também têm no máximo 75 octetos", () => {
    const folded = foldLine("x".repeat(500)).split("\r\n");
    expect(folded.length).toBeGreaterThan(5);
    folded.slice(1).forEach((line) => expect(line.startsWith(" ")).toBe(true));
    folded.forEach((line) => expect(bytes(line)).toBeLessThanOrEqual(75));
  });

  it("não parte um caractere de vários octetos nem um emoji", () => {
    const line = `SUMMARY:${"ação🎵".repeat(60)}`;
    const folded = foldLine(line);
    expect(unfold(folded)).toBe(line);
    folded.split("\r\n").forEach((part) => expect(bytes(part)).toBeLessThanOrEqual(75));
  });
});

describe("buildIcs", () => {
  const ics = buildIcs("Doze canções", [event(1), event(2), event(3)], NOW);

  it("3 eventos têm 3 VEVENT e 3 VALARM", () => {
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(3);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(3);
    expect(ics.match(/END:VALARM/g)).toHaveLength(3);
  });

  it("as linhas terminam em CRLF e o arquivo também; não há LF nem CR soltos", () => {
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("cada linha tem no máximo 75 octetos UTF-8", () => {
    const long = buildIcs(
      "Título com acentos ção ã é ü " + "x".repeat(200),
      [event(1, { summary: "ção".repeat(100), description: "é".repeat(300) })],
      NOW,
    );
    for (const line of long.split("\r\n")) expect(bytes(line)).toBeLessThanOrEqual(75);
  });

  it("abre e fecha o calendário na ordem certa", () => {
    const lines = logicalLines(ics);
    expect(lines.slice(0, 6)).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Sereno//Sereno//PT",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Doze canções",
    ]);
    expect(lines.at(-1)).toBe("END:VCALENDAR");
  });

  it("DTSTART de 2026-12-01T11:00:00Z é 20261201T110000Z, e DTSTAMP vem do `now`", () => {
    expect(ics).toContain("DTSTART:20261201T110000Z\r\n");
    expect(ics).toContain("DTSTAMP:20261120T091530Z\r\n");
  });

  it("cada evento tem UID, duração de 15 min e alarme no horário", () => {
    const lines = logicalLines(ics);
    expect(lines).toContain("UID:abc-2@sereno");
    expect(lines.filter((l) => l === "DURATION:PT15M")).toHaveLength(3);
    expect(lines.filter((l) => l === "TRIGGER:PT0S")).toHaveLength(3);
    expect(lines.filter((l) => l === "ACTION:DISPLAY")).toHaveLength(3);
  });

  it("o alarme repete o resumo (DESCRIPTION é obrigatório no VALARM)", () => {
    const lines = logicalLines(buildIcs("x", [event(1)], NOW));
    const alarm = lines.slice(lines.indexOf("BEGIN:VALARM"));
    expect(alarm).toContain("DESCRIPTION:Sereno: a música de hoje chegou");
  });

  it("título com acentos e 200 caracteres: dobra e, ao desdobrar, volta ao original escapado", () => {
    const name = "Canções, de amor; ação ".repeat(9).slice(0, 200);
    expect(name).toHaveLength(200);
    const out = buildIcs(name, [], NOW);
    expect(out.split("\r\n").length).toBeGreaterThan(8); // dobrou
    expect(unfold(out)).toContain(`X-WR-CALNAME:${escapeText(name)}\r\n`);
  });

  it("sem eventos, ainda é um calendário válido", () => {
    expect(logicalLines(buildIcs("Vazio", [], NOW))).toHaveLength(7);
  });

  it("data inválida lança erro em vez de gerar lixo", () => {
    expect(() => buildIcs("x", [event(1, { start: new Date(Number.NaN) })], NOW)).toThrow();
  });
});

describe("buildIcs: injeção de propriedades", () => {
  const attack =
    "Oi\r\nBEGIN:VALARM\r\nACTION:EMAIL\r\nATTENDEE:mailto:vitima@example.com\r\nEND:VALARM";

  it("quebras de linha no texto não criam linhas novas", () => {
    for (const separator of ["\r\n", "\r", "\n", "\u0085", "\u2028", "\u2029"]) {
      const hostile = attack.replace(/\r\n/g, separator);
      const out = buildIcs(hostile, [event(1, { summary: hostile, description: hostile })], NOW);
      const lines = logicalLines(out);
      expect(
        lines.filter((l) => l.startsWith("ATTENDEE")),
        JSON.stringify(separator),
      ).toEqual([]);
      expect(lines.filter((l) => l === "ACTION:EMAIL")).toEqual([]);
      expect(lines.filter((l) => l === "BEGIN:VALARM")).toHaveLength(1);
    }
  });

  it("UID e URL com quebras de linha também não criam linhas novas", () => {
    const out = buildIcs(
      "x",
      [event(1, { uid: "a\r\nATTENDEE:mailto:x@y.z", url: "https://x.y/\r\nBEGIN:VALARM" })],
      NOW,
    );
    expect(logicalLines(out)).toHaveLength(6 + 14 + 1);
    expect(logicalLines(out).filter((l) => l.startsWith("ATTENDEE"))).toEqual([]);
  });

  it("propriedade: o número de linhas do arquivo não depende do texto recebido", () => {
    const text = fc.string({ unit: "binary", maxLength: 120 });
    fc.assert(
      fc.property(text, text, text, text, text, (name, summary, description, uid, url) => {
        const out = buildIcs(name, [event(1, { summary, description, uid, url })], NOW);
        // 6 de cabeçalho + 14 do evento + END:VCALENDAR
        expect(logicalLines(out)).toHaveLength(6 + 14 + 1);
        // nada de CR ou LF fora dos CRLF; e nenhuma linha passa de 75 octetos
        expect(out.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
        for (const line of out.split("\r\n")) expect(bytes(line)).toBeLessThanOrEqual(75);
      }),
      { numRuns: 500 },
    );
  }, 20_000);
});
