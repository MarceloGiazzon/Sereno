import { describe, expect, it } from "vitest";
import type { Playlist } from "../db/schema";
import type { NoticeHealth } from "../jobs/health";
import { NOTICE_LATE_MS, NOTICE_WAKE_GRACE_MS, toAdminNotices, toAdminView } from "./admin";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 0, minutes));

function playlist(n: number, over: Partial<Playlist> = {}): Playlist {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    slug: `lista-${n}`,
    editTokenHash: `HASH_SECRETO_${n}`,
    title: `Lista ${n}`,
    description: `DESCRICAO_${n}`,
    creatorName: `CRIADOR_${n}`,
    timezone: "UTC",
    releaseTime: "00:00",
    startDate: "2026-12-01",
    calendarMode: "fixed",
    dayLengthSeconds: 86_400,
    epilogue: null,
    repliesEnabled: false,
    theme: "sereno",
    ownerUserId: null,
    audience: "link",
    status: "published",
    publishedAt: at(0),
    removedAt: null,
    createdAt: at(0),
    updatedAt: at(0),
    ...over,
  };
}

const open = (id: string, p: Playlist, minutes: number, details: string | null = null) => ({
  id,
  reason: "spam" as const,
  details,
  createdAt: at(minutes),
  playlist: p,
});

describe("toAdminView", () => {
  it("sem nada: tudo vazio", () => {
    expect(toAdminView({ open: [], openCount: 0, removed: [] })).toEqual({
      openCount: 0,
      truncated: false,
      playlists: [],
      removed: [],
    });
  });

  it("agrupa por playlist na ordem da primeira denúncia, e as denúncias na ordem recebida", () => {
    const a = playlist(1);
    const b = playlist(2);
    const view = toAdminView({
      open: [open("r1", b, 1), open("r2", a, 2), open("r3", b, 3), open("r4", a, 4)],
      openCount: 4,
      removed: [],
    });
    expect(view.playlists.map((p) => [p.id, p.reports.map((r) => r.id)])).toEqual([
      [b.id, ["r1", "r3"]],
      [a.id, ["r2", "r4"]],
    ]);
    expect(view.playlists[0]).toMatchObject({
      slug: "lista-2",
      title: "Lista 2",
      status: "published",
    });
    expect(view.playlists[0]!.reports[0]).toEqual({
      id: "r1",
      reason: "spam",
      details: null,
      createdAt: at(1).toISOString(),
    });
  });

  it("nada que não seja da denúncia e do título/endereço da playlist chega à tela (nem o hash do token de edição)", () => {
    const removed = playlist(2, { status: "removed", removedAt: at(9) });
    const view = toAdminView({
      open: [open("r1", playlist(1), 1, "um detalhe")],
      openCount: 1,
      removed: [removed],
    });
    const json = JSON.stringify(view);
    for (const secret of ["HASH_SECRETO", "DESCRICAO_", "CRIADOR_", "editTokenHash", "startDate"]) {
      expect(json, secret).not.toContain(secret);
    }
    expect(Object.keys(view.playlists[0]!).sort()).toEqual([
      "id",
      "reports",
      "slug",
      "status",
      "title",
    ]);
    expect(Object.keys(view.removed[0]!).sort()).toEqual(["id", "removedAt", "slug", "title"]);
  });

  it("truncated: só quando há mais denúncias abertas do que as carregadas", () => {
    const p = playlist(1);
    expect(toAdminView({ open: [open("r1", p, 1)], openCount: 1, removed: [] }).truncated).toBe(
      false,
    );
    const cut = toAdminView({ open: [open("r1", p, 1)], openCount: 2, removed: [] });
    expect(cut.truncated).toBe(true);
    expect(cut.openCount).toBe(2);
  });

  it("removidas: a data em ISO e, sem data, nulo", () => {
    const view = toAdminView({
      open: [],
      openCount: 0,
      removed: [
        playlist(1, { status: "removed", removedAt: at(5) }),
        playlist(2, { status: "removed", removedAt: null }),
      ],
    });
    expect(view.removed.map((r) => r.removedAt)).toEqual([at(5).toISOString(), null]);
  });

  it("uma removida que já aparece com denúncia aberta não é repetida em 'removed'", () => {
    const shown = playlist(1, { status: "removed", removedAt: at(5) });
    const other = playlist(2, { status: "removed", removedAt: at(6) });
    const view = toAdminView({
      open: [open("r1", shown, 1)],
      openCount: 1,
      removed: [shown, other],
    });
    expect(view.playlists.map((p) => [p.id, p.status])).toEqual([[shown.id, "removed"]]);
    expect(view.removed.map((r) => r.id)).toEqual([other.id]);
  });

  it("a ordem das removidas é a recebida (o banco já a entrega da mais recente)", () => {
    const view = toAdminView({
      open: [],
      openCount: 0,
      removed: [playlist(2, { status: "removed" }), playlist(1, { status: "removed" })],
    });
    expect(view.removed.map((r) => r.slug)).toEqual(["lista-2", "lista-1"]);
  });
});

describe("toAdminNotices", () => {
  const DAY_MS = 86_400_000;
  const now = new Date("2026-12-10T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const run = (atIso: string, over: Partial<{ failed: number }> = {}) => ({
    at: atIso,
    due: 2,
    sent: 2,
    failed: 0,
    gone: 0,
    ...over,
  });
  const health = (over: Partial<NoticeHealth> = {}): NoticeHealth => ({
    runs: { cron: run(ago(60_000)) },
    nextWake: null,
    subscriptions: { total: 3, failing: 0 },
    ...over,
  });

  it("lista as execuções na ordem fixa das origens, campo a campo", () => {
    const view = toAdminNotices(
      health({
        runs: { interval: run(ago(1000)), wake: run(ago(5000)), cron: run(ago(9000)) },
        nextWake: { plannedAt: ago(1000), at: "2026-12-11T08:00:00.000Z", backend: "timer" },
      }),
      now,
    );
    expect(view).toEqual({
      status: "ok",
      subscriptions: 3,
      failing: 0,
      runs: [
        { source: "wake", ...run(ago(5000)) },
        { source: "cron", ...run(ago(9000)) },
        { source: "interval", ...run(ago(1000)) },
      ],
      // O nome do despertador não sai: não diz nada a quem modera.
      nextWake: { at: "2026-12-11T08:00:00.000Z", plannedAt: ago(1000) },
    });
  });

  it("sem assinaturas não há o que vigiar, mesmo sem execução nenhuma", () => {
    const view = toAdminNotices(health({ runs: {}, subscriptions: { total: 0, failing: 0 } }), now);
    expect(view.status).toBe("idle");
    expect(view.runs).toEqual([]);
  });

  it("com assinaturas e nenhuma execução registrada, está atrasado", () => {
    expect(toAdminNotices(health({ runs: {} }), now).status).toBe("late");
  });

  it("atrasado só depois de 26 h sem execução: vale a mais recente de todas as origens", () => {
    expect(toAdminNotices(health({ runs: { cron: run(ago(NOTICE_LATE_MS)) } }), now).status).toBe(
      "ok",
    );
    expect(
      toAdminNotices(health({ runs: { cron: run(ago(NOTICE_LATE_MS + 1)) } }), now).status,
    ).toBe("late");
    expect(
      toAdminNotices(
        health({ runs: { cron: run(ago(NOTICE_LATE_MS + 1)), wake: run(ago(1000)) } }),
        now,
      ).status,
    ).toBe("ok");
  });

  it("um despertar planejado que passou 15 min sem acontecer deixa atrasado", () => {
    const wake = (msAgo: number) => ({ plannedAt: ago(DAY_MS), at: ago(msAgo), backend: "queue" });
    expect(toAdminNotices(health({ nextWake: wake(NOTICE_WAKE_GRACE_MS) }), now).status).toBe("ok");
    expect(toAdminNotices(health({ nextWake: wake(NOTICE_WAKE_GRACE_MS + 1) }), now).status).toBe(
      "late",
    );
    // Nada a esperar não é atraso.
    const none = { plannedAt: ago(DAY_MS), at: null, backend: "queue" };
    expect(toAdminNotices(health({ nextWake: none }), now)).toMatchObject({
      status: "ok",
      nextWake: { at: null },
    });
  });

  it("com falha na última execução ou assinatura com falha pendente, tem falhas", () => {
    expect(
      toAdminNotices(health({ runs: { cron: run(ago(1000), { failed: 1 }) } }), now).status,
    ).toBe("failing");
    expect(toAdminNotices(health({ subscriptions: { total: 3, failing: 1 } }), now).status).toBe(
      "failing",
    );
    // Uma falha antiga, de uma origem que não rodou por último, já passou.
    expect(
      toAdminNotices(
        health({ runs: { cron: run(ago(9000), { failed: 1 }), wake: run(ago(1000)) } }),
        now,
      ).status,
    ).toBe("ok");
  });

  it("atrasado vale mais que falhas: o que importa primeiro é rodar", () => {
    expect(
      toAdminNotices(
        health({
          runs: { cron: run(ago(NOTICE_LATE_MS + 1), { failed: 1 }) },
          subscriptions: { total: 3, failing: 1 },
        }),
        now,
      ).status,
    ).toBe("late");
  });
});
