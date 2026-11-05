import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";
import { T0, at, seedPlaylist } from "@/server/test/fixtures";

// A imagem de compartilhamento (T126 e T127): só a de uma playlist para quem tiver o link leva o título. A de uma
// pausada, de uma só para convidados (mesmo para quem tem convite) e de uma removida fica só com a marca.

// A imagem de verdade é desenhada pelo Next; aqui só se vê o elemento React que ele receberia.
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(
      public element: React.ReactElement,
      public options: unknown,
    ) {}
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-sereno-now": at(T0 + 86_400_000).toISOString() }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import Image from "./opengraph-image";

const TITLE = "TITULO_PESSOAL_DA_PLAYLIST";

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function card(slug: string): Promise<string> {
  const response = (await Image({ params: Promise.resolve({ slug }) })) as unknown as {
    element: React.ReactElement;
  };
  return renderToStaticMarkup(response.element);
}

describe("opengraph-image", () => {
  it("para quem tiver o link: o título e quem criou", async () => {
    const playlist = await seedPlaylist({ title: TITLE, creatorName: "Ana" });
    const html = await card(playlist.slug);
    expect(html).toContain(TITLE);
    expect(html).toContain("Uma playlist de Ana");
  });

  it("nunca leva uma faixa, mesmo as que já chegaram", async () => {
    const playlist = await seedPlaylist({ title: TITLE });
    expect(await card(playlist.slug)).not.toContain("SEGREDO_");
  });

  it("só para convidados: só a marca, nem o título nem quem criou", async () => {
    const playlist = await seedPlaylist({ audience: "invite", title: TITLE, creatorName: "Ana" });
    const html = await card(playlist.slug);
    expect(html).not.toContain(TITLE);
    expect(html).not.toContain("Ana");
    expect(html).toContain("Sereno");
  });

  it("pausada e removida: só a marca", async () => {
    for (const status of ["paused", "removed"] as const) {
      const playlist = await seedPlaylist({ status, title: TITLE, creatorName: "Ana" });
      const html = await card(playlist.slug);
      expect(html, status).not.toContain(TITLE);
      expect(html, status).not.toContain("Uma playlist de Ana");
    }
  });

  it("rascunho e slug inexistente: 404", async () => {
    const draft = await seedPlaylist({ status: "draft" });
    await expect(card(draft.slug)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(card("nao-existe-aaaa1111")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
