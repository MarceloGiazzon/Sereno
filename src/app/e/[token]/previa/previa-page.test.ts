import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOKEN } from "@/components/editor/fixtures";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { PreviewBar } from "@/components/listener/PreviewBar";

// `headers()` só existe dentro de um pedido; o banco, só com o serviço de verdade (que tem o seu teste).
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/server/clock", () => ({ getNow: () => new Date("2026-12-01T12:00:00Z") }));
// A chave de edição vem do cookie da sessão e do banco: aqui só vale a forma do token, como nas outras camadas.
vi.mock("@/server/http/editor-key", async () => {
  const { HttpError } = await import("@/server/http/errors");
  return {
    resolveEditorKey: async (segment: string) => {
      if (!/^[0-9a-zA-Z]{24}$/.test(segment))
        throw new HttpError(404, "NOT_FOUND", "error.notFound");
      return { kind: "token", token: segment, userId: null };
    },
  };
});

// A conta do pedido vem do banco e do cookie; estes testes são da página, e sem sessão o cabeçalho é o de sempre.
vi.mock("@/app/_lib/session", () => ({
  currentAccount: async () => ({ account: null, authEnabled: false }),
}));
const getPreview = vi.fn();
vi.mock("@/server/services/preview", () => ({
  getPreview: (...args: unknown[]) => getPreview(...args),
}));

import PreviewPage, { dynamic } from "./page";

const run = (token: string, dia?: string | string[]) =>
  PreviewPage({
    params: Promise.resolve({ token }),
    searchParams: Promise.resolve(dia === undefined ? {} : { dia }),
  });
const notFoundError = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
const view = { kind: "ready", playlist: { slug: "previa" }, tracks: [], serverNow: "x" };

beforeEach(() => getPreview.mockReset());

describe("/e/[token]/previa", () => {
  it("é dinâmica", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("token fora do formato é 404 sem ir ao banco", async () => {
    for (const token of ["", "curto", `${TOKEN}x`, "../../etc/passwd", "a".repeat(200)]) {
      await expect(run(token), token).rejects.toMatchObject(notFoundError);
    }
    expect(getPreview).not.toHaveBeenCalled();
  });

  it("token que não é de nenhuma playlist (ou de uma removida): 404", async () => {
    getPreview.mockResolvedValue({ kind: "not-found" });
    await expect(run(TOKEN)).rejects.toMatchObject(notFoundError);
  });

  it("passa o token e o ?dia= ao serviço, sem tratar nada aqui", async () => {
    getPreview.mockResolvedValue({ kind: "ok", view, day: 3, days: 5 });
    await run(TOKEN, "3");
    expect(getPreview).toHaveBeenCalledWith({ kind: "token", token: TOKEN, userId: null }, "3");
    await run(TOKEN);
    expect(getPreview).toHaveBeenLastCalledWith(
      { kind: "token", token: TOKEN, userId: null },
      undefined,
    );
  });

  it("com a prévia: a página do ouvinte em modo prévia e a barra com o dia e o total do serviço", async () => {
    getPreview.mockResolvedValue({ kind: "ok", view, day: 3, days: 5 });
    const page = (await run(TOKEN, "3")) as ReactElement<{ children: ReactElement[] }>;
    const [screen, bar] = page.props.children as ReactElement<Record<string, unknown>>[];
    expect(screen!.type).toBe(ListenerScreen);
    expect(screen!.props.preview).toBe(true);
    expect(screen!.props.view).toBe(view);
    expect(bar!.type).toBe(PreviewBar);
    expect(bar!.props).toMatchObject({ token: TOKEN, day: 3, days: 5 });
    expect((bar!.props.labels as Record<string, string>).day).toBe("Dia {n} de {total}");
  });

  it("sem faixas: uma página que manda voltar ao editor, sem a barra nem o ouvinte", async () => {
    getPreview.mockResolvedValue({ kind: "empty" });
    const json = JSON.stringify(await run(TOKEN));
    expect(json).toContain("Ainda não há o que ver");
    expect(json).toContain(`/e/${TOKEN}`);
    expect(json).not.toContain("PreviewBar");
  });
});
