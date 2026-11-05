import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";
import { T0, at, seedPlaylist } from "@/server/test/fixtures";

// A página e o encarte de uma playlist pausada (T126): a mensagem e o título, nada mais da playlist.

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

import BookletPage, { generateMetadata as bookletMetadata } from "./encarte/page";
import ListenerPage, { generateMetadata as pageMetadata } from "./page";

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

describe("/p/<slug> pausada", () => {
  it("diz que está pausada e mostra só o título, sem nenhuma faixa nem texto", async () => {
    const playlist = await seedPlaylist({
      status: "paused",
      title: "Doze canções",
      description: "DESCRICAO_SECRETA",
      creatorName: "CRIADOR_SECRETO",
    });
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist está pausada por quem criou.");
    expect(page).toContain("Doze canções");
    expect(page).toContain('href="/">'); // volta para o início
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
    for (const secret of ["SEGREDO_", "DESCRICAO_SECRETA", "CRIADOR_SECRETO"]) {
      expect(page).not.toContain(secret);
    }
    // Nem o cartão do dia, nem botão de calendário, aviso ou denúncia.
    expect(page).not.toContain("today-title");
    expect(page).not.toContain("calendario.ics");
  });

  it("o título é texto: marcação não passa", async () => {
    const playlist = await seedPlaylist({
      status: "paused",
      title: "<img src=x onerror=alert(1)>",
    });
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).not.toContain("<img");
    expect(page).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("as meta tags não levam nada da playlist, nem o título", async () => {
    const playlist = await seedPlaylist({ status: "paused", title: "Doze canções" });
    const metadata = await pageMetadata(props(playlist.slug));
    expect(metadata).toEqual({
      robots: { index: false },
      title: "Esta playlist está pausada por quem criou.",
    });
    expect(JSON.stringify(metadata)).not.toContain("Doze canções");
  });

  it("publicada de novo, a página volta a ser a da playlist", async () => {
    const playlist = await seedPlaylist({ status: "published", title: "Doze canções" });
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).not.toContain("está pausada");
    expect(page).toContain("Doze canções");
  });

  it("rascunho e slug inexistente continuam sendo 404", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    await expect(ListenerPage(props(draft.slug))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(ListenerPage(props("nao-existe-aaaa1111"))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("/p/<slug>/encarte pausada", () => {
  it("a mesma mensagem, sem as faixas que já tinham chegado", async () => {
    const playlist = await seedPlaylist({ status: "paused", title: "Doze canções" });
    const page = await html(BookletPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist está pausada por quem criou.");
    expect(page).toContain("Doze canções");
    expect(page).not.toContain("SEGREDO_");
  });

  it("as meta tags também ficam só com o aviso", async () => {
    const playlist = await seedPlaylist({ status: "paused", title: "Doze canções" });
    const metadata = await bookletMetadata(props(playlist.slug));
    expect(metadata).toEqual({
      robots: { index: false },
      title: "Esta playlist está pausada por quem criou.",
    });
  });

  it("publicada, o encarte mostra as faixas que já chegaram", async () => {
    const playlist = await seedPlaylist({ status: "published" });
    const page = await html(BookletPage(props(playlist.slug)));
    expect(page).toContain("SEGREDO_TITULO_1");
  });
});
