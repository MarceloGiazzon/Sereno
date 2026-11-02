import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postStart } from "@/app/api/p/[slug]/start/route";
import { resetEnvForTests } from "@/server/env";
import { DAY, T0, at, isReleased, noteBody, secrets, seedPlaylist } from "@/server/test/fixtures";
import { GET } from "./calendario.ics/route";

const BASE = "http://127.0.0.1:3000";

let nextIp = 0;
const freshIp = () => `10.2.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface CallInit {
  now?: Date;
  cookie?: string;
  headers?: Record<string, string>;
}

const headersOf = (init: CallInit) => ({
  "x-forwarded-for": freshIp(),
  ...(init.now ? { "x-sereno-now": init.now.toISOString() } : {}),
  ...(init.cookie ? { cookie: init.cookie } : {}),
  ...init.headers,
});

const calendar = (slug: string, init: CallInit = {}) =>
  GET(new Request(`${BASE}/p/${slug}/calendario.ics`, { headers: headersOf(init) }), {
    params: Promise.resolve({ slug }),
  });

const start = (slug: string, now: Date) =>
  postStart(
    new Request(`${BASE}/api/p/${slug}/start`, { method: "POST", headers: headersOf({ now }) }),
    { params: Promise.resolve({ slug }) },
  );

/** O arquivo em linhas, já desdobradas (RFC 5545 §3.1: CRLF + espaço continua a linha anterior). */
const linesOf = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");

/** Os eventos como pares propriedade → valor, para conferir campo a campo. */
function eventsOf(ics: string) {
  const events: Record<string, string>[] = [];
  let current: Record<string, string> | null = null;
  let inAlarm = false;
  for (const line of linesOf(ics)) {
    if (line === "BEGIN:VEVENT") current = {};
    else if (line === "END:VEVENT" && current) {
      events.push(current);
      current = null;
    } else if (line === "BEGIN:VALARM") inAlarm = true;
    else if (line === "END:VALARM") inAlarm = false;
    else if (current && !inAlarm) {
      const i = line.indexOf(":");
      current[line.slice(0, i)] = line.slice(i + 1);
    }
  }
  return events;
}

const utc = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example");
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("GET /p/:slug/calendario.ics", () => {
  it("devolve o arquivo com os cabeçalhos certos e sem cache", async () => {
    const { slug } = await seedPlaylist();
    const response = await calendar(slug, { now: at(T0 + DAY + 3_600_000) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="sereno-${slug}.ics"`,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie, Accept-Language");

    const text = await response.text();
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text).not.toMatch(/[^\r]\n/); // só CRLF
  });

  it("um evento por faixa ainda não liberada, na hora da liberação, com alarme na hora", async () => {
    const { slug } = await seedPlaylist();
    // Faixas 1 e 2 já chegaram, a 3 está em revelação e a 4 e a 5 estão fechadas.
    const now = at(T0 + DAY + 3_600_000);
    const text = await (await calendar(slug, { now })).text();
    const events = eventsOf(text);

    expect(events.map((e) => e.UID)).toEqual([3, 4, 5].map((n) => `${slug}-${n}@sereno`));
    expect(events.map((e) => e.DTSTART)).toEqual([3, 4, 5].map((n) => utc(T0 + (n - 1) * DAY)));
    expect(events.map((e) => e.SUMMARY)).toEqual(
      [3, 4, 5].map((n) => `Sereno · faixa ${n} de “Doze canções”`),
    );
    for (const event of events) {
      expect(event.DTSTAMP).toBe(utc(now.getTime()));
      expect(event.DURATION).toBe("PT15M");
      expect(event.DESCRIPTION).toBe(`Uma nova música chegou.\\nhttps://sereno.example/p/${slug}`);
      expect(event.URL).toBe(`https://sereno.example/p/${slug}`);
    }
    expect(text.match(/BEGIN:VALARM/g)).toHaveLength(3);
    expect(text.match(/TRIGGER:PT0S/g)).toHaveLength(3);
    expect(linesOf(text)).toContain("X-WR-CALNAME:Doze canções");
  });

  it("nada de faixa não liberada no arquivo, em vários instantes", async () => {
    const { slug, id } = await seedPlaylist();
    const forbidden = (n: number) => [
      ...secrets(n),
      noteBody(n),
      `yt${n}_AAAAAAA`,
      `TRACK_${n}`,
      id, // o id da playlist também não precisa sair
    ];
    for (const now of [
      at(T0 - 20 * DAY),
      at(T0 - 1),
      at(T0 + 5),
      at(T0 + DAY + 5),
      at(T0 + 2 * DAY - 1),
      at(T0 + 3 * DAY + 5),
    ]) {
      const text = await (await calendar(slug, { now })).text();
      // Nem as faixas fechadas nem as que já chegaram aparecem: o evento só diz "faixa N".
      for (let n = 1; n <= 5; n++) {
        for (const secret of forbidden(n)) {
          expect(text, `${now.toISOString()} faixa ${n} vazou ${secret}`).not.toContain(secret);
        }
      }
      const pending = [1, 2, 3, 4, 5].filter((n) => !isReleased(n, now)).length;
      expect(eventsOf(text), now.toISOString()).toHaveLength(pending);
    }
  });

  it("antes do início todas as faixas têm evento; depois da última, o calendário fica vazio mas válido", async () => {
    const { slug } = await seedPlaylist();
    const before = eventsOf(await (await calendar(slug, { now: at(T0 - 5 * DAY) })).text());
    expect(before).toHaveLength(5);

    const after = await (await calendar(slug, { now: at(T0 + 30 * DAY) })).text();
    expect(eventsOf(after)).toHaveLength(0);
    expect(linesOf(after)).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Sereno//Sereno//PT",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Doze canções",
      "END:VCALENDAR",
      "",
    ]);
  });

  it("o título da playlist com vírgula, ponto e vírgula e quebra de linha não vira outra propriedade", async () => {
    const { slug } = await seedPlaylist({ title: "A, B; C\r\nBEGIN:VALARM\nTRIGGER:-P1D" });
    const text = await (await calendar(slug, { now: at(T0 - DAY) })).text();
    const lines = linesOf(text);
    expect(lines.filter((line) => line === "BEGIN:VALARM")).toHaveLength(5);
    expect(lines.filter((line) => line.startsWith("TRIGGER"))).toEqual(
      Array(5).fill("TRIGGER:PT0S"),
    );
    expect(lines).toContain(String.raw`X-WR-CALNAME:A\, B\; C\nBEGIN:VALARM\nTRIGGER:-P1D`);
  });

  it("slug inexistente, em formato estranho ou de rascunho: 404; removida: 410", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    const removed = await seedPlaylist({ status: "removed" });
    for (const slug of ["nao-existe", "Maiuscula", "com espaco", "x".repeat(200), draft.slug]) {
      const response = await calendar(slug);
      expect(response.status, slug).toBe(404);
      expect(response.headers.get("content-type")).toContain("application/json");
    }
    const response = await calendar(removed.slug);
    expect(response.status).toBe(410);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  describe("epílogo (T77)", () => {
    const EPILOGO = "SEGREDO_EPILOGO obrigado por ouvir";
    const EPILOGUE_AT = T0 + 5 * DAY; // 5 faixas: o epílogo é a posição 6

    it("é mais um evento, no instante N+1, sem o texto dele", async () => {
      const { slug } = await seedPlaylist({ epilogue: EPILOGO });
      const text = await (await calendar(slug, { now: at(T0 + 3 * DAY + 5) })).text();
      const events = eventsOf(text);
      expect(events.map((e) => e.UID)).toEqual([`${slug}-5@sereno`, `${slug}-epilogo@sereno`]);
      expect(events[1]).toMatchObject({
        DTSTART: utc(EPILOGUE_AT),
        SUMMARY: "Sereno · epílogo de “Doze canções”",
        DESCRIPTION: `Um último bilhete chegou.\\nhttps://sereno.example/p/${slug}`,
      });
      expect(text).not.toContain("SEGREDO_EPILOGO");
    });

    it("depois que chegou, sai do calendário; sem epílogo, nada muda", async () => {
      const { slug } = await seedPlaylist({ epilogue: EPILOGO });
      expect(
        eventsOf(await (await calendar(slug, { now: at(EPILOGUE_AT - 1) })).text()),
      ).toHaveLength(1);
      expect(eventsOf(await (await calendar(slug, { now: at(EPILOGUE_AT) })).text())).toHaveLength(
        0,
      );
      const plain = await seedPlaylist();
      const events = eventsOf(
        await (await calendar(plain.slug, { now: at(T0 + 3 * DAY + 5) })).text(),
      );
      expect(events.map((e) => e.UID)).toEqual([`${plain.slug}-5@sereno`]);
    });
  });

  describe("modo presente", () => {
    const present = { calendarMode: "per_listener", dayLengthSeconds: 86_400 } as const;
    const startedAt = at(T0 + 10 * DAY + 5 * 3_600_000);
    const cookieFrom = (response: Response) =>
      /^(sereno_l_[^=]+=[^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];

    it("sem o cookie: calendário vazio, só com o nome", async () => {
      const { slug } = await seedPlaylist(present);
      const response = await calendar(slug, { now: startedAt });
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(eventsOf(text)).toHaveLength(0);
      expect(linesOf(text)).toContain("X-WR-CALNAME:Doze canções");
    });

    it("com o cookie: os horários contam a partir do início daquele ouvinte", async () => {
      const { slug } = await seedPlaylist(present);
      const cookie = cookieFrom(await start(slug, startedAt));
      expect(cookie).toBeDefined();

      const text = await (await calendar(slug, { now: startedAt, cookie })).text();
      const events = eventsOf(text);
      // Faixa 1 chega no instante do início (já liberada); as outras, de dia em dia depois dele.
      expect(events.map((e) => e.UID)).toEqual([2, 3, 4, 5].map((n) => `${slug}-${n}@sereno`));
      expect(events.map((e) => e.DTSTART)).toEqual(
        [2, 3, 4, 5].map((n) => utc(startedAt.getTime() + (n - 1) * DAY)),
      );
    });

    it("cookie de outra playlist ou lixo no cookie: calendário vazio", async () => {
      const { slug } = await seedPlaylist(present);
      const other = await seedPlaylist(present);
      const otherCookie = cookieFrom(await start(other.slug, startedAt));
      const token = otherCookie!.split("=")[1];

      for (const cookie of [`sereno_l_${slug}=${token}`, `sereno_l_${slug}=lixo`]) {
        const text = await (await calendar(slug, { now: startedAt, cookie })).text();
        expect(eventsOf(text), cookie).toHaveLength(0);
      }
    });
  });
});
