import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postStart } from "@/app/api/p/[slug]/start/route";
import { resetEnvForTests } from "@/server/env";
import { DAY, T0, at, isReleased, noteBody, secrets, seedPlaylist } from "@/server/test/fixtures";
import { childrenNamed, parseXml } from "@/server/test/xml";
import { GET } from "./feed.xml/route";

const BASE = "http://127.0.0.1:3000";

let nextIp = 0;
const freshIp = () => `10.3.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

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

const feed = (slug: string, init: CallInit = {}) =>
  GET(new Request(`${BASE}/p/${slug}/feed.xml`, { headers: headersOf(init) }), {
    params: Promise.resolve({ slug }),
  });

const start = (slug: string, now: Date) =>
  postStart(
    new Request(`${BASE}/api/p/${slug}/start`, { method: "POST", headers: headersOf({ now }) }),
    { params: Promise.resolve({ slug }) },
  );

const entryIds = (xml: string) =>
  childrenNamed(parseXml(xml), "entry").map((e) => childrenNamed(e, "id")[0]!.text);

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example");
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("GET /p/:slug/feed.xml", () => {
  it("devolve o Atom com os cabeçalhos certos e cache até a próxima liberação", async () => {
    const { slug } = await seedPlaylist();
    // 10 min antes da faixa 3
    const response = await feed(slug, { now: at(T0 + 2 * DAY - 600_000) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/atom+xml; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=600");
    expect(response.headers.get("vary")).toBe("Accept-Language");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");

    const xml = await response.text();
    const root = parseXml(xml);
    expect(root.attrs.xmlns).toBe("http://www.w3.org/2005/Atom");
    expect(childrenNamed(root, "title")[0]!.text).toBe("Doze canções");
    const self = childrenNamed(root, "link").find((l) => l.attrs.rel === "self");
    expect(self?.attrs.href).toBe(`https://sereno.example/p/${slug}/feed.xml`);
    expect(entryIds(xml)).toEqual([2, 1].map((n) => `urn:sereno:${slug}:${n}`));
  });

  it("nada de faixa não liberada, em vários instantes", async () => {
    const { slug, id } = await seedPlaylist();
    for (const now of [
      at(T0 - 20 * DAY),
      at(T0 - 1),
      at(T0 + 5),
      at(T0 + DAY + 5),
      at(T0 + 2 * DAY - 1),
      at(T0 + 3 * DAY + 5),
    ]) {
      const xml = await (await feed(slug, { now })).text();
      expect(xml, now.toISOString()).not.toContain(id);
      for (let n = 1; n <= 5; n++) {
        if (isReleased(n, now)) {
          expect(xml).toContain(`SEGREDO_TITULO_${n}`);
          continue;
        }
        for (const secret of [...secrets(n), noteBody(n), `:${n}</id>`]) {
          expect(xml, `${now.toISOString()} faixa ${n} vazou ${secret}`).not.toContain(secret);
        }
      }
      const released = [1, 2, 3, 4, 5].filter((n) => isReleased(n, now)).length;
      expect(entryIds(xml), now.toISOString()).toHaveLength(released);
    }
  });

  it("depois da última faixa: todas as entradas e cache de 1 h", async () => {
    const { slug } = await seedPlaylist();
    const response = await feed(slug, { now: at(T0 + 30 * DAY) });
    expect(entryIds(await response.text())).toHaveLength(5);
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
  });

  it("os títulos das entradas seguem a língua do pedido", async () => {
    const { slug } = await seedPlaylist();
    const xml = await (
      await feed(slug, { now: at(T0 + 5), headers: { "accept-language": "en" } })
    ).text();
    expect(xml).toContain("<title>Track 01 · SEGREDO_TITULO_1 — SEGREDO_ARTISTA_1</title>");
  });

  it("a língua vem só do Accept-Language: o cookie sereno_locale não entra, para o cache não misturar (T105)", async () => {
    const { slug } = await seedPlaylist();
    const text = async (headers: Record<string, string>) =>
      (await (await feed(slug, { now: at(T0 + 5), headers })).text()).match(
        /<title>Faixa 01[^<]*|<title>Track 01[^<]*|<title>Pista 01[^<]*/,
      )?.[0];
    const pt = "<title>Faixa 01 · SEGREDO_TITULO_1 — SEGREDO_ARTISTA_1";
    // o cookie diz espanhol, o cabeçalho português: vale o cabeçalho
    expect(await text({ cookie: "sereno_locale=es", "accept-language": "pt-BR" })).toBe(pt);
    // sem cabeçalho, o cookie não decide: cai no padrão
    expect(await text({ cookie: "sereno_locale=en" })).toBe(pt);
    // só o cabeçalho em inglês: inglês
    expect(await text({ "accept-language": "en" })).toBe(
      "<title>Track 01 · SEGREDO_TITULO_1 — SEGREDO_ARTISTA_1",
    );
    const response = await feed(slug, {
      now: at(T0 + 5),
      headers: { cookie: "sereno_locale=es", "accept-language": "pt-BR" },
    });
    expect(response.headers.get("vary")).toBe("Accept-Language");
  });

  it("título com marcação e caracteres de controle continua XML válido", async () => {
    const { slug } = await seedPlaylist({ title: "A <b>&amp;</b> ]]> \u0001", description: null });
    const xml = await (await feed(slug, { now: at(T0 + 5) })).text();
    expect(childrenNamed(parseXml(xml), "title")[0]!.text).toBe("A <b>&amp;</b> ]]> ");
  });

  it("slug inexistente, em formato estranho ou de rascunho: 404; removida: 410", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    const removed = await seedPlaylist({ status: "removed" });
    for (const slug of ["nao-existe", "Maiuscula", "com espaco", "x".repeat(200), draft.slug]) {
      const response = await feed(slug);
      expect(response.status, slug).toBe(404);
      expect(response.headers.get("content-type")).toContain("application/json");
    }
    expect((await feed(removed.slug)).status).toBe(410);
  });

  describe("modo presente", () => {
    const present = { calendarMode: "per_listener", dayLengthSeconds: 86_400 } as const;
    const startedAt = at(T0 + 10 * DAY + 5 * 3_600_000);
    const cookieFrom = (response: Response) =>
      /^(sereno_l_[^=]+=[^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];

    it("o feed não lê o cookie: mesmo de quem começou, sai só o cabeçalho", async () => {
      const { slug } = await seedPlaylist(present);
      const cookie = cookieFrom(await start(slug, startedAt));
      expect(cookie).toBeDefined();
      for (const init of [{ now: startedAt }, { now: at(startedAt.getTime() + 3 * DAY), cookie }]) {
        const response = await feed(slug, init);
        expect(response.status).toBe(200);
        const xml = await response.text();
        expect(entryIds(xml)).toEqual([]);
        expect(xml).not.toContain("SEGREDO");
        expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
      }
    });
  });
});
