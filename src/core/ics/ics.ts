export interface IcsEvent {
  uid: string; // estável: `${playlistId}-${position}@sereno`
  start: Date;
  summary: string; // NUNCA o nome da música
  description: string;
  url: string;
}

const CRLF = "\r\n";

function utc(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, ""); // 20261201T110000Z
}

/** Tira os caracteres de controle (menos TAB, que o RFC 5545 permite em texto) e o DEL. */
function stripControls(s: string): string {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x20 || c === 0x09) && c !== 0x7f) out += ch;
  }
  return out;
}

export function escapeText(s: string): string {
  return stripControls(
    s
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      // CRLF, CR ou LF soltos e os separadores de linha do Unicode (NEL, LS, PS):
      // um parser tolerante trataria qualquer um deles como o fim da linha.
      .replace(/\r\n|[\r\n\u0085\u2028\u2029]/g, "\\n"),
  );
}

/** Dobra linhas em 75 octetos (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  let out = "";
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 75) {
      out += cur + CRLF + " ";
      cur = "";
      bytes = 1; // o espaço inicial conta
    }
    cur += ch;
    bytes += b;
  }
  return out + cur;
}

export function buildIcs(calendarName: string, events: IcsEvent[], now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sereno//Sereno//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${stripControls(e.uid)}`,
      `DTSTAMP:${utc(now)}`,
      `DTSTART:${utc(e.start)}`,
      "DURATION:PT15M",
      `SUMMARY:${escapeText(e.summary)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      `URL:${stripControls(e.url)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(e.summary)}`,
      "TRIGGER:PT0S",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}
