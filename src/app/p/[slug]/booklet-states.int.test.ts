import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";
import { T0, at, seedPlaylist } from "@/server/test/fixtures";

// Os outros estados do encarte (T74, T127): playlist removida, inexistente, só para convidados e modo presente sem
// começar. Em nenhum deles uma faixa, o título ou o texto de quem criou pode aparecer.

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-sereno-now": at(T0 + 3 * 86_400_000).toISOString() }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/app/_lib/session", () => ({
  currentAccount: async () => ({ account: null, authEnabled: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import BookletPage, { generateMetadata } from "./encarte/page";

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const props = (slug: string) => ({ params: Promise.resolve({ slug }) });
const html = async (element: Promise<React.ReactElement>) =>
  renderToStaticMarkup(createElement("div", null, await element));

describe("/p/<slug>/encarte: removida e inexistente", () => {
  it("removida pela moderação: só a mensagem, e o título da aba é o aviso", async () => {
    const playlist = await seedPlaylist({
      status: "removed",
      removedAt: at(T0),
      title: "TITULO_SECRETO",
      description: "DESCRICAO_SECRETA",
    });
    const page = await html(BookletPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist foi removida.");
    for (const secret of ["SEGREDO_", "TITULO_SECRETO", "DESCRICAO_SECRETA"]) {
      expect(page).not.toContain(secret);
    }
    expect(await generateMetadata(props(playlist.slug))).toEqual({
      robots: { index: false },
      title: "Esta playlist foi removida.",
    });
  });

  it("slug que não existe ou que nem tem a forma de um: 404, e as meta tags só dizem que não indexa", async () => {
    for (const slug of ["nao-existe", "Isto Nao E Um Slug!"]) {
      await expect(BookletPage(props(slug))).rejects.toThrow("NEXT_NOT_FOUND");
      expect(await generateMetadata(props(slug))).toEqual({ robots: { index: false } });
    }
  });

  it("rascunho também é 404", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    await expect(BookletPage(props(draft.slug))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("/p/<slug>/encarte: só para convidados e modo presente", () => {
  it("só para convidados, sem convite: a negativa, sem título nem faixa, e a aba genérica", async () => {
    const playlist = await seedPlaylist({
      audience: "invite",
      title: "TITULO_SECRETO",
      creatorName: "CRIADOR_SECRETO",
    });
    const page = await html(BookletPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist é só para convidados.");
    for (const secret of ["SEGREDO_", "TITULO_SECRETO", "CRIADOR_SECRETO"]) {
      expect(page).not.toContain(secret);
    }
    expect(await generateMetadata(props(playlist.slug))).toEqual({
      robots: { index: false },
      title: "Uma playlist no Sereno",
    });
  });

  it("modo presente sem ter começado: a tela de começar, sem nenhuma faixa", async () => {
    const playlist = await seedPlaylist({ calendarMode: "per_listener" });
    const page = await html(BookletPage(props(playlist.slug)));
    expect(page).not.toContain("SEGREDO_");
    expect(page).toContain("Começar");
  });
});
