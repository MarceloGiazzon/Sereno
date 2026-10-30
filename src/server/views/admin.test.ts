import { describe, expect, it } from "vitest";
import type { Playlist } from "../db/schema";
import { toAdminView } from "./admin";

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
