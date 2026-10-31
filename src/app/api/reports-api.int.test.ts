import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { playlists, reports } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import { notifyReleases } from "@/server/jobs/notify-releases";
import * as pushRepo from "@/server/repos/push";
import * as reportsRepo from "@/server/repos/reports";
import { getListenerPage } from "@/server/services/listener";
import { ADMIN_REPORT_LIMIT, getAdminView } from "@/server/services/reports";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { POST as postAdmin } from "./admin/playlists/[id]/route";
import { POST as postReport } from "./reports/route";

const BASE = "http://127.0.0.1:3000";
const ADMIN = "token-de-moderacao-0123456789";
const UNKNOWN = "00000000-0000-4000-8000-000000000000";

let nextIp = 0;
const freshIp = () => `10.4.${Math.floor(nextIp / 250)}.${(nextIp++ % 250) + 1}`;

interface CallInit {
  ip?: string;
  headers?: Record<string, string>;
  now?: Date;
}

function request(path: string, init: CallInit & { body?: unknown } = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": init.ip ?? freshIp(),
    ...init.headers,
  };
  if (init.now) headers["x-sereno-now"] = init.now.toISOString();
  const raw =
    init.body === undefined
      ? undefined
      : typeof init.body === "string"
        ? init.body
        : JSON.stringify(init.body);
  if (raw !== undefined) headers["content-type"] = "application/json";
  return new Request(BASE + path, { method: "POST", headers, body: raw });
}

const report = (body: unknown, init: CallInit = {}) =>
  postReport(request("/api/reports", { ...init, body }));

const admin = (id: string, body: unknown, init: CallInit & { token?: string | null } = {}) => {
  const { token = ADMIN, ...rest } = init;
  return postAdmin(
    request(`/api/admin/playlists/${id}`, {
      ...rest,
      body,
      headers: { ...(token === null ? {} : { authorization: `Bearer ${token}` }), ...rest.headers },
    }),
    { params: Promise.resolve({ id }) },
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const data = async (response: Response) => (await response.json()) as Record<string, any>;
const rowsOf = (playlistId: string) =>
  db.select().from(reports).where(eq(reports.playlistId, playlistId));
const playlistRow = async (id: string) =>
  (await db.select().from(playlists).where(eq(playlists.id, id)))[0]!;

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("ADMIN_TOKEN", ADMIN);
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("POST /api/reports", () => {
  it("201: guarda o motivo e os detalhes (sem as pontas em branco) e não toca na playlist", async () => {
    const { slug, id } = await seedPlaylist();
    const response = await report({ slug, reason: "copyright", details: "  a letra da faixa 2  " });

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ ok: true });

    const [row] = await rowsOf(id);
    expect(row).toMatchObject({
      playlistId: id,
      reason: "copyright",
      details: "a letra da faixa 2",
    });
    expect(row!.resolvedAt).toBeNull();
    expect((await playlistRow(id)).status).toBe("published"); // denunciar não remove nada
  });

  it("detalhes ausentes, nulos ou só espaços ficam como nulos", async () => {
    const { slug, id } = await seedPlaylist();
    for (const details of [undefined, null, "", "  \n "]) {
      expect((await report({ slug, reason: "spam", details })).status).toBe(201);
    }
    const rows = await rowsOf(id);
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.details === null)).toBe(true);
  });

  it("os quatro motivos valem; os 500 caracteres de detalhes também", async () => {
    const { slug, id } = await seedPlaylist();
    for (const reason of ["copyright", "offensive", "spam", "other"]) {
      expect((await report({ slug, reason, details: "x".repeat(500) })).status).toBe(201);
    }
    expect((await rowsOf(id)).map((row) => row.reason).sort()).toEqual([
      "copyright",
      "offensive",
      "other",
      "spam",
    ]);
  });

  it("corpo fora do formato: 400 no formato único, sem gravar nada", async () => {
    const { slug, id } = await seedPlaylist();
    const cases: [string, unknown][] = [
      ["JSON quebrado", "{nao-e-json"],
      ["sem corpo", undefined],
      ["sem slug", { reason: "spam" }],
      ["sem motivo", { slug }],
      ["motivo inventado", { slug, reason: "odio" }],
      ["motivo em maiúsculas", { slug, reason: "SPAM" }],
      ["detalhes com 501 caracteres", { slug, reason: "spam", details: "x".repeat(501) }],
      ["detalhes que não são texto", { slug, reason: "spam", details: 7 }],
      ["detalhes com o caractere nulo", { slug, reason: "spam", details: "a\u0000b" }],
      ["campo a mais", { slug, reason: "spam", playlistId: UNKNOWN }],
      ["slug que não é texto", { slug: 7, reason: "spam" }],
      ["slug com 81 caracteres", { slug: "a".repeat(81), reason: "spam" }],
    ];
    for (const [label, body] of cases) {
      const response = await report(body);
      expect(response.status, label).toBe(400);
      expect((await data(response)).error.code, label).toBe("VALIDATION");
    }
    expect(await rowsOf(id)).toEqual([]);
  });

  it("slug que não existe, fora do formato ou de rascunho: 404 igual, sem gravar nada", async () => {
    const draft = await seedPlaylist({ status: "draft", publishedAt: null });
    for (const slug of [
      "nao-existe",
      "../etc/passwd",
      "MAIÚSCULAS",
      "a".repeat(80),
      "a\u0000b", // sem o isSlug iria ao Postgres, que recusa o NUL: seria um 500
      draft.slug,
    ]) {
      const response = await report({ slug, reason: "spam" });
      expect(response.status, slug).toBe(404);
      expect((await data(response)).error.code).toBe("NOT_FOUND");
    }
    expect(await rowsOf(draft.id)).toEqual([]);
  });

  it("playlist removida pela moderação: 410, sem gravar nada", async () => {
    const removed = await seedPlaylist({ status: "removed", removedAt: at(T0) });
    const response = await report({ slug: removed.slug, reason: "spam" });
    expect(response.status).toBe(410);
    expect((await data(response)).error.code).toBe("GONE");
    expect(await rowsOf(removed.id)).toEqual([]);
  });

  it("pedido que nasceu em outro site: 403, sem gravar nada", async () => {
    const { slug, id } = await seedPlaylist();
    const response = await report(
      { slug, reason: "spam" },
      { headers: { "sec-fetch-site": "cross-site" } },
    );
    expect(response.status).toBe(403);
    expect(await rowsOf(id)).toEqual([]);
    const sameSite = await report(
      { slug, reason: "spam" },
      { headers: { "sec-fetch-site": "same-origin" } },
    );
    expect(sameSite.status).toBe(201);
  });

  it("5 por hora por IP: a sexta dá 429 com Retry-After; outro IP não é afetado", async () => {
    const { slug, id } = await seedPlaylist();
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      expect((await report({ slug, reason: "spam" }, { ip })).status).toBe(201);
    }
    const blocked = await report({ slug, reason: "spam" }, { ip });
    expect(blocked.status).toBe(429);
    expect((await data(blocked)).error.code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await rowsOf(id)).toHaveLength(5);

    expect((await report({ slug, reason: "spam" })).status).toBe(201);
  });

  it("não precisa do ADMIN_TOKEN", async () => {
    vi.stubEnv("ADMIN_TOKEN", "");
    resetEnvForTests();
    const { slug } = await seedPlaylist();
    expect((await report({ slug, reason: "other" })).status).toBe(201);
  });
});

describe("POST /api/admin/playlists/:id: quem pode", () => {
  it("sem ADMIN_TOKEN na instância a rota não existe (404), mesmo com um Bearer", async () => {
    vi.stubEnv("ADMIN_TOKEN", "");
    resetEnvForTests();
    const { id } = await seedPlaylist();
    for (const token of [ADMIN, "qualquer-coisa", null]) {
      const response = await admin(id, { action: "remove" }, { token });
      expect(response.status).toBe(404);
    }
    expect((await playlistRow(id)).status).toBe("published");
  });

  it("token que falta ou não confere: 401, e a playlist não muda", async () => {
    const { id } = await seedPlaylist();
    const wrong: (string | null)[] = [
      null,
      "",
      "errado",
      ADMIN.slice(0, -1),
      `${ADMIN}x`,
      ADMIN.toUpperCase(),
      ` ${ADMIN}`,
    ];
    for (const token of wrong) {
      const response = await admin(id, { action: "remove" }, { token });
      expect(response.status, String(token)).toBe(401);
      expect((await data(response)).error.code).toBe("UNAUTHORIZED");
    }
    const basic = await postAdmin(
      request(`/api/admin/playlists/${id}`, {
        body: { action: "remove" },
        headers: { authorization: `Basic ${ADMIN}` },
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(basic.status).toBe(401);
    expect((await playlistRow(id)).status).toBe("published");
  });

  it("a autenticação vem antes de tudo: sem token, id inexistente, id inválido e corpo ruim dão o mesmo 401", async () => {
    for (const id of [UNKNOWN, "nao-e-uuid"]) {
      for (const body of [{ action: "remove" }, { action: "explodir" }, "{quebrado"]) {
        expect((await admin(id, body, { token: "errado" })).status).toBe(401);
      }
    }
  });

  it("pedido que nasceu em outro site: 403", async () => {
    const { id } = await seedPlaylist();
    const response = await admin(
      id,
      { action: "remove" },
      { headers: { "sec-fetch-site": "cross-site" } },
    );
    expect(response.status).toBe(403);
    expect((await playlistRow(id)).status).toBe("published");
  });
});

describe("POST /api/admin/playlists/:id: remover e restaurar", () => {
  it("remove: 200, grava a data, a página do ouvinte passa a dar 410 e nada vaza na resposta", async () => {
    const { id, slug } = await seedPlaylist();
    const now = at(T0 + DAY);
    const response = await admin(id, { action: "remove" }, { now });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await data(response)).toEqual({ ok: true, status: "removed" });
    const row = await playlistRow(id);
    expect(row.status).toBe("removed");
    expect(row.removedAt).toEqual(now);
    expect(await getListenerPage(slug, now)).toEqual({ kind: "gone" });
  });

  it("remover de novo não é erro e não muda a data da primeira remoção", async () => {
    const { id } = await seedPlaylist();
    await admin(id, { action: "remove" }, { now: at(T0) });
    const again = await admin(id, { action: "remove" }, { now: at(T0 + DAY) });
    expect(again.status).toBe(200);
    expect((await data(again)).status).toBe("removed");
    expect((await playlistRow(id)).removedAt).toEqual(at(T0));
  });

  it("restore: volta a ser publicada, sem data de remoção, e o ouvinte volta a ver", async () => {
    const { id, slug } = await seedPlaylist();
    await admin(id, { action: "remove" }, { now: at(T0) });
    const response = await admin(id, { action: "restore" }, { now: at(T0 + DAY) });

    expect(response.status).toBe(200);
    expect(await data(response)).toEqual({ ok: true, status: "published" });
    const row = await playlistRow(id);
    expect(row.status).toBe("published");
    expect(row.removedAt).toBeNull();
    expect(["gone", "not-found"]).not.toContain((await getListenerPage(slug, at(T0 + DAY))).kind);
  });

  it("restaurar uma publicada não muda nada", async () => {
    const { id } = await seedPlaylist();
    const before = await playlistRow(id);
    const response = await admin(id, { action: "restore" });
    expect(response.status).toBe(200);
    expect((await data(response)).status).toBe("published");
    expect(await playlistRow(id)).toEqual(before);
  });

  it("rascunho nunca fica público por aqui: remover e restaurar dão 409 e ele segue rascunho", async () => {
    const draft = await seedPlaylist({ status: "draft", publishedAt: null });
    const message = {
      remove: "Só uma playlist publicada pode ser removida.",
      restore: "Só uma playlist removida pode ser restaurada.",
    };
    for (const action of ["remove", "restore"] as const) {
      const response = await admin(draft.id, { action });
      expect(response.status, action).toBe(409);
      const { error } = await data(response);
      expect(error.code).toBe("LOCKED");
      expect(error.message, action).toBe(message[action]);
    }
    const row = await playlistRow(draft.id);
    expect(row.status).toBe("draft");
    expect(row.removedAt).toBeNull();
  });

  it("id fora do formato com corpo inválido: 404, o id vem antes do corpo", async () => {
    for (const body of [{ action: "explodir" }, "{quebrado", undefined]) {
      expect((await admin("nao-e-uuid", body)).status).toBe(404);
    }
  });

  it("id que não existe ou fora do formato: 404", async () => {
    for (const id of [UNKNOWN, "nao-e-uuid", "1".repeat(200)]) {
      const response = await admin(id, { action: "remove" });
      expect(response.status, id).toBe(404);
    }
  });

  it("uma playlist removida não recebe mais avisos; restaurada, volta a receber", async () => {
    const { id } = await seedPlaylist({ status: "published" });
    await pushRepo.upsert(db, {
      playlistId: id,
      listenerId: null,
      endpoint: "https://fcm.googleapis.com/fcm/send/moderacao",
      p256dh: "p",
      auth: "a",
      locale: "pt-BR",
      lastNotifiedPosition: 0,
    });
    const send = vi.fn().mockResolvedValue("sent");
    const now = at(T0 + 2 * DAY);

    await admin(id, { action: "remove" }, { now });
    expect(await notifyReleases(now, send)).toMatchObject({ sent: 0 });
    expect(send).not.toHaveBeenCalled();

    await admin(id, { action: "restore" }, { now });
    expect(await notifyReleases(now, send)).toMatchObject({ sent: 1 });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/admin/playlists/:id: corpo", () => {
  it("fora do formato: 400 e nada muda", async () => {
    const { id } = await seedPlaylist();
    const created = await report({ slug: (await playlistRow(id)).slug, reason: "spam" });
    expect(created.status).toBe(201);
    const reportId = (await rowsOf(id))[0]!.id;

    const cases: [string, unknown][] = [
      ["JSON quebrado", "{nao-e-json"],
      ["sem corpo", undefined],
      ["sem ação", {}],
      ["ação inventada", { action: "apagar" }],
      ["ação em maiúsculas", { action: "REMOVE" }],
      ["resolver sem a denúncia", { action: "resolve-report" }],
      ["denúncia que não é uuid", { action: "resolve-report", reportId: "1" }],
      ["remover com denúncia", { action: "remove", reportId }],
      ["restaurar com denúncia", { action: "restore", reportId }],
      ["campo a mais", { action: "remove", extra: true }],
    ];
    for (const [label, body] of cases) {
      const response = await admin(id, body);
      expect(response.status, label).toBe(400);
      expect((await data(response)).error.code, label).toBe("VALIDATION");
    }
    expect((await playlistRow(id)).status).toBe("published");
    expect((await rowsOf(id))[0]!.resolvedAt).toBeNull();
  });
});

describe("POST /api/admin/playlists/:id: resolver denúncia", () => {
  async function seedReports() {
    const a = await seedPlaylist();
    const b = await seedPlaylist();
    await reportsRepo.insert(db, { playlistId: a.id, reason: "copyright", details: "letra" });
    await reportsRepo.insert(db, { playlistId: b.id, reason: "spam", details: null });
    return { a, b, ra: (await rowsOf(a.id))[0]!, rb: (await rowsOf(b.id))[0]! };
  }

  it("resolve só a denúncia pedida, guarda a data e não mexe na playlist", async () => {
    const { a, ra, rb } = await seedReports();
    const response = await admin(
      a.id,
      { action: "resolve-report", reportId: ra.id },
      { now: at(T0) },
    );
    expect(response.status).toBe(200);
    expect(await data(response)).toEqual({ ok: true, status: "published" });
    expect((await rowsOf(a.id))[0]!.resolvedAt).toEqual(at(T0));
    expect(
      (await db.select().from(reports).where(eq(reports.id, rb.id)))[0]!.resolvedAt,
    ).toBeNull();
    expect((await playlistRow(a.id)).status).toBe("published");
  });

  it("resolver de novo não é erro e não muda a data", async () => {
    const { a, ra } = await seedReports();
    await admin(a.id, { action: "resolve-report", reportId: ra.id }, { now: at(T0) });
    const again = await admin(
      a.id,
      { action: "resolve-report", reportId: ra.id },
      { now: at(T0 + DAY) },
    );
    expect(again.status).toBe(200);
    expect((await rowsOf(a.id))[0]!.resolvedAt).toEqual(at(T0));
  });

  it("a denúncia de OUTRA playlist ou que não existe: 404, e nada é resolvido", async () => {
    const { a, ra, rb } = await seedReports();
    for (const reportId of [rb.id, UNKNOWN]) {
      const response = await admin(a.id, { action: "resolve-report", reportId });
      expect(response.status).toBe(404);
    }
    expect((await rowsOf(a.id))[0]!.resolvedAt).toBeNull();
    expect(
      (await db.select().from(reports).where(eq(reports.id, rb.id)))[0]!.resolvedAt,
    ).toBeNull();
    void ra;
  });

  it("numa playlist removida também resolve (e ela continua removida)", async () => {
    const { a, ra } = await seedReports();
    await admin(a.id, { action: "remove" });
    const response = await admin(a.id, { action: "resolve-report", reportId: ra.id });
    expect(response.status).toBe(200);
    expect((await data(response)).status).toBe("removed");
  });
});

describe("getAdminView", () => {
  it("sem denúncia nem remoção: tudo vazio", async () => {
    await seedPlaylist();
    expect(await getAdminView()).toEqual({
      openCount: 0,
      truncated: false,
      playlists: [],
      removed: [],
    });
  });

  it("agrupa as denúncias abertas por playlist, as mais antigas primeiro, e deixa as resolvidas de fora", async () => {
    const a = await seedPlaylist({ title: "Lista A" });
    const b = await seedPlaylist({ title: "Lista B" });
    const insert = (playlistId: string, reason: "spam" | "other", minutes: number) =>
      db.insert(reports).values({
        playlistId,
        reason,
        details: `d${minutes}`,
        createdAt: new Date(T0 + minutes * 60_000),
      });
    await insert(b.id, "spam", 1);
    await insert(a.id, "other", 2);
    await insert(b.id, "other", 3);
    await insert(a.id, "spam", 4);
    await db
      .update(reports)
      .set({ resolvedAt: at(T0) })
      .where(eq(reports.details, "d4"));

    const view = await getAdminView();
    expect(view.openCount).toBe(3);
    expect(view.truncated).toBe(false);
    expect(view.playlists.map((p) => [p.title, p.reports.map((r) => r.details)])).toEqual([
      ["Lista B", ["d1", "d3"]],
      ["Lista A", ["d2"]],
    ]);
    expect(view.playlists[0]).toMatchObject({ slug: b.slug, id: b.id, status: "published" });
    expect(view.playlists[0]!.reports[0]).toMatchObject({
      reason: "spam",
      createdAt: new Date(T0 + 60_000).toISOString(),
    });
  });

  it("lista as removidas mesmo sem denúncia aberta (para poder restaurar), a mais recente primeiro", async () => {
    const first = await seedPlaylist({ title: "Primeira", status: "removed", removedAt: at(T0) });
    const second = await seedPlaylist({
      title: "Segunda",
      status: "removed",
      removedAt: at(T0 + DAY),
    });
    await seedPlaylist({ title: "Publicada" });
    const view = await getAdminView();
    expect(view.removed.map((p) => p.title)).toEqual(["Segunda", "Primeira"]);
    expect(view.removed[0]).toEqual({
      id: second.id,
      slug: second.slug,
      title: "Segunda",
      removedAt: at(T0 + DAY).toISOString(),
    });
    expect(first.id).not.toBe(second.id);
  });

  it("uma removida com denúncia aberta aparece só entre as denúncias, e a sem denúncia só entre as removidas", async () => {
    const withReport = await seedPlaylist({
      title: "Com denúncia",
      status: "removed",
      removedAt: at(T0),
    });
    const without = await seedPlaylist({
      title: "Sem denúncia",
      status: "removed",
      removedAt: at(T0),
    });
    await reportsRepo.insert(db, { playlistId: withReport.id, reason: "spam", details: null });

    const view = await getAdminView();
    expect(view.playlists.map((p) => [p.id, p.status])).toEqual([[withReport.id, "removed"]]);
    expect(view.removed.map((p) => p.id)).toEqual([without.id]);
  });

  it(`carrega no máximo ${ADMIN_REPORT_LIMIT} denúncias e diz quantas há de verdade`, async () => {
    const { id } = await seedPlaylist();
    const total = ADMIN_REPORT_LIMIT + 5;
    await db.insert(reports).values(
      Array.from({ length: total }, (_, i) => ({
        playlistId: id,
        reason: "spam" as const,
        details: String(i),
        createdAt: new Date(T0 + i * 1000),
      })),
    );
    const view = await getAdminView();
    expect(view.openCount).toBe(total);
    expect(view.truncated).toBe(true);
    expect(view.playlists).toHaveLength(1);
    expect(view.playlists[0]!.reports).toHaveLength(ADMIN_REPORT_LIMIT);
    expect(view.playlists[0]!.reports[0]!.details).toBe("0"); // as mais antigas primeiro
  });
});
