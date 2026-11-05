import { eq } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { invites, playlists } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import * as invitesRepo from "@/server/repos/invites";
import * as usersRepo from "@/server/repos/users";
import { hashToken, newToken } from "@/server/security/tokens";
import { seedPlaylist } from "@/server/test/fixtures";

// A página de um convite (T128, 12 · 8.8). O que importa: ela só LÊ (um robô de prévia que a abre não gasta o convite) e
// não mostra nada das faixas.

const state = vi.hoisted(() => ({
  cookie: "",
  user: null as { id: string; displayName: string } | null,
  authEnabled: false,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(state.cookie ? { cookie: state.cookie } : {}),
}));
vi.mock("@/app/_lib/session", () => ({
  currentUser: async () => state.user,
  currentAccount: async () => ({
    account: state.user ? { displayName: state.user.displayName } : null,
    authEnabled: state.authEnabled,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

import InvitePage, { generateMetadata } from "./page";

beforeEach(() => {
  state.cookie = "";
  state.user = null;
  state.authEnabled = false;
  resetEnvForTests();
});
afterEach(() => {
  resetEnvForTests();
});

const render = async (code: string) =>
  renderToStaticMarkup(
    createElement("div", null, await InvitePage({ params: Promise.resolve({ code }) })),
  );

async function pending(over: Partial<typeof playlists.$inferInsert> = {}) {
  const playlist = await seedPlaylist(
    {
      audience: "invite",
      title: "Para a Ana, trinta anos",
      creatorName: "Beto",
      description: "DESCRICAO_PESSOAL",
      ...over,
    },
    3,
  );
  const [invite] = await invitesRepo.insertMany(db, [
    { playlistId: playlist.id, code: newToken(), label: "para a Ana" },
  ]);
  return { playlist, invite: invite! };
}

describe("convite pendente", () => {
  it("quem enviou, o título e a frase de uma pessoa só; nada das faixas", async () => {
    const { invite } = await pending();
    const page = await render(invite.code);
    expect(page).toContain(
      "<strong>Beto</strong> te enviou uma playlist: <strong>Para a Ana, trinta anos</strong>.",
    );
    expect(page).toContain(
      "Este link abre para uma pessoa só: ao tocar em Abrir, ele fica ligado a você.",
    );
    for (const secret of ["SEGREDO_", "DESCRICAO_PESSOAL", "para a Ana</"]) {
      expect(page).not.toContain(secret);
    }
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
  });

  it("sem nome de quem criou: “Alguém”", async () => {
    const { invite } = await pending({ creatorName: null });
    expect(await render(invite.code)).toContain("<strong>Alguém</strong> te enviou uma playlist:");
  });

  it("o título é texto: marcação não passa", async () => {
    const { invite } = await pending({
      title: "<img src=x onerror=alert(1)>",
      creatorName: "<b>x</b>",
    });
    const page = await render(invite.code);
    expect(page).not.toContain("<img");
    expect(page).not.toContain("<b>x</b>");
    expect(page).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("D9: abrir a página, muitas vezes e de vários jeitos, NUNCA gasta o convite", async () => {
    const { playlist, invite } = await pending();
    const [before] = await db.select().from(invites).where(eq(invites.playlistId, playlist.id));
    state.authEnabled = true;
    for (let i = 0; i < 4; i++) await render(invite.code);
    state.user = {
      id: (await usersRepo.insert(db, { email: "a@exemplo.com", displayName: "A" })).id,
      displayName: "A",
    };
    await render(invite.code);
    await generateMetadata();
    const [after] = await db.select().from(invites).where(eq(invites.playlistId, playlist.id));
    expect(after).toEqual(before);
    expect(after!.status).toBe("pending");
  });

  it("com como entrar e sem conta: “Abrir neste aparelho”, “Entrar e abrir” (volta ao convite) e a frase da conta", async () => {
    const { invite } = await pending();
    state.authEnabled = true;
    const page = await render(invite.code);
    expect(page).toContain("Abrir neste aparelho");
    expect(page).toContain(`href="/entrar?next=%2Fc%2F${invite.code}"`);
    expect(page).toContain("Entrar e abrir");
    expect(page).toContain("Com uma conta, você ouve em qualquer aparelho.");
    expect(page).not.toContain("Você está como");
  });

  it("sem nenhuma forma de entrar na instância: só “Abrir”", async () => {
    const { invite } = await pending();
    const page = await render(invite.code);
    expect(page).toMatch(/<button[^>]*>Abrir<\/button>/);
    expect(page).not.toContain("Entrar e abrir");
    expect(page).not.toContain("Abrir neste aparelho");
    expect(page).not.toContain("Com uma conta");
  });

  it("logado: o nome da conta, o aviso de que quem criou vê, e só “Abrir”", async () => {
    const { invite } = await pending();
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana Souza" });
    state.user = { id: user.id, displayName: "Ana Souza" };
    state.cookie = `sereno_session=${await createSession(db, user.id, new Date())}`;
    state.authEnabled = true;
    const page = await render(invite.code);
    expect(page).toContain("Você está como Ana Souza. Quem te enviou vai ver que você abriu.");
    expect(page).toMatch(/<button[^>]*>Abrir<\/button>/);
    expect(page).not.toContain("Entrar e abrir");
  });

  it("as meta tags são genéricas: nunca o título", async () => {
    const { invite } = await pending();
    const metadata = await generateMetadata();
    expect(metadata).toEqual({
      title: "Um convite no Sereno",
      robots: { index: false, follow: false },
    });
    void invite;
  });
});

describe("outros estados", () => {
  it("já aberto por esta conta ou este aparelho: redireciona à playlist, no servidor", async () => {
    const { playlist, invite } = await pending();
    const token = newToken();
    await db
      .update(invites)
      .set({ status: "claimed", claimedAt: new Date(), claimTokenHash: hashToken(token) })
      .where(eq(invites.id, invite.id));
    state.cookie = `sereno_i_${playlist.slug}=${token}`;
    await expect(render(invite.code)).rejects.toThrow(`NEXT_REDIRECT /p/${playlist.slug}`);
  });

  it("já aberto por esta conta, em outro aparelho: redireciona; por outra conta: já foi aberto", async () => {
    const { playlist, invite } = await pending();
    const owner = await usersRepo.insert(db, { email: "dona@exemplo.com", displayName: "Dona" });
    await db
      .update(invites)
      .set({
        status: "claimed",
        claimedAt: new Date(),
        claimedUserId: owner.id,
        claimTokenHash: hashToken(newToken()),
      })
      .where(eq(invites.id, invite.id));
    state.user = { id: owner.id, displayName: "Dona" };
    await expect(render(invite.code)).rejects.toThrow(`NEXT_REDIRECT /p/${playlist.slug}`);

    const other = await usersRepo.insert(db, { email: "outra@exemplo.com", displayName: "Outra" });
    state.user = { id: other.id, displayName: "Outra" };
    expect(await render(invite.code)).toContain("Este convite já foi aberto.");
  });

  it("já aberto por outra pessoa: a mensagem e a dica; “Entrar” só para quem não entrou", async () => {
    const { invite } = await pending();
    await db
      .update(invites)
      .set({ status: "claimed", claimedAt: new Date(), claimTokenHash: hashToken(newToken()) })
      .where(eq(invites.id, invite.id));
    const page = await render(invite.code);
    expect(page).toContain("Este convite já foi aberto.");
    expect(page).toContain("peça a quem te enviou para reabrir o convite");
    expect(page).not.toContain("/entrar");
    expect(page).not.toContain("Para a Ana");

    state.authEnabled = true;
    expect(await render(invite.code)).toContain(`href="/entrar?next=%2Fc%2F${invite.code}"`);
    state.user = { id: "u", displayName: "Ana" };
    expect(await render(invite.code)).not.toContain("/entrar?next");
  });

  it("revogado, inexistente, sem forma e playlist removida: “não vale mais”, sem nada da playlist", async () => {
    const { playlist, invite } = await pending();
    await db.update(invites).set({ status: "revoked" }).where(eq(invites.id, invite.id));
    for (const code of [invite.code, "x".repeat(24), "curto", "' OR 1=1 --"]) {
      const page = await render(code);
      expect(page, code).toContain("Este convite não vale mais.");
      expect(page, code).not.toContain("Para a Ana");
    }
    await db.update(invites).set({ status: "pending" }).where(eq(invites.id, invite.id));
    await db.update(playlists).set({ status: "removed" }).where(eq(playlists.id, playlist.id));
    expect(await render(invite.code)).toContain("Este convite não vale mais.");
  });

  it("playlist em rascunho: “ainda não foi publicada”, sem o título", async () => {
    const { invite } = await pending({ status: "draft" });
    const page = await render(invite.code);
    expect(page).toContain("Esta playlist ainda não foi publicada. Tente de novo mais tarde.");
    expect(page).not.toContain("Para a Ana");
  });
});
