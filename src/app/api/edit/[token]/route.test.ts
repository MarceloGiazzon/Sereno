import { beforeEach, describe, expect, it, vi } from "vitest";

const { wakeAfterChange, updatePlaylist } = vi.hoisted(() => ({
  wakeAfterChange: vi.fn(),
  updatePlaylist: vi.fn(),
}));
vi.mock("@/server/jobs/wake", () => ({ wakeAfterChange: () => wakeAfterChange() }));
vi.mock("@/server/env", () => ({ env: () => ({ ALLOW_SHORT_DAYS: false }) }));
vi.mock("@/server/clock", () => ({ getNow: () => new Date("2026-12-01T12:00:00Z") }));
vi.mock("@/server/services/editor", () => ({
  updatePlaylist: (...args: unknown[]) => updatePlaylist(...args),
  getEditor: vi.fn(),
  deletePlaylist: vi.fn(),
}));

vi.mock("@/server/http/editor-key", () => ({
  editorKeyFrom: async (segment: string) => ({ kind: "token", token: segment, userId: null }),
}));

import { PATCH } from "./route";

const patch = (body: unknown) =>
  PATCH(
    new Request("http://127.0.0.1:3000/api/edit/tok", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ token: "tok" }) },
  );

describe("PATCH /api/edit/:token e o despertar dos avisos", () => {
  beforeEach(() => {
    wakeAfterChange.mockReset();
    updatePlaylist.mockReset().mockResolvedValue({ ok: true });
  });

  it("o salvamento automático do título não acorda a fila", async () => {
    expect((await patch({ title: "Advento" })).status).toBe(200);
    expect(updatePlaylist).toHaveBeenCalledOnce();
    expect(wakeAfterChange).not.toHaveBeenCalled();
  });

  it("mudar o horário de liberação replaneja o próximo aviso", async () => {
    expect((await patch({ releaseTime: "07:30" })).status).toBe(200);
    expect(wakeAfterChange).toHaveBeenCalledOnce();
  });
});
