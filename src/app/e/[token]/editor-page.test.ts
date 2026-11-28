import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeView, TOKEN } from "@/components/editor/fixtures";
import { resetEnvForTests } from "@/server/env";
import { HttpError } from "@/server/http/errors";

// `headers()` só existe dentro de um pedido; o banco, só com o serviço de verdade (que tem os seus testes).
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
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
const header = vi.hoisted(() => ({
  value: { account: null, authEnabled: false } as {
    account: { displayName: string } | null;
    authEnabled: boolean;
  },
}));
vi.mock("@/app/_lib/session", () => ({ currentAccount: async () => header.value }));
const getEditor = vi.fn();
vi.mock("@/server/services/editor", () => ({
  getEditor: (...args: unknown[]) => getEditor(...args),
}));

import EditorPage, { dynamic } from "./page";
import EditorNotFound from "./not-found";

const run = (token: string) => EditorPage({ params: Promise.resolve({ token }) });

beforeEach(() => {
  header.value = { account: null, authEnabled: false };
  getEditor.mockReset();
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("PUBLIC_URL", "https://sereno.exemplo");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("/e/[token]", () => {
  it("é dinâmica: o que se vê depende da hora e do banco", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("token fora do formato é 404 sem ir ao banco", async () => {
    for (const token of [
      "",
      "curto",
      `${TOKEN}x`,
      "../../etc/passwd",
      "a".repeat(5000),
      `${TOKEN.slice(1)}/`,
    ]) {
      await expect(run(token), token.slice(0, 20)).rejects.toMatchObject({
        digest: expect.stringContaining("404"),
      });
    }
    expect(getEditor).not.toHaveBeenCalled();
  });

  it("token que o serviço não conhece (404) é a página de não encontrada", async () => {
    getEditor.mockRejectedValue(new HttpError(404, "NOT_FOUND", "error.notFound"));
    await expect(run(TOKEN)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });

  it("outros erros do serviço não viram 404 (o Next mostra o erro)", async () => {
    const boom = new Error("banco fora do ar");
    getEditor.mockRejectedValue(boom);
    await expect(run(TOKEN)).rejects.toBe(boom);
    getEditor.mockRejectedValue(new HttpError(500, "INTERNAL", "error.internal"));
    await expect(run(TOKEN)).rejects.toMatchObject({ status: 500 });
  });

  it("passa ao editor a view, o token e o endereço de edição com o PUBLIC_URL", async () => {
    const view = makeView();
    getEditor.mockResolvedValue(view);
    const tree = (await run(TOKEN)) as ReactElement<{
      children: ReactElement<Record<string, unknown>>[];
    }>;
    const editor = tree.props.children[0]!.props;
    expect(editor.initial).toBe(view);
    expect(editor.token).toBe(TOKEN);
    expect(editor.editUrl).toBe(`https://sereno.exemplo/e/${TOKEN}`);
    expect(editor.locale).toBe("pt-BR");
    expect(getEditor).toHaveBeenCalledWith(
      { kind: "token", token: TOKEN, userId: null },
      expect.any(Date),
    );
  });

  it("sem conta e sem formas de entrar, o editor recebe o cabeçalho de sempre", async () => {
    getEditor.mockResolvedValue(makeView());
    const tree = (await run(TOKEN)) as ReactElement<{
      children: ReactElement<Record<string, unknown>>[];
    }>;
    const editor = tree.props.children[0]!.props;
    expect(editor.account).toBeNull();
    expect(editor.authEnabled).toBe(false);
  });

  it("com conta, o editor recebe só o nome dela (nada de e-mail, id ou sessão)", async () => {
    header.value = { account: { displayName: "Ana" }, authEnabled: true };
    getEditor.mockResolvedValue(makeView());
    const tree = (await run(TOKEN)) as ReactElement<{
      children: ReactElement<Record<string, unknown>>[];
    }>;
    const editor = tree.props.children[0]!.props;
    expect(editor.account).toEqual({ displayName: "Ana" });
    expect(editor.authEnabled).toBe(true);
  });

  it("só repassa ao cliente os textos do editor", async () => {
    getEditor.mockResolvedValue(makeView());
    const tree = (await run(TOKEN)) as ReactElement<{
      children: ReactElement<Record<string, unknown>>[];
    }>;
    const keys = Object.keys(tree.props.children[0]!.props.messages as object);
    expect(keys.length).toBeGreaterThan(60);
    expect(
      keys.every(
        (key) =>
          key.startsWith("editor.") ||
          /^theme\.[a-z]+$/.test(key) ||
          [
            "app.brand",
            "duration.hours",
            "duration.minutes",
            "duration.seconds",
            "open.copied",
            "open.copyFailed",
            "auth.account",
            "auth.signIn",
            "nova.invite",
            "nova.inviteHint",
            "nova.errorInvite",
          ].includes(key),
      ),
    ).toBe(true);
  });

  it("a página de não encontrada pede para conferir o link de edição", async () => {
    const element = (await EditorNotFound()) as ReactElement<{ title: string; hint: string }>;
    expect(element.props.title).toBe("Não encontramos esta playlist.");
    expect(element.props.hint).toBe("Confira o link de edição que você guardou.");
  });
});
