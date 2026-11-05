import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { resetEnvForTests } from "@/server/env";
import * as usersRepo from "@/server/repos/users";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";

// O cabeçalho com a conta (T118), de ponta a ponta: o cookie do pedido vira uma sessão no banco, a página
// pede `currentAccount()` e o nome chega ao HTML. O que **não** pode chegar é qualquer outra coisa da conta.
let jar: Record<string, string> = {};
let sent = new Headers();
vi.mock("next/headers", () => ({
  headers: async () => sent,
  cookies: async () => ({
    get: (name: string) => (name in jar ? { name, value: jar[name] } : undefined),
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  usePathname: () => "/",
}));

import Home from "./page";
import Privacy from "./privacidade/page";
import ListenerPage from "./p/[slug]/page";
import EditorPage from "./e/[token]/page";

const EMAIL = "ana.secreta@exemplo.com";
const NOW = at(T0 + DAY + 3_600_000);

const render = async (element: ReactElement | Promise<ReactElement>) =>
  renderToStaticMarkup(createElement("div", null, await element));
const headerOf = (html: string) => html.match(/<header class="app-header[\s\S]*?<\/header>/)![0];

beforeEach(() => {
  jar = {};
  sent = new Headers({ "x-sereno-now": NOW.toISOString() });
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("SERENO_FAKE_MAIL", undefined);
  vi.stubEnv("SERENO_FAKE_OAUTH", undefined);
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

function enableAuth() {
  vi.stubEnv("SERENO_FAKE_MAIL", "1");
  resetEnvForTests();
}

async function loggedIn(displayName = "Ana Souza") {
  const user = await usersRepo.insert(db, { email: EMAIL, displayName });
  const token = await createSession(db, user.id, NOW);
  jar = { sereno_session: token };
  return { user, token };
}

describe("cabeçalho sem conta", () => {
  it("sem sessão e sem formas de entrar, é exatamente o cabeçalho de antes do M9", async () => {
    const html = await render(Home());
    expect(headerOf(html)).toBe(
      '<header class="app-header"><div class="app-header__inner">' +
        '<a class="brand" href="/"><span class="brand__mark" aria-hidden="true"></span>sereno</a>' +
        "</div></header>",
    );
  });

  it("com uma forma de entrar ligada, mostra “Entrar”", async () => {
    enableAuth();
    const html = await render(Home());
    expect(headerOf(html)).toContain('href="/entrar?next=%2F">Entrar</a>');
  });

  it("um cookie de sessão que não existe no banco vale como não estar logado", async () => {
    enableAuth();
    jar = { sereno_session: "k7Qx9mPz2LwRa1B2c3D4e5F6" };
    const html = await render(Home());
    expect(headerOf(html)).toContain(">Entrar</a>");
    expect(html).not.toContain('href="/conta"');
  });

  it("um cookie fora da forma de um token vale como não estar logado, sem ir ao banco", async () => {
    enableAuth();
    jar = { sereno_session: "' or 1=1 --" };
    expect(headerOf(await render(Home()))).toContain(">Entrar</a>");
  });
});

describe("cabeçalho com conta", () => {
  it("a página inicial mostra o nome num link para /conta, e não mais “Entrar”", async () => {
    enableAuth();
    await loggedIn();
    const header = headerOf(await render(Home()));
    expect(header).toContain('href="/conta">Ana Souza</a>');
    expect(header).not.toContain("Entrar");
  });

  it("mostra o nome mesmo que a instância tenha desligado as formas de entrar depois", async () => {
    await loggedIn();
    expect(headerOf(await render(Home()))).toContain('href="/conta">Ana Souza</a>');
  });

  it("a privacidade também", async () => {
    await loggedIn();
    expect(headerOf(await render(Privacy()))).toContain(">Ana Souza</a>");
  });

  it("uma sessão vencida (31 dias parada) não mostra o nome", async () => {
    enableAuth();
    await loggedIn();
    sent = new Headers({ "x-sereno-now": at(NOW.getTime() + 31 * DAY).toISOString() });
    const header = headerOf(await render(Home()));
    expect(header).not.toContain("Ana Souza");
    expect(header).toContain(">Entrar</a>");
  });

  it("o nome longo é cortado em 20 caracteres", async () => {
    await loggedIn("Maria Antonieta de Souza Albuquerque");
    const header = headerOf(await render(Home()));
    expect(header).toContain(">Maria Antonieta de …</a>");
    expect(header).not.toContain("Albuquerque");
  });
});

describe("a conta nunca vaza para a página do ouvinte", () => {
  it("o HTML de /p/<slug> traz o nome no cabeçalho, mas não o e-mail, o id da conta nem o token", async () => {
    enableAuth();
    const { user, token } = await loggedIn();
    const playlist = await seedPlaylist();
    const html = await render(ListenerPage({ params: Promise.resolve({ slug: playlist.slug }) }));
    expect(headerOf(html)).toContain(">Ana Souza</a>");
    for (const secret of [EMAIL, "ana.secreta", user.id, token, "password", "scrypt"]) {
      expect(html, secret).not.toContain(secret);
    }
  });
});

describe("o editor recebe só o nome", () => {
  it("as props do editor trazem { displayName } e nada mais da conta", async () => {
    enableAuth();
    const { user, token } = await loggedIn();
    const { hashToken, newToken } = await import("@/server/security/tokens");
    const editToken = newToken();
    await seedPlaylist({ editTokenHash: hashToken(editToken) });
    const tree = (await EditorPage({
      params: Promise.resolve({ token: editToken }),
    })) as ReactElement<{
      children: ReactElement<Record<string, unknown>>[];
    }>;
    const props = tree.props.children[0]!.props;
    expect(props.account).toEqual({ displayName: "Ana Souza" });
    expect(props.authEnabled).toBe(true);
    const everything = JSON.stringify(props);
    for (const secret of [EMAIL, user.id, token, "passwordHash"]) {
      expect(everything, secret).not.toContain(secret);
    }
  });
});
