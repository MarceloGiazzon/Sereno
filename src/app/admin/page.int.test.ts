import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminScreen } from "@/components/admin/AdminScreen";
import { db } from "@/server/db/client";
import { reports } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import { seedPlaylist } from "@/server/test/fixtures";
import AdminPage from "./page";

// A página roda fora do Next: o que ela lê dos cabeçalhos do pedido é trocado, e o serviço que lê as
// denúncias é contado, para provar que quem não tem o token nem chega a ele.
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "accept-language": "pt-BR" }),
}));
const getAdminView = vi.hoisted(() => vi.fn());
vi.mock("@/server/services/reports", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/services/reports")>();
  getAdminView.mockImplementation(actual.getAdminView);
  return { ...actual, getAdminView };
});

const ADMIN = "token-de-moderacao-0123456789";

const visit = (token?: string | string[]) =>
  AdminPage({ searchParams: Promise.resolve(token === undefined ? {} : { token }) });
const notFoundError = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

beforeEach(() => {
  vi.stubEnv("ADMIN_TOKEN", ADMIN);
  resetEnvForTests();
  getAdminView.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("/admin?token=…", () => {
  it("sem ADMIN_TOKEN na instância: 404 para qualquer token, e nada é lido do banco", async () => {
    vi.stubEnv("ADMIN_TOKEN", "");
    resetEnvForTests();
    for (const token of [undefined, "", ADMIN, "outro"]) {
      await expect(visit(token)).rejects.toMatchObject(notFoundError);
    }
    expect(getAdminView).not.toHaveBeenCalled();
  });

  it("token que falta, não confere ou vem repetido: o mesmo 404, e nada é lido do banco", async () => {
    for (const token of [
      undefined,
      "",
      "errado",
      ADMIN.slice(0, -1),
      `${ADMIN}x`,
      [ADMIN],
      [ADMIN, "x"],
    ]) {
      await expect(visit(token), JSON.stringify(token)).rejects.toMatchObject(notFoundError);
    }
    expect(getAdminView).not.toHaveBeenCalled();
  });

  it("token certo: a tela de moderação com as denúncias abertas e o token para os botões", async () => {
    const { id, slug } = await seedPlaylist({ title: "Lista denunciada" });
    await db
      .insert(reports)
      .values({ playlistId: id, reason: "copyright", details: "minha letra" });

    const element = await visit(ADMIN);
    expect(element.type).toBe(AdminScreen);
    expect(element.props.token).toBe(ADMIN);
    expect(element.props.locale).toBe("pt-BR");
    expect(element.props.view.openCount).toBe(1);
    expect(element.props.view.playlists).toEqual([
      {
        id,
        slug,
        title: "Lista denunciada",
        status: "published",
        reports: [expect.objectContaining({ reason: "copyright", details: "minha letra" })],
      },
    ]);
    expect(getAdminView).toHaveBeenCalledTimes(1);
  });

  it("a view que vai à tela não tem o hash do token de edição nem nada das faixas", async () => {
    const { id } = await seedPlaylist();
    await db.insert(reports).values({ playlistId: id, reason: "spam" });
    const json = JSON.stringify((await visit(ADMIN)).props.view);
    for (const text of [
      "hash-",
      "editTokenHash",
      "SEGREDO_",
      "yt1_AAAAAAA",
      "Uma música por dia",
    ]) {
      expect(json, text).not.toContain(text);
    }
  });
});
