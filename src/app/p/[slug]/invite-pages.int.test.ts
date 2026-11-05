import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { resetEnvForTests } from "@/server/env";
import * as invitesRepo from "@/server/repos/invites";
import * as usersRepo from "@/server/repos/users";
import { hashToken, newToken } from "@/server/security/tokens";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";

// A página e o encarte de uma playlist só para convidados (T127): a mensagem, o que cada pessoa vê nela e as meta tags
// genéricas, com ou sem acesso.

const state = vi.hoisted(() => ({
  cookie: "",
  account: null as { displayName: string } | null,
  authEnabled: false,
}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-sereno-now": new Date(Date.UTC(2026, 11, 2, 12)).toISOString(),
      ...(state.cookie ? { cookie: state.cookie } : {}),
    }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/app/_lib/session", () => ({
  currentAccount: async () => ({ account: state.account, authEnabled: state.authEnabled }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import BookletPage, { generateMetadata as bookletMetadata } from "./encarte/page";
import ListenerPage, { generateMetadata as pageMetadata } from "./page";

const NOW = at(T0 + DAY + 3_600_000);
const TITLE = "TITULO_PESSOAL_DA_PLAYLIST";
const GENERIC = { robots: { index: false }, title: "Uma playlist no Sereno" };

beforeEach(() => {
  state.cookie = "";
  state.account = null;
  state.authEnabled = false;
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

const inviteOnly = (over: Parameters<typeof seedPlaylist>[0] = {}) =>
  seedPlaylist(
    {
      audience: "invite",
      title: TITLE,
      description: "DESCRICAO_PESSOAL",
      creatorName: "CRIADOR_PESSOAL",
      theme: "deserto",
      ...over,
    },
    5,
  );

async function guest(playlistId: string) {
  const token = newToken();
  await invitesRepo.insert(db, {
    playlistId,
    code: newToken(),
    status: "claimed",
    claimedAt: NOW,
    claimTokenHash: hashToken(token),
  });
  return token;
}

describe("/p/<slug> só para convidados, sem acesso", () => {
  it("a mensagem e mais nada: nem o título, nem quem criou, nem uma faixa", async () => {
    const playlist = await inviteOnly();
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist é só para convidados.");
    expect(page).toContain("Abra o link do convite que você recebeu.");
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
    for (const secret of [TITLE, "DESCRICAO_PESSOAL", "CRIADOR_PESSOAL", "SEGREDO_", "deserto"]) {
      expect(page).not.toContain(secret);
    }
    expect(page).not.toContain("today-title");
  });

  it("quem não entrou vê “Entrar”, que volta a esta página; sem como entrar, não há o botão", async () => {
    const playlist = await inviteOnly();
    state.authEnabled = true;
    const withSignIn = await html(ListenerPage(props(playlist.slug)));
    expect(withSignIn).toContain(`href="/entrar?next=%2Fp%2F${playlist.slug}"`);
    expect(withSignIn).toContain("Entrar</a>");

    state.authEnabled = false;
    const without = await html(ListenerPage(props(playlist.slug)));
    expect(without).not.toContain("/entrar");
  });

  it("quem já entrou (e não é o dono) não vê “Entrar” nem “Pré-visualizar”", async () => {
    const playlist = await inviteOnly();
    const user = await usersRepo.insert(db, { email: "intrusa@exemplo.com", displayName: "I" });
    state.cookie = `sereno_session=${await createSession(db, user.id, NOW)}`;
    state.account = { displayName: "I" };
    state.authEnabled = true;
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist é só para convidados.");
    expect(page).not.toContain("/entrar?next");
    expect(page).not.toContain("/previa");
  });

  it("o dono logado vê “Pré-visualizar”, que leva à prévia dele, e só ele", async () => {
    const owner = await usersRepo.insert(db, { email: "dona@exemplo.com", displayName: "D" });
    const playlist = await inviteOnly({ ownerUserId: owner.id });
    state.cookie = `sereno_session=${await createSession(db, owner.id, NOW)}`;
    state.account = { displayName: "D" };
    state.authEnabled = true;
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).toContain(`href="/e/${playlist.id}/previa"`);
    expect(page).toContain("Pré-visualizar</a>");
    // Nem para a dona entra o título: a mensagem é a mesma (R26-12, sem ganhar acesso de ouvinte).
    expect(page).not.toContain(TITLE);
    expect(page).toContain("Esta playlist é só para convidados.");
  });

  it("pausada e só para convidados: o portão, sem dizer que está pausada", async () => {
    const playlist = await inviteOnly({ status: "paused" });
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist é só para convidados.");
    expect(page).not.toContain("pausada");
    expect(page).not.toContain(TITLE);
  });

  it("rascunho é 404 e slug inexistente é 404", async () => {
    const draft = await inviteOnly({ status: "draft" });
    await expect(ListenerPage(props(draft.slug))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(ListenerPage(props("nao-existe-aaaa1111"))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("/p/<slug> só para convidados, com acesso", () => {
  it("a página inteira, com o título na tela (e só na tela)", async () => {
    const playlist = await inviteOnly();
    state.cookie = `sereno_i_${playlist.slug}=${await guest(playlist.id)}`;
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).toContain(TITLE);
    expect(page).not.toContain("só para convidados");
    expect(page).toContain("SEGREDO_TITULO_1");
  });

  it("pausada: o convidado vê a pausa", async () => {
    const playlist = await inviteOnly({ status: "paused" });
    state.cookie = `sereno_i_${playlist.slug}=${await guest(playlist.id)}`;
    const page = await html(ListenerPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist está pausada por quem criou.");
  });
});

describe("meta tags: genéricas sempre, com ou sem acesso (12 · 7.1, item 3)", () => {
  it("sem acesso e com acesso, a mesma coisa, sem o título", async () => {
    const playlist = await inviteOnly();
    expect(await pageMetadata(props(playlist.slug))).toEqual(GENERIC);
    state.cookie = `sereno_i_${playlist.slug}=${await guest(playlist.id)}`;
    const withAccess = await pageMetadata(props(playlist.slug));
    expect(withAccess).toEqual(GENERIC);
    expect(JSON.stringify(withAccess)).not.toContain(TITLE);
    expect(JSON.stringify(withAccess)).not.toContain("openGraph");
  });

  it("pausada e só para convidados: genérica também", async () => {
    const playlist = await inviteOnly({ status: "paused" });
    expect(await pageMetadata(props(playlist.slug))).toEqual(GENERIC);
  });

  it("para quem tiver o link, o título e a descrição de sempre", async () => {
    const open = await seedPlaylist({ title: "Aberta", description: "Para todos" });
    expect(await pageMetadata(props(open.slug))).toMatchObject({
      title: "Aberta",
      description: "Para todos",
    });
  });
});

describe("/p/<slug>/encarte só para convidados", () => {
  it("sem acesso, a mesma mensagem da página, sem nada da playlist", async () => {
    const playlist = await inviteOnly();
    const page = await html(BookletPage(props(playlist.slug)));
    expect(page).toContain("Esta playlist é só para convidados.");
    for (const secret of [TITLE, "DESCRICAO_PESSOAL", "CRIADOR_PESSOAL", "SEGREDO_"]) {
      expect(page).not.toContain(secret);
    }
  });

  it("com acesso, o encarte das faixas que já chegaram; a meta tag continua genérica", async () => {
    const playlist = await inviteOnly();
    state.cookie = `sereno_i_${playlist.slug}=${await guest(playlist.id)}`;
    const page = await html(BookletPage(props(playlist.slug)));
    expect(page).toContain("SEGREDO_TITULO_1");
    expect(page).not.toContain("SEGREDO_TITULO_4");
    expect(await bookletMetadata(props(playlist.slug))).toEqual(GENERIC);
  });

  it("para quem tiver o link, o título do encarte de sempre", async () => {
    const open = await seedPlaylist({ title: "Aberta" });
    expect(await bookletMetadata(props(open.slug))).toMatchObject({
      title: expect.stringContaining("Aberta"),
    });
  });
});
