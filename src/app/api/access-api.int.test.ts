import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { resetEnvForTests } from "@/server/env";
import * as invitesRepo from "@/server/repos/invites";
import * as usersRepo from "@/server/repos/users";
import { hashToken, newToken } from "@/server/security/tokens";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { GET as getIcs } from "@/app/p/[slug]/calendario.ics/route";
import { GET as getFeed } from "@/app/p/[slug]/feed.xml/route";
import { GET as getPlaylist } from "./p/[slug]/route";
import { DELETE as deletePush, POST as postPush } from "./p/[slug]/push/route";
import { POST as postStart } from "./p/[slug]/start/route";
import { GET as getNote } from "./p/[slug]/tracks/[position]/note/route";
import { POST as postReply } from "./p/[slug]/tracks/[position]/reply/route";
import { POST as postReport } from "./reports/route";

// Cada rota do ouvinte diante de uma playlist só para convidados (T127, 12 · 8.6), com os cookies de verdade: o da
// sessão e o `sereno_i_<slug>` do aparelho.

const BASE = "http://127.0.0.1:3000";
const NOW = at(T0 + DAY + 3_600_000);
const TITLE = "TITULO_PESSOAL_DA_PLAYLIST";

let nextIp = 0;
const freshIp = () => `10.80.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface Call {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
}

function request(method: string, path: string, call: Call = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": freshIp(),
    "x-sereno-now": NOW.toISOString(),
    ...call.headers,
  };
  if (call.cookie) headers.cookie = call.cookie;
  if (call.body !== undefined) headers["content-type"] = "application/json";
  return new Request(BASE + path, {
    method,
    headers,
    body: call.body === undefined ? undefined : JSON.stringify(call.body),
  });
}
const slugCtx = (slug: string) => ({ params: Promise.resolve({ slug }) });
const trackCtx = (slug: string, position: number) => ({
  params: Promise.resolve({ slug, position: String(position) }),
});

const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/portao-rota",
  expirationTime: null,
  keys: {
    p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"),
    auth: Buffer.alloc(16, 9).toString("base64url"),
  },
};

/** Cada rota, chamada com os cookies dados. */
function surfaces(slug: string, call: Call) {
  return {
    page: () => getPlaylist(request("GET", `/api/p/${slug}`, call), slugCtx(slug)),
    note: () => getNote(request("GET", `/api/p/${slug}/tracks/3/note`, call), trackCtx(slug, 3)),
    start: () => postStart(request("POST", `/api/p/${slug}/start`, call), slugCtx(slug)),
    subscribe: () =>
      postPush(
        request("POST", `/api/p/${slug}/push`, { ...call, body: subscription }),
        slugCtx(slug),
      ),
    unsubscribe: () =>
      deletePush(
        request("DELETE", `/api/p/${slug}/push`, {
          ...call,
          body: { endpoint: subscription.endpoint },
        }),
        slugCtx(slug),
      ),
    reply: () =>
      postReply(
        request("POST", `/api/p/${slug}/tracks/1/reply`, { ...call, body: { body: "oi" } }),
        trackCtx(slug, 1),
      ),
    report: () =>
      postReport(request("POST", "/api/reports", { ...call, body: { slug, reason: "spam" } })),
    ics: () => getIcs(request("GET", `/p/${slug}/calendario.ics`, call), slugCtx(slug)),
    feed: () => getFeed(request("GET", `/p/${slug}/feed.xml`, call), slugCtx(slug)),
  };
}

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function setup(over: Parameters<typeof seedPlaylist>[0] = {}) {
  const playlist = await seedPlaylist(
    {
      audience: "invite",
      title: TITLE,
      description: "DESCRICAO_PESSOAL",
      creatorName: "CRIADOR_PESSOAL",
      repliesEnabled: true,
      calendarMode: "per_listener",
      ...over,
    },
    5,
  );
  const deviceToken = newToken();
  await invitesRepo.insert(db, {
    playlistId: playlist.id,
    code: newToken(),
    status: "claimed",
    claimedAt: NOW,
    claimTokenHash: hashToken(deviceToken),
  });
  const guest = await usersRepo.insert(db, { email: "convidada@exemplo.com", displayName: "C" });
  await invitesRepo.insert(db, {
    playlistId: playlist.id,
    code: newToken(),
    status: "claimed",
    claimedAt: NOW,
    claimedUserId: guest.id,
  });
  const stranger = await usersRepo.insert(db, { email: "intrusa@exemplo.com", displayName: "I" });
  return {
    playlist,
    deviceCookie: `sereno_i_${playlist.slug}=${deviceToken}`,
    guestCookie: `sereno_session=${await createSession(db, guest.id, NOW)}`,
    strangerCookie: `sereno_session=${await createSession(db, stranger.id, NOW)}`,
  };
}

describe("sem acesso: cada rota nega e não entrega nada", () => {
  it("API da playlist, nota, começar, avisos, resposta e denúncia: 403 ACCESS_REQUIRED; .ics e feed: 404", async () => {
    const { playlist, strangerCookie } = await setup();
    const forbidden = [
      "page",
      "note",
      "start",
      "subscribe",
      "unsubscribe",
      "reply",
      "report",
    ] as const;
    for (const cookie of [undefined, strangerCookie]) {
      const all = surfaces(playlist.slug, { cookie });
      for (const name of forbidden) {
        const response = await all[name]();
        expect(response.status, `${name} ${cookie ? "com outra conta" : "sem cookie"}`).toBe(403);
        const text = await response.text();
        expect(JSON.parse(text)).toMatchObject({ error: { code: "ACCESS_REQUIRED" } });
        expect(response.headers.get("cache-control")).toContain("no-store");
        for (const secret of [TITLE, "DESCRICAO_PESSOAL", "CRIADOR_PESSOAL", "SEGREDO_"]) {
          expect(text, name).not.toContain(secret);
        }
      }
      for (const name of ["ics", "feed"] as const) {
        const response = await all[name]();
        expect(response.status, name).toBe(404);
        const text = await response.text();
        expect(text, name).not.toContain(TITLE);
        expect(text, name).not.toContain("SEGREDO_");
      }
    }
  });

  it("o cookie de outra playlist, um token inventado ou com a forma errada não abrem nada", async () => {
    const { playlist } = await setup();
    const other = await seedPlaylist({ audience: "invite" });
    const otherToken = newToken();
    await invitesRepo.insert(db, {
      playlistId: other.id,
      code: newToken(),
      status: "claimed",
      claimedAt: NOW,
      claimTokenHash: hashToken(otherToken),
    });
    for (const cookie of [
      `sereno_i_${playlist.slug}=${otherToken}`, // o token de outra playlist, no cookie desta
      `sereno_i_${other.slug}=${otherToken}`, // o cookie de outra playlist
      `sereno_i_${playlist.slug}=${newToken()}`, // um token que ninguém resgatou
      `sereno_i_${playlist.slug}=curto`,
      `sereno_i_${playlist.slug}=${"x".repeat(200)}`,
      `sereno_session=${newToken()}`, // uma sessão que não existe
    ]) {
      const response = await surfaces(playlist.slug, { cookie }).page();
      expect(response.status, cookie.slice(0, 40)).toBe(403);
    }
  });

  it("convite pendente ou revogado não abre", async () => {
    const playlist = await seedPlaylist({ audience: "invite" });
    for (const status of ["pending", "revoked"] as const) {
      const token = newToken();
      await invitesRepo.insert(db, {
        playlistId: playlist.id,
        code: newToken(),
        status,
        claimTokenHash: hashToken(token),
      });
      const response = await surfaces(playlist.slug, {
        cookie: `sereno_i_${playlist.slug}=${token}`,
      }).page();
      expect(response.status, status).toBe(403);
    }
  });
});

describe("com acesso: pelo aparelho ou pela conta", () => {
  it("as rotas respondem como numa playlist para quem tiver o link", async () => {
    const { playlist, deviceCookie, guestCookie } = await setup({ calendarMode: "fixed" });
    for (const [name, cookie] of [
      ["aparelho", deviceCookie],
      ["conta", guestCookie],
    ] as const) {
      const all = surfaces(playlist.slug, { cookie });
      expect((await all.page()).status, `${name} page`).toBe(200);
      expect((await all.subscribe()).status, `${name} subscribe`).toBe(201);
      expect((await all.unsubscribe()).status, `${name} unsubscribe`).toBe(204);
      expect((await all.report()).status, `${name} report`).toBe(201);
      expect((await all.ics()).status, `${name} ics`).toBe(200);
    }
  });

  it("modo presente: com convite a pessoa começa; sem, não", async () => {
    const { playlist, deviceCookie, guestCookie } = await setup({ calendarMode: "per_listener" });
    expect((await surfaces(playlist.slug, {}).start()).status).toBe(403);
    for (const cookie of [deviceCookie, guestCookie]) {
      const all = surfaces(playlist.slug, { cookie });
      expect(((await (await all.page()).json()) as { kind: string }).kind).toBe("needs-start");
      const started = await all.start();
      expect(started.status).toBe(200);
      expect(started.headers.get("set-cookie")).toContain(`sereno_l_${playlist.slug}=`);
    }
  });

  it("calendário fixo: página com as faixas que já chegaram e a nota", async () => {
    const { playlist, deviceCookie } = await setup({ calendarMode: "fixed" });
    const all = surfaces(playlist.slug, { cookie: deviceCookie });
    const page = await all.page();
    expect(page.status).toBe(200);
    const view = await page.json();
    expect(view.kind).toBe("ready");
    expect(JSON.stringify(view)).toContain(TITLE);
    expect(JSON.stringify(view)).toContain("SEGREDO_TITULO_1");
    // O que ainda não chegou continua fechado, com convite ou sem.
    expect(JSON.stringify(view)).not.toContain("SEGREDO_TITULO_4");
    expect((await all.note()).status).toBe(200);
    expect((await all.reply()).status).toBe(201);
  });

  it("o feed continua 404 mesmo com convite: o leitor de feed não leva cookie (D15)", async () => {
    const { playlist, deviceCookie, guestCookie } = await setup({ calendarMode: "fixed" });
    for (const cookie of [deviceCookie, guestCookie]) {
      const response = await surfaces(playlist.slug, { cookie }).feed();
      expect(response.status).toBe(404);
    }
  });

  it("para quem tiver o link, nada muda: sem cookie, tudo abre", async () => {
    const open = await seedPlaylist({ calendarMode: "fixed" });
    const all = surfaces(open.slug, {});
    expect((await all.page()).status).toBe(200);
    expect((await all.note()).status).toBe(200);
    expect((await all.ics()).status).toBe(200);
    expect((await all.feed()).status).toBe(200);
  });
});
