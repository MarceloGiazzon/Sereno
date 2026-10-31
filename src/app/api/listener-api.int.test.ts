import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";
import { DAY, T0, at, isReleased, noteBody, secrets, seedPlaylist } from "@/server/test/fixtures";
import { GET as getHealth } from "./health/route";
import { GET as getPlaylist } from "./p/[slug]/route";
import { POST as postStart } from "./p/[slug]/start/route";
import { GET as getNote } from "./p/[slug]/tracks/[position]/note/route";

const BASE = "http://127.0.0.1:3000";
const present = { calendarMode: "per_listener" } as const;

let nextIp = 0;
/** Um IP diferente por pedido, para os limites por IP de um teste não atrapalharem os outros. */
const freshIp = () => `10.1.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface CallInit {
  now?: Date;
  cookie?: string;
  ip?: string;
  headers?: Record<string, string>;
}

function request(path: string, method: "GET" | "POST", init: CallInit = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": init.ip ?? freshIp(),
    ...init.headers,
  };
  if (init.now) headers["x-sereno-now"] = init.now.toISOString();
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(BASE + path, { method, headers });
}

const page = (slug: string, init?: CallInit) =>
  getPlaylist(request(`/api/p/${slug}`, "GET", init), { params: Promise.resolve({ slug }) });
const start = (slug: string, init?: CallInit) =>
  postStart(request(`/api/p/${slug}/start`, "POST", init), { params: Promise.resolve({ slug }) });
const note = (slug: string, position: string | number, init?: CallInit) =>
  getNote(request(`/api/p/${slug}/tracks/${position}/note`, "GET", init), {
    params: Promise.resolve({ slug, position: String(position) }),
  });

// O corpo é JSON dinâmico, lido de vários formatos: `any` aqui evita um cast por campo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;
const setCookie = (response: Response) => response.headers.get("set-cookie") ?? "";
const tokenFrom = (response: Response) => /^sereno_l_[^=]+=([^;]+)/.exec(setCookie(response))?.[1];

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("GET /api/health", () => {
  it("200 com ok, db e a versão do package.json, sem cache", async () => {
    const response = await getHealth();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ ok: true, db: true, version: "0.1.0" });
  });
});

describe("GET /api/p/:slug", () => {
  it("devolve a ListenerView, em JSON e sem cache", async () => {
    const { slug } = await seedPlaylist();
    const response = await page(slug, { now: at(T0 + DAY + 3_600_000) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const view = await data(response);
    expect(view.kind).toBe("ready");
    expect(view.tracks.map((t: { phase: string }) => t.phase)).toEqual([
      "released",
      "released",
      "revealing",
      "locked",
      "locked",
    ]);
  });

  it("nada de faixa não liberada no corpo, em vários instantes", async () => {
    const { slug } = await seedPlaylist();
    for (const now of [
      at(T0 - 20 * DAY),
      at(T0 - 1),
      at(T0 + DAY + 5),
      at(T0 + 2 * DAY - 1),
      at(T0 + 9 * DAY),
    ]) {
      const text = await (await page(slug, { now })).text();
      for (let n = 1; n <= 5; n++) {
        for (const secret of secrets(n)) {
          if (isReleased(n, now)) expect(text, `faixa ${n}`).toContain(secret);
          else
            expect(text, `${now.toISOString()} faixa ${n} vazou ${secret}`).not.toContain(secret);
        }
      }
    }
  });

  it("slug que não existe, rascunho e slug em formato estranho: 404 no formato único", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    for (const slug of [
      "nao-existe",
      draft.slug,
      "Maiuscula",
      "com espaco",
      "x".repeat(200),
      "a;b",
    ]) {
      const response = await page(slug);
      expect(response.status, slug).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await data(response)).toEqual({
        error: { code: "NOT_FOUND", message: "Não encontrado." },
      });
    }
  });

  it("removida: 410", async () => {
    const removed = await seedPlaylist({ status: "removed" });
    const response = await page(removed.slug);
    expect(response.status).toBe(410);
    expect((await data(response)).error.code).toBe("GONE");
  });

  describe("relógio de teste (x-sereno-now)", () => {
    it("com SERENO_TEST_CLOCK=1 o cabeçalho vale", async () => {
      const { slug } = await seedPlaylist();
      const view = await data(await page(slug, { now: at(T0 + 3 * DAY) }));
      expect(view.serverNow).toBe(at(T0 + 3 * DAY).toISOString());
    });

    it("sem SERENO_TEST_CLOCK o cabeçalho é ignorado", async () => {
      vi.stubEnv("SERENO_TEST_CLOCK", "0");
      resetEnvForTests();
      const { slug } = await seedPlaylist();
      const view = await data(await page(slug, { now: at(T0 + 3 * DAY) }));
      expect(Math.abs(Date.parse(view.serverNow) - Date.now())).toBeLessThan(10_000);
      const releasedByRealClock = [1, 2, 3, 4, 5].filter((n) => isReleased(n, new Date())).length;
      expect(view.playlist.releasedCount).toBe(releasedByRealClock);
    });

    it("em produção o cabeçalho é ignorado mesmo com SERENO_TEST_CLOCK=1", async () => {
      vi.stubEnv("NODE_ENV", "production");
      resetEnvForTests();
      const { slug } = await seedPlaylist();
      const view = await data(await page(slug, { now: at(T0 + 3 * DAY) }));
      expect(Math.abs(Date.parse(view.serverNow) - Date.now())).toBeLessThan(10_000);
    });

    it("um valor que não é data é ignorado", async () => {
      const { slug } = await seedPlaylist();
      const view = await data(await page(slug, { headers: { "x-sereno-now": "ontem" } }));
      expect(Math.abs(Date.parse(view.serverNow) - Date.now())).toBeLessThan(10_000);
    });
  });
});

describe("modo presente: POST /api/p/:slug/start", () => {
  it("sem cookie a página só pede para começar; depois do start, mostra as faixas", async () => {
    const { slug } = await seedPlaylist(present);
    const before = await data(await page(slug, { now: at(T0) }));
    expect(before.kind).toBe("needs-start");
    expect(JSON.stringify(before)).not.toContain("SEGREDO");

    const started = await start(slug, { now: at(T0 + 10 * DAY) });
    expect(started.status).toBe(200);
    expect(await data(started)).toEqual({ ok: true });
    const token = tokenFrom(started);
    expect(token).toMatch(/^[0-9a-zA-Z]{24}$/);

    const after = await data(
      await page(slug, { now: at(T0 + 10 * DAY + 3_600_000), cookie: `sereno_l_${slug}=${token}` }),
    );
    expect(after.kind).toBe("ready");
    expect(after.tracks.map((t: { phase: string }) => t.phase)).toEqual([
      "released",
      "revealing",
      "locked",
      "locked",
      "locked",
    ]);
  });

  it("o cookie: nome, HttpOnly, SameSite=Lax, Path=/, um ano; sem Secure em http", async () => {
    const { slug } = await seedPlaylist(present);
    const response = await start(slug);
    const cookie = setCookie(response);
    expect(cookie).toMatch(new RegExp(`^sereno_l_${slug}=[0-9a-zA-Z]{24}; `));
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=31536000");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("Secure");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("com PUBLIC_URL em https o cookie ganha Secure", async () => {
    vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
    resetEnvForTests();
    const { slug } = await seedPlaylist(present);
    expect(setCookie(await start(slug))).toMatch(/; Secure$/);
  });

  it("com um cookie válido não faz nada: sem novo cookie e sem novo ouvinte", async () => {
    const { slug } = await seedPlaylist(present);
    const first = await start(slug, { now: at(T0) });
    const cookie = `sereno_l_${slug}=${tokenFrom(first)}`;

    const second = await start(slug, { now: at(T0 + DAY), cookie });
    expect(second.status).toBe(200);
    expect(await data(second)).toEqual({ ok: true });
    expect(setCookie(second)).toBe("");

    // o início continua o primeiro: a faixa 2 só é liberada um dia depois dele
    const view = await data(await page(slug, { now: at(T0 + DAY - 1), cookie }));
    expect(view.tracks.map((t: { phase: string }) => t.phase).slice(0, 2)).toEqual([
      "released",
      "revealing",
    ]);
  });

  it("calendário fixo: 400", async () => {
    const { slug } = await seedPlaylist();
    const response = await start(slug);
    expect(response.status).toBe(400);
    expect((await data(response)).error.code).toBe("VALIDATION");
    expect(setCookie(response)).toBe("");
  });

  it("slug inexistente ou em formato estranho: 404; removida: 410", async () => {
    const removed = await seedPlaylist({ ...present, status: "removed" });
    expect((await start("nao-existe")).status).toBe(404);
    expect((await start("Maiuscula")).status).toBe(404);
    expect((await start(removed.slug)).status).toBe(410);
  });

  it("pedido de outro site (Sec-Fetch-Site: cross-site): 403, sem criar ouvinte", async () => {
    const { slug } = await seedPlaylist(present);
    const response = await start(slug, { headers: { "sec-fetch-site": "cross-site" } });
    expect(response.status).toBe(403);
    expect((await data(response)).error.code).toBe("FORBIDDEN");
    expect(setCookie(response)).toBe("");
    // o mesmo pedido, vindo do próprio site, passa
    for (const site of ["same-origin", "same-site", "none"]) {
      expect((await start(slug, { headers: { "sec-fetch-site": site } })).status, site).toBe(200);
    }
  });

  it("a 31ª tentativa na mesma hora é 429 com Retry-After; outro IP continua passando", async () => {
    const { slug } = await seedPlaylist(present);
    const ip = "203.0.113.99";
    for (let i = 1; i <= 30; i++)
      expect((await start(slug, { ip })).status, `tentativa ${i}`).toBe(200);

    const blocked = await start(slug, { ip });
    expect(blocked.status).toBe(429);
    expect((await data(blocked)).error.code).toBe("RATE_LIMITED");
    const retryAfter = Number(blocked.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(3600);
    expect(blocked.headers.get("cache-control")).toBe("no-store");

    expect((await start(slug, { ip: "203.0.113.100" })).status).toBe(200);
  });
});

describe("GET /api/p/:slug/tracks/:position/note", () => {
  it("faixa trancada: só a hora em que a revelação começa", async () => {
    const { slug } = await seedPlaylist();
    const response = await note(slug, 5, { now: at(T0) });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({
      phase: "locked",
      revealStartAt: at(T0 + 3 * DAY).toISOString(),
    });
  });

  it("faixa em revelação: o payload, com max-age até o próximo passo e Vary: Cookie", async () => {
    const { slug } = await seedPlaylist();
    const now = at(T0 + 2 * DAY - 90_000); // faltam 90 s para a liberação da faixa 3
    const response = await note(slug, 3, { now });
    expect(response.status).toBe(200);
    const body = await data(response);
    expect(body.phase).toBe("revealing");
    expect(body.reveal.total).toBe(6);
    expect(response.headers.get("vary")).toBe("Cookie");

    const maxAge = Number(
      /^private, max-age=(\d+)$/.exec(response.headers.get("cache-control") ?? "")?.[1],
    );
    const untilNext = Math.ceil((Date.parse(body.reveal.nextChangeAt) - now.getTime()) / 1000);
    expect(maxAge).toBe(Math.min(300, Math.max(1, untilNext)));
    expect(maxAge).toBeLessThanOrEqual(300);
  });

  it("o max-age fica entre 1 e 300 s e nunca é `public`", async () => {
    const { slug } = await seedPlaylist();
    const maxAges: number[] = [];
    for (const now of [at(T0 + DAY + 10_000), at(T0 + 2 * DAY - 500), at(T0 + 2 * DAY - 90_000)]) {
      const header = (await note(slug, 3, { now })).headers.get("cache-control") ?? "";
      expect(header).not.toContain("public");
      maxAges.push(Number(/max-age=(\d+)/.exec(header)?.[1]));
    }
    for (const seconds of maxAges) {
      expect(seconds).toBeGreaterThanOrEqual(1);
      expect(seconds).toBeLessThanOrEqual(300);
    }
    expect(maxAges[1]).toBe(1); // faltam 500 ms: arredonda para 1 s
  });

  it("nunca devolve o texto original nem dados da música", async () => {
    const { slug } = await seedPlaylist();
    for (const [position, now] of [
      [1, at(T0 + 9 * DAY)],
      [3, at(T0 + 2 * DAY - 1)],
      [5, at(T0)],
    ] as const) {
      const text = await (await note(slug, position, { now })).text();
      for (const secret of secrets(position)) expect(text).not.toContain(secret);
      expect(text).not.toContain(noteBody(position));
    }
  });

  it("faixa liberada: o bilhete inteiro para assentar, sem nada da música e sem cache", async () => {
    const { slug } = await seedPlaylist();
    const response = await note(slug, 2, { now: at(T0 + 9 * DAY) });
    const body = await data(response);
    expect(body.phase).toBe("released");
    expect(body.reveal.tokens.map((token: { t: string }) => token.t).join(" ")).toBe(noteBody(2));
    const text = JSON.stringify(body);
    for (const secret of secrets(2).filter((value) => value !== noteBody(2))) {
      expect(text).not.toContain(secret);
    }
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each(["0", "6", "99", "abc", "-1", "1.5", "1e2", "0003x", "1000", ""])(
    "posição %j: 404",
    async (position) => {
      const { slug } = await seedPlaylist();
      const response = await note(slug, position, { now: at(T0 + 9 * DAY) });
      expect(response.status).toBe(404);
      expect((await data(response)).error.code).toBe("NOT_FOUND");
    },
  );

  it("rascunho: 404; removida: 410; slug inexistente: 404", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    const removed = await seedPlaylist({ status: "removed" });
    expect((await note(draft.slug, 1)).status).toBe(404);
    expect((await note(removed.slug, 1)).status).toBe(410);
    expect((await note("nao-existe", 1)).status).toBe(404);
  });

  it("modo presente: sem cookie é 404; com cookie vale o início do ouvinte", async () => {
    const { slug } = await seedPlaylist(present);
    expect((await note(slug, 1, { now: at(T0) })).status).toBe(404);

    const started = await start(slug, { now: at(T0 + 10 * DAY) });
    const cookie = `sereno_l_${slug}=${tokenFrom(started)}`;
    const now = at(T0 + 10 * DAY + 3_600_000);
    expect((await data(await note(slug, 1, { now, cookie }))).phase).toBe("released");
    expect((await data(await note(slug, 2, { now, cookie }))).phase).toBe("revealing");
    expect((await data(await note(slug, 3, { now, cookie }))).phase).toBe("locked");
  });
});
