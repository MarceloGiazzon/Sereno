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
let signedIn: { id: string; displayName: string } | null = null;
let ownedRows: unknown[] = [];
vi.mock("@/app/_lib/session", () => ({
  currentAccount: async () => ({
    account: signedIn ? { displayName: signedIn.displayName } : null,
    authEnabled: false,
  }),
  currentUser: async () => signedIn,
}));
// A lista da conta vem do banco; estes testes são da página.
vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@/server/services/accounts", () => ({ listOwned: async () => ownedRows }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

import Home from "./page";
import NewPlaylist, { dynamic as novaDynamic } from "./nova/page";

const INVITE = "segredo-da-casa-9f3k";

beforeEach(() => {
  acceptLanguage = null;
  signedIn = null;
  ownedRows = [];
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

  describe("quem entrou (M9, T125)", () => {
    const row = (n: number, over: Record<string, unknown> = {}) => ({
      id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      slug: `conta-${n}-aaaa1111`,
      title: `Da conta ${n}`,
      status: "published",
      audience: "link",
      publicUrl: `https://sereno.example.com/p/conta-${n}-aaaa1111`,
      trackCount: n,
      updatedAt: "2026-12-01T12:00:00.000Z",
      ...over,
    });
    const enter = () => {
      signedIn = { id: "u1", displayName: "Ana" };
    };

    it("as playlists da conta aparecem na página, editando por /e/<id>", async () => {
      enter();
      ownedRows = [row(1), row(2, { status: "draft", publicUrl: null })];
      const html = await render(Home);
      expect(html).toContain('id="owned-title"');
      expect(html).toContain("<strong>Da conta 1</strong>");
      expect(html).toContain('href="/e/00000000-0000-4000-8000-000000000001"');
      expect(html).toContain('href="/e/00000000-0000-4000-8000-000000000002"');
      expect(html).not.toContain("Ver todas");
    });

    it("mostra as 5 mais recentes e leva as outras a “Ver todas (N)” em /conta", async () => {
      enter();
      ownedRows = Array.from({ length: 8 }, (_, i) => row(i + 1));
      const html = await render(Home);
      expect(html.match(/Da conta \d<\/strong>/g)).toHaveLength(5);
      expect(html).toContain("Da conta 5</strong>");
      expect(html).not.toContain("Da conta 6</strong>");
      expect(html).toMatch(/href="\/conta">Ver todas \(8\)<\/a>/);
    });

    it("conta sem playlists: a página é a de sempre, sem a seção da conta", async () => {
      enter();
      ownedRows = [];
      const html = await render(Home);
      expect(html).not.toContain("owned-title");
      expect(html).not.toContain("Ver todas");
    });

    it("sem sessão a lista da conta nem é pedida", async () => {
      ownedRows = [row(1)];
      const html = await render(Home);
      expect(html).not.toContain("owned-title");
      expect(html).not.toContain("Da conta 1");
    });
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
