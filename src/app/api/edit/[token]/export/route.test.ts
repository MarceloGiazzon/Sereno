import { beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "@/server/http/errors";

const { exportPlaylist } = vi.hoisted(() => ({ exportPlaylist: vi.fn() }));
vi.mock("@/server/services/export", () => ({
  exportPlaylist: (...args: unknown[]) => exportPlaylist(...args),
}));

vi.mock("@/server/clock", () => ({ getNow: () => new Date("2026-12-01T12:00:00Z") }));
vi.mock("@/server/http/editor-key", () => ({
  editorKeyFrom: async (segment: string) => ({ kind: "token", token: segment, userId: null }),
}));

import { GET } from "./route";

const get = (token = "tok") =>
  GET(new Request(`http://127.0.0.1:3000/api/edit/${token}/export`), {
    params: Promise.resolve({ token }),
  });

describe("GET /api/edit/:token/export", () => {
  beforeEach(() => {
    exportPlaylist.mockReset().mockResolvedValue({
      slug: "doze-cancoes-a1b2c3d4",
      file: { version: 1, title: "Doze canções", tracks: [] },
    });
  });

  it("baixa o arquivo com o nome do slug, sem cache e sem Referer", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(exportPlaylist).toHaveBeenCalledWith({ kind: "token", token: "tok", userId: null });
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="sereno-doze-cancoes-a1b2c3d4.json"',
    );
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("o corpo é o JSON indentado, para quem abrir o arquivo conseguir ler", async () => {
    const body = await (await get()).text();
    expect(JSON.parse(body)).toEqual({ version: 1, title: "Doze canções", tracks: [] });
    expect(body).toContain('\n  "title": "Doze canções"');
    expect(body.endsWith("}\n")).toBe(true);
  });

  it("token errado: 404 no formato de erro da API, sem anexo", async () => {
    exportPlaylist.mockRejectedValue(notFound());
    const response = await get("errado");
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Disposition")).toBeNull();
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});
