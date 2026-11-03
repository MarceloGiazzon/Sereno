import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { listeners, pushSubscriptions } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import { readNoticeHealth } from "@/server/jobs/health";
import { createWebPushSender, getVapidKeys } from "@/server/services/push";
import { startListener } from "@/server/services/listener";
import { DAY, T0, at, noteBody, secrets, seedPlaylist } from "@/server/test/fixtures";
import { GET as getCron } from "./cron/notify/route";
import { DELETE as deletePush, POST as postPush } from "./p/[slug]/push/route";
import { GET as getKey } from "./push/key/route";

// O `web-push` é trocado por um falso: só o envio, o resto (as chaves VAPID) é o de verdade.
const sendNotification = vi.hoisted(() => vi.fn());
vi.mock("web-push", async (importOriginal) => {
  const actual = await importOriginal<{ default: Record<string, unknown> }>();
  return { default: { ...actual.default, sendNotification } };
});

const BASE = "http://127.0.0.1:3000";
const HOUR = 3_600_000;
const SECRET = "segredo-do-agendador-0123456789";
const present = { calendarMode: "per_listener" } as const;

const p256dh = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");
const auth = Buffer.alloc(16, 9).toString("base64url");

let nextIp = 0;
const freshIp = () => `10.3.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;
let nextEndpoint = 0;
const freshEndpoint = () => `https://fcm.googleapis.com/fcm/send/api-${++nextEndpoint}`;
const body = (endpoint = freshEndpoint()) => ({
  endpoint,
  expirationTime: null,
  keys: { p256dh, auth },
});

interface CallInit {
  now?: Date;
  cookie?: string;
  ip?: string;
  headers?: Record<string, string>;
}

function request(path: string, method: string, init: CallInit & { body?: unknown } = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": init.ip ?? freshIp(),
    ...init.headers,
  };
  if (init.now) headers["x-sereno-now"] = init.now.toISOString();
  if (init.cookie) headers.cookie = init.cookie;
  const raw =
    init.body === undefined
      ? undefined
      : typeof init.body === "string"
        ? init.body
        : JSON.stringify(init.body);
  if (raw !== undefined) headers["content-type"] = "application/json";
  return new Request(BASE + path, { method, headers, body: raw });
}

const post = (slug: string, payload: unknown, init: CallInit = {}) =>
  postPush(request(`/api/p/${slug}/push`, "POST", { ...init, body: payload }), {
    params: Promise.resolve({ slug }),
  });
const del = (slug: string, payload: unknown, init: CallInit = {}) =>
  deletePush(request(`/api/p/${slug}/push`, "DELETE", { ...init, body: payload }), {
    params: Promise.resolve({ slug }),
  });
const cron = (init: CallInit = {}) => getCron(request("/api/cron/notify", "GET", init));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;
const rowOf = async (endpoint: string) =>
  (await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)))[0];

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example");
  vi.stubEnv("CRON_SECRET", SECRET);
  resetEnvForTests();
  sendNotification.mockReset().mockResolvedValue({ statusCode: 201 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("GET /api/push/key", () => {
  it("gera o par na primeira chamada e devolve sempre a mesma chave pública", async () => {
    const first = await getKey();
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("private, no-store");
    const { publicKey } = await data(first);
    expect(publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect((await data(await getKey())).publicKey).toBe(publicKey);
    expect(publicKey).toBe((await getVapidKeys()).publicKey);
  });

  it("nunca devolve a chave privada", async () => {
    const { privateKey } = await getVapidKeys();
    const text = await (await getKey()).text();
    expect(text).not.toContain(privateKey);
    expect(Object.keys(JSON.parse(text))).toEqual(["publicKey"]);
  });
});

describe("POST /api/p/:slug/push", () => {
  it("201, grava a assinatura a partir do que o navegador manda e conta só do que já chegou", async () => {
    const { slug, id } = await seedPlaylist();
    const payload = body();
    const response = await post(slug, payload, { now: at(T0 + DAY + HOUR) });
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ ok: true });

    expect(await rowOf(payload.endpoint)).toMatchObject({
      playlistId: id,
      listenerId: null,
      p256dh,
      auth,
      lastNotifiedPosition: 2,
    });
  });

  it("grava a língua da interface de quem assina: cookie, depois Accept-Language, senão português (D-015)", async () => {
    const { slug } = await seedPlaylist();
    const cases: [string, Record<string, string>, string][] = [
      ["cookie", { cookie: "sereno_locale=es" }, "es"],
      ["cookie vence o cabeçalho", { cookie: "sereno_locale=en", "accept-language": "es" }, "en"],
      ["Accept-Language", { "accept-language": "en-US,en;q=0.9" }, "en"],
      ["língua que o app não tem", { "accept-language": "ja" }, "pt-BR"],
      ["nada", {}, "pt-BR"],
    ];
    for (const [name, headers, expected] of cases) {
      const payload = body();
      expect((await post(slug, payload, { headers })).status, name).toBe(201);
      expect((await rowOf(payload.endpoint))!.locale, name).toBe(expected);
    }
  });

  it("o mesmo aparelho assina duas playlists: 201 nas duas e duas linhas (D-008)", async () => {
    const first = await seedPlaylist();
    const second = await seedPlaylist();
    const payload = body();
    expect((await post(first.slug, payload)).status).toBe(201);
    expect((await post(second.slug, payload)).status).toBe(201);
    const rows = await db.select().from(pushSubscriptions);
    expect(rows.map((r) => r.playlistId).sort()).toEqual([first.id, second.id].sort());
  });

  it("corpo fora do formato: 400 no formato único, sem gravar nada", async () => {
    const { slug } = await seedPlaylist();
    const cases: [string, unknown][] = [
      ["JSON quebrado", "{nao-e-json"],
      ["sem corpo", undefined],
      ["sem chaves", { endpoint: freshEndpoint() }],
      ["endpoint http", body("http://fcm.googleapis.com/fcm/send/abc")],
      ["endpoint de rede interna", body("https://127.0.0.1/fcm/send/abc")],
      ["endpoint de metadados da nuvem", body("https://169.254.169.254/latest/meta-data/")],
      ["endpoint de outro site", body("https://evil.example/fcm/send/abc")],
      ["p256dh curta", { ...body(), keys: { p256dh: "AAAA", auth } }],
      ["campo a mais nas chaves", { ...body(), keys: { p256dh, auth, extra: "x" } }],
    ];
    for (const [label, payload] of cases) {
      const response = await post(slug, payload);
      expect(response.status, label).toBe(400);
      expect((await data(response)).error.code, label).toBe("VALIDATION");
    }
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("slug inexistente, rascunho e formato estranho: 404; removida: 410", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    const removed = await seedPlaylist({ status: "removed" });
    for (const slug of ["nao-existe", draft.slug, "Maiuscula", "com espaco", "x".repeat(200)]) {
      expect((await post(slug, body())).status, slug).toBe(404);
    }
    const gone = await post(removed.slug, body());
    expect(gone.status).toBe(410);
    expect((await data(gone)).error.code).toBe("GONE");
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("pedido de outro site (Sec-Fetch-Site: cross-site): 403, sem gravar", async () => {
    const { slug } = await seedPlaylist();
    const response = await post(slug, body(), { headers: { "sec-fetch-site": "cross-site" } });
    expect(response.status).toBe(403);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
    for (const site of ["same-origin", "same-site", "none"]) {
      expect((await post(slug, body(), { headers: { "sec-fetch-site": site } })).status, site).toBe(
        201,
      );
    }
  });

  it("a 21ª assinatura na mesma hora é 429 com Retry-After; outro IP continua passando", async () => {
    const { slug } = await seedPlaylist();
    const ip = "203.0.113.77";
    for (let i = 1; i <= 20; i++)
      expect((await post(slug, body(), { ip })).status, `${i}`).toBe(201);

    const blocked = await post(slug, body(), { ip });
    expect(blocked.status).toBe(429);
    expect((await data(blocked)).error.code).toBe("RATE_LIMITED");
    const retryAfter = Number(blocked.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(3600);

    expect((await post(slug, body(), { ip: "203.0.113.78" })).status).toBe(201);
  });

  describe("modo presente", () => {
    it("sem o cookie do ouvinte: 400, sem gravar", async () => {
      const { slug } = await seedPlaylist(present);
      const response = await post(slug, body());
      expect(response.status).toBe(400);
      expect((await data(response)).error.code).toBe("VALIDATION");
      expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
    });

    it("com o cookie: 201 e a assinatura fica ligada ao ouvinte", async () => {
      const { slug } = await seedPlaylist(present);
      const started = await startListener(slug, at(T0));
      if (started.kind !== "started") throw new Error("deveria ter começado");
      const payload = body();

      const response = await post(slug, payload, {
        now: at(T0 + DAY + HOUR),
        cookie: `sereno_l_${slug}=${started.token}`,
      });
      expect(response.status).toBe(201);
      const [listener] = await db.select().from(listeners);
      expect(await rowOf(payload.endpoint)).toMatchObject({
        listenerId: listener!.id,
        lastNotifiedPosition: 2,
      });
    });
  });
});

describe("DELETE /api/p/:slug/push", () => {
  it("204 e a assinatura some", async () => {
    const { slug } = await seedPlaylist();
    const payload = body();
    await post(slug, payload);

    const response = await del(slug, { endpoint: payload.endpoint });
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await rowOf(payload.endpoint)).toBeUndefined();
    // De novo: continua 204.
    expect((await del(slug, { endpoint: payload.endpoint })).status).toBe(204);
  });

  it("cancelar uma playlist não tira o aparelho de outra que ele também assinou (D-008)", async () => {
    const first = await seedPlaylist();
    const second = await seedPlaylist();
    const payload = body();
    await post(first.slug, payload);
    await post(second.slug, payload);

    expect((await del(first.slug, { endpoint: payload.endpoint })).status).toBe(204);
    const left = await db.select().from(pushSubscriptions);
    expect(left.map((r) => r.playlistId)).toEqual([second.id]);
  });

  it("não apaga a assinatura de outra playlist", async () => {
    const mine = await seedPlaylist();
    const theirs = await seedPlaylist();
    const payload = body();
    await post(theirs.slug, payload);

    expect((await del(mine.slug, { endpoint: payload.endpoint })).status).toBe(204);
    expect(await rowOf(payload.endpoint)).toBeDefined();
  });

  it("corpo inválido: 400; slug inexistente ou rascunho: 404; outro site: 403", async () => {
    const { slug } = await seedPlaylist();
    const draft = await seedPlaylist({ status: "draft" });
    expect((await del(slug, {})).status).toBe(400);
    expect((await del(slug, { endpoint: "" })).status).toBe(400);
    expect((await del(slug, "{quebrado")).status).toBe(400);
    expect((await del("nao-existe", { endpoint: "x" })).status).toBe(404);
    expect((await del(draft.slug, { endpoint: "x" })).status).toBe(404);
    expect(
      (await del(slug, { endpoint: "x" }, { headers: { "sec-fetch-site": "cross-site" } })).status,
    ).toBe(403);
  });
});

describe("GET /api/cron/notify", () => {
  it("sem CRON_SECRET na instância: 404, mesmo com um Bearer", async () => {
    vi.stubEnv("CRON_SECRET", "");
    resetEnvForTests();
    const response = await cron({ headers: { authorization: `Bearer ${SECRET}` } });
    expect(response.status).toBe(404);
    expect((await data(response)).error.code).toBe("NOT_FOUND");
  });

  it("sem o cabeçalho, com segredo errado ou com outro esquema: 401", async () => {
    for (const authorization of [
      undefined,
      "",
      "Bearer ",
      "Bearer errado",
      `Bearer ${SECRET}x`,
      `Bearer ${SECRET.slice(0, -1)}`,
      `Basic ${SECRET}`,
      SECRET,
      `bearer ${SECRET}`,
    ]) {
      const response = await cron({
        headers: authorization === undefined ? {} : { authorization },
      });
      expect(response.status, String(authorization)).toBe(401);
      expect((await data(response)).error.code).toBe("UNAUTHORIZED");
    }
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("com o segredo certo roda o aviso: envia pelo web-push, responde as contagens e as registra", async () => {
    const { slug } = await seedPlaylist();
    const payload = body();
    await post(slug, payload, { now: at(T0 + HOUR) });

    const response = await cron({
      now: at(T0 + DAY + HOUR),
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ due: 1, sent: 1, failed: 0, gone: 0, skipped: 0 });
    // Fica no banco para o /admin (T65): os logs da Vercel duram 1 h.
    expect((await readNoticeHealth()).runs.cron).toEqual({
      at: at(T0 + DAY + HOUR).toISOString(),
      due: 1,
      sent: 1,
      failed: 0,
      gone: 0,
    });

    expect(sendNotification).toHaveBeenCalledOnce();
    const [subscription, text] = sendNotification.mock.calls[0]!;
    expect(subscription).toEqual({ endpoint: payload.endpoint, keys: { p256dh, auth } });
    expect(JSON.parse(text as string)).toEqual({
      title: "Uma nova música chegou",
      body: "Faixa 2 de “Doze canções”",
      url: `https://sereno.example/p/${slug}`,
      tag: slug,
    });
    expect((await rowOf(payload.endpoint))!.lastNotifiedPosition).toBe(2);

    // Chamar de novo, sem faixa nova, não repete.
    const again = await cron({
      now: at(T0 + DAY + 2 * HOUR),
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect(await data(again)).toEqual({ due: 0, sent: 0, failed: 0, gone: 0, skipped: 0 });
    expect((await readNoticeHealth()).runs.cron?.at).toBe(at(T0 + DAY + 2 * HOUR).toISOString());
    expect(sendNotification).toHaveBeenCalledOnce();
  });

  it("um 410 do serviço de push remove a assinatura (erro real do web-push)", async () => {
    const { slug } = await seedPlaylist();
    const payload = body();
    await post(slug, payload, { now: at(T0 + HOUR) });
    sendNotification.mockRejectedValue(Object.assign(new Error("Gone"), { statusCode: 410 }));

    const response = await cron({
      now: at(T0 + DAY + HOUR),
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect(await data(response)).toEqual({ due: 1, sent: 0, failed: 0, gone: 1, skipped: 0 });
    expect(await rowOf(payload.endpoint)).toBeUndefined();
  });
});

describe("createWebPushSender", () => {
  const target = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh, auth };
  const payload = { title: "t", body: "b", url: "https://sereno.example/p/x", tag: "x" };

  it("assina com o VAPID da instância, o subject do PUBLIC_URL e TTL e timeout limitados", async () => {
    const keys = await getVapidKeys();
    const send = await createWebPushSender();
    expect(await send(target, payload)).toBe("sent");

    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: target.endpoint, keys: { p256dh, auth } },
      JSON.stringify(payload),
      {
        vapidDetails: { subject: "https://sereno.example", ...keys },
        TTL: 86_400,
        timeout: 10_000,
        urgency: "normal",
      },
    );
  });

  it("com PUBLIC_URL em http (desenvolvimento) o subject vai em https, que o web-push exige", async () => {
    vi.stubEnv("PUBLIC_URL", "http://127.0.0.1:3000");
    resetEnvForTests();
    const send = await createWebPushSender();
    await send(target, payload);
    expect(sendNotification.mock.calls[0]![2].vapidDetails.subject).toBe("https://127.0.0.1:3000");
  });

  it("404 e 410 viram `gone`; qualquer outra falha, `failed`", async () => {
    const send = await createWebPushSender();
    const outcomes: [unknown, string][] = [
      [Object.assign(new Error("x"), { statusCode: 404 }), "gone"],
      [Object.assign(new Error("x"), { statusCode: 410 }), "gone"],
      [Object.assign(new Error("x"), { statusCode: 400 }), "failed"],
      [Object.assign(new Error("x"), { statusCode: 401 }), "failed"],
      [Object.assign(new Error("x"), { statusCode: 413 }), "failed"],
      [Object.assign(new Error("x"), { statusCode: 429 }), "failed"],
      [Object.assign(new Error("x"), { statusCode: 500 }), "failed"],
      [Object.assign(new Error("x"), { statusCode: "410" }), "failed"],
      [new Error("ETIMEDOUT"), "failed"],
      ["texto solto", "failed"],
    ];
    for (const [error, expected] of outcomes) {
      sendNotification.mockRejectedValueOnce(error);
      expect(await send(target, payload), String(error)).toBe(expected);
    }
  });

  it("o aviso de uma playlist não leva nada das faixas (de ponta a ponta, até o web-push)", async () => {
    const { slug } = await seedPlaylist();
    await post(slug, body(), { now: at(T0 - DAY) });
    for (let day = 0; day < 6; day++) {
      await cron({
        now: at(T0 + day * DAY + HOUR),
        headers: { authorization: `Bearer ${SECRET}` },
      });
    }
    expect(sendNotification.mock.calls.length).toBeGreaterThanOrEqual(5);
    const sent = JSON.stringify(sendNotification.mock.calls);
    for (let n = 1; n <= 5; n++) {
      for (const secret of [...secrets(n), noteBody(n), `yt${n}_AAAAAAA`]) {
        expect(sent, `vazou ${secret}`).not.toContain(secret);
      }
    }
  });
});
