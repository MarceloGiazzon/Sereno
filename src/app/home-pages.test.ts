import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";

// `headers()` só existe dentro de um pedido, e o roteador, dentro do Next.
let acceptLanguage: string | null = null;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(acceptLanguage ? { "accept-language": acceptLanguage } : {}),
}));

// A conta do pedido vem do banco e do cookie; estes testes são da página, e sem sessão o cabeçalho é o de sempre.
vi.mock("@/app/_lib/session", () => ({
  currentAccount: async () => ({ account: null, authEnabled: false }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

import Home from "./page";
import NewPlaylist, { dynamic as novaDynamic } from "./nova/page";

const INVITE = "segredo-da-casa-9f3k";

beforeEach(() => {
  acceptLanguage = null;
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("CREATOR_INVITE_CODE", undefined);
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const render = async (page: () => Promise<React.ReactElement>) =>
  renderToStaticMarkup(createElement("div", null, await page()));

describe("página inicial", () => {
  it("um h1, o botão de criar que leva a /nova e os três passos", async () => {
    const html = await render(Home);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("Uma música por dia, com um bilhete que se monta sozinho.");
    expect(html).toMatch(/<a class="btn btn--primary" href="\/nova"[^>]*>Criar playlist<\/a>/);
    expect(html).toContain('aria-labelledby="how-title"');
    expect(html).toContain("Como funciona");
    expect(html.match(/<ol[\s\S]*?<\/ol>/)![0].match(/<li>/g)).toHaveLength(3);
  });

  it("sem nada no aparelho não há seção 'Minhas playlists' (a lista só aparece no navegador)", async () => {
    const html = await render(Home);
    expect(html).not.toContain("mine-title");
    expect(html).not.toContain("Minhas playlists neste aparelho");
  });

  it("tem o cabeçalho e o rodapé do app", async () => {
    const html = await render(Home);
    expect(html).toContain('class="app-header"');
    expect(html).toContain('class="app-footer"');
  });
});

describe("/nova", () => {
  it("sem CREATOR_INVITE_CODE: 'Começar' e 'Importar um arquivo', sem campo de código", async () => {
    const html = await render(NewPlaylist);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain("Começar");
    expect(html).toContain("Importar um arquivo");
    // O único input é o do arquivo (T73).
    expect(html.match(/<input/g)).toHaveLength(1);
    expect(html).not.toContain('id="invite-code"');
  });

  it("com CREATOR_INVITE_CODE: pede o código, e o código em si nunca vai para o HTML", async () => {
    vi.stubEnv("CREATOR_INVITE_CODE", INVITE);
    resetEnvForTests();
    const html = await render(NewPlaylist);
    expect(html).toContain('id="invite-code"');
    expect(html).toContain("Código de convite");
    expect(html).not.toContain(INVITE);
    expect(html).not.toContain("9f3k");
  });

  it("variável vazia vale como ausente (é o que o .env.example traz)", async () => {
    vi.stubEnv("CREATOR_INVITE_CODE", "");
    resetEnvForTests();
    expect(await render(NewPlaylist)).not.toContain('id="invite-code"');
  });

  it("é dinâmica: o convite é lido do ambiente a cada pedido, não no build", () => {
    expect(novaDynamic).toBe("force-dynamic");
  });
});
