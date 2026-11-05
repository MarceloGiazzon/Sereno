import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { invites, playlists, pushSubscriptions } from "../db/schema";
import { resetEnvForTests } from "../env";
import * as invitesRepo from "../repos/invites";
import * as usersRepo from "../repos/users";
import { hashToken, newToken } from "../security/tokens";
import { DAY, T0, at, noteBody, secrets, seedPlaylist } from "../test/fixtures";
import { ANONYMOUS, listenerAccess, type ListenerWho } from "./access";
import {
  getListenerPage,
  getNoteState,
  getSharePreview,
  loadPlaylist,
  startListener,
} from "./listener";
import { subscribe, unsubscribe } from "./push";
import { createReply } from "./replies";
import { createReport } from "./reports";

// O portão do ouvinte (T127, 12 · 8.6): uma playlist só para convidados não entrega nada a quem não tem um convite
// resgatado, e isso vale para cada superfície, na mesma ordem: rascunho e removida, o portão, a pausa, a view.

const NOW = at(T0 + DAY + 3_600_000); // as faixas 1 e 2 já chegaram
const TITLE = "TITULO_PESSOAL_DA_PLAYLIST";
const DESCRIPTION = "DESCRICAO_PESSOAL_DA_PLAYLIST";
const CREATOR = "CRIADOR_PESSOAL_DA_PLAYLIST";

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

/** Uma playlist só para convidados, com tudo o que não pode vazar. */
const inviteOnly = (over: Partial<typeof playlists.$inferInsert> = {}) =>
  seedPlaylist({
    audience: "invite",
    title: TITLE,
    description: DESCRIPTION,
    creatorName: CREATOR,
    repliesEnabled: true,
    ...over,
  });

async function account(email = "convidada@exemplo.com") {
  return usersRepo.insert(db, { email, displayName: "Convidada" });
}

/** Um convite resgatado pelo aparelho (token) e/ou pela conta. */
async function claimed(
  playlistId: string,
  by: { userId?: string; claimToken?: string; status?: "claimed" | "pending" | "revoked" },
) {
  await invitesRepo.insert(db, {
    playlistId,
    code: newToken(),
    status: by.status ?? "claimed",
    claimedAt: NOW,
    claimedUserId: by.userId ?? null,
    claimTokenHash: by.claimToken ? hashToken(by.claimToken) : null,
  });
}

const device = (claimToken: string): ListenerWho => ({ userId: null, claimToken });
const person = (userId: string): ListenerWho => ({ userId, claimToken: null });

/** Nada do que é pessoal, nem uma faixa, num resultado sem acesso. */
function expectNothing(result: unknown) {
  const json = JSON.stringify(result);
  for (const secret of [TITLE, DESCRIPTION, CREATOR, "SEGREDO_", "ytxxxxxxxxx"]) {
    expect(json).not.toContain(secret);
  }
  for (const n of [1, 2, 3, 4, 5]) {
    for (const text of [...secrets(n), noteBody(n)]) expect(json).not.toContain(text);
  }
}

describe("listenerAccess", () => {
  it("para quem tiver o link: sempre; o convite, se houver, vem junto", async () => {
    const open = await seedPlaylist();
    expect(await listenerAccess(db, open, ANONYMOUS)).toEqual({ ok: true, invite: null });
    const user = await account();
    await claimed(open.id, { userId: user.id });
    const access = await listenerAccess(db, open, person(user.id));
    expect(access).toMatchObject({ ok: true, invite: { playlistId: open.id } });
  });

  it("só para convidados: sem conta nem aparelho, não", async () => {
    const playlist = await inviteOnly();
    expect(await listenerAccess(db, playlist, ANONYMOUS)).toEqual({ ok: false });
  });

  it("o convite resgatado pela conta vale em qualquer aparelho", async () => {
    const playlist = await inviteOnly();
    const user = await account();
    await claimed(playlist.id, { userId: user.id });
    expect(await listenerAccess(db, playlist, person(user.id))).toMatchObject({ ok: true });
    // Outra conta, não.
    const other = await account("outra@exemplo.com");
    expect(await listenerAccess(db, playlist, person(other.id))).toEqual({ ok: false });
  });

  it("o convite resgatado pelo aparelho vale pelo token do cookie, sem conta", async () => {
    const playlist = await inviteOnly();
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect(await listenerAccess(db, playlist, device(token))).toMatchObject({ ok: true });
    expect(await listenerAccess(db, playlist, device(newToken()))).toEqual({ ok: false });
  });

  it("pendente e revogado não dão acesso, mesmo com o token certo", async () => {
    const playlist = await inviteOnly();
    const user = await account();
    for (const status of ["pending", "revoked"] as const) {
      const token = newToken();
      await claimed(playlist.id, { claimToken: token, userId: user.id, status });
      expect(await listenerAccess(db, playlist, device(token))).toEqual({ ok: false });
      expect(await listenerAccess(db, playlist, person(user.id))).toEqual({ ok: false });
    }
  });

  it("o convite de outra playlist nunca abre esta", async () => {
    const mine = await inviteOnly();
    const theirs = await inviteOnly();
    const user = await account();
    const token = newToken();
    await claimed(theirs.id, { userId: user.id, claimToken: token });
    expect(await listenerAccess(db, mine, person(user.id))).toEqual({ ok: false });
    expect(await listenerAccess(db, mine, device(token))).toEqual({ ok: false });
    expect(await listenerAccess(db, theirs, device(token))).toMatchObject({ ok: true });
  });

  it("um token com a forma errada não abre nada nem derruba o pedido", async () => {
    const playlist = await inviteOnly();
    for (const claimToken of ["", "curto", "x".repeat(25), "%$#", "' OR 1=1 --"]) {
      expect(await listenerAccess(db, playlist, device(claimToken))).toEqual({ ok: false });
    }
  });

  it("conta e aparelho juntos: basta um dos dois", async () => {
    const playlist = await inviteOnly();
    const user = await account();
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect(
      await listenerAccess(db, playlist, { userId: user.id, claimToken: token }),
    ).toMatchObject({ ok: true });
  });
});

describe("a página (getListenerPage)", () => {
  it("sem acesso: só a negativa, nada da playlist (nem o título)", async () => {
    const playlist = await inviteOnly();
    const result = await getListenerPage(playlist.slug, NOW);
    expect(result).toEqual({ kind: "forbidden", previewPath: null });
    expectNothing(result);
  });

  it("o dono logado vê o caminho da prévia dele, e só isso", async () => {
    const owner = await account("dona@exemplo.com");
    const playlist = await inviteOnly({ ownerUserId: owner.id });
    const result = await getListenerPage(playlist.slug, NOW, null, person(owner.id));
    expect(result).toEqual({ kind: "forbidden", previewPath: `/e/${playlist.id}/previa` });
    expectNothing(result);
    // Outra conta, e quem não entrou, não ganham o caminho.
    const other = await account("outra@exemplo.com");
    expect(await getListenerPage(playlist.slug, NOW, null, person(other.id))).toEqual({
      kind: "forbidden",
      previewPath: null,
    });
  });

  it("com um convite resgatado: a página inteira, como a de quem tem o link", async () => {
    const playlist = await inviteOnly();
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    const result = await getListenerPage(playlist.slug, NOW, null, device(token));
    expect(result.kind).toBe("ready");
    expect(JSON.stringify(result)).toContain(TITLE);
    expect(JSON.stringify(result)).toContain("SEGREDO_TITULO_1");
    // As faixas que ainda não chegaram continuam fechadas, com ou sem convite.
    expect(JSON.stringify(result)).not.toContain("SEGREDO_TITULO_3");
  });

  it("rascunho é 404 e removida é 410, antes do portão", async () => {
    const draft = await inviteOnly({ status: "draft" });
    expect(await getListenerPage(draft.slug, NOW)).toEqual({ kind: "not-found" });
    const removed = await inviteOnly({ status: "removed" });
    expect(await getListenerPage(removed.slug, NOW)).toEqual({ kind: "gone" });
  });

  it("pausada e só para convidados: sem acesso o portão, sem dizer que está pausada; com acesso, a pausa", async () => {
    const playlist = await inviteOnly({ status: "paused" });
    const denied = await getListenerPage(playlist.slug, NOW);
    expect(denied).toEqual({ kind: "forbidden", previewPath: null });
    expectNothing(denied);
    expect(JSON.stringify(denied)).not.toContain("paused");

    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect(await getListenerPage(playlist.slug, NOW, null, device(token))).toEqual({
      kind: "paused",
      title: TITLE,
    });
  });

  it("para quem tem o link, quem tem convite não muda nada (a audiência manda)", async () => {
    const open = await seedPlaylist();
    expect((await getListenerPage(open.slug, NOW)).kind).toBe("ready");
  });

  it("revogar o convite fecha a página de novo", async () => {
    const playlist = await inviteOnly();
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect((await getListenerPage(playlist.slug, NOW, null, device(token))).kind).toBe("ready");
    await db.update(invites).set({ status: "revoked" });
    expect((await getListenerPage(playlist.slug, NOW, null, device(token))).kind).toBe("forbidden");
  });
});

describe("cada serviço do ouvinte, sem e com acesso", () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/portao-1";
  const sub = { endpoint, keys: { p256dh: "p256dh-portao", auth: "auth-portao" } };

  it("a nota do bilhete: 403 sem acesso, o estado com acesso", async () => {
    const playlist = await inviteOnly();
    const forbidden = await getNoteState(playlist.slug, 2, NOW);
    expect(forbidden).toEqual({ kind: "forbidden" });
    expectNothing(forbidden);
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect(await getNoteState(playlist.slug, 3, NOW, null, device(token))).toMatchObject({
      kind: "ok",
    });
  });

  it("começar (modo presente): 403 sem acesso e não cria ouvinte; com acesso, começa", async () => {
    const playlist = await inviteOnly({ calendarMode: "per_listener" });
    expect(await startListener(playlist.slug, NOW)).toEqual({ kind: "forbidden" });
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect(await startListener(playlist.slug, NOW, null, device(token))).toMatchObject({
      kind: "started",
    });
  });

  it("assinar o aviso e cancelar: 403 sem acesso e nada é gravado", async () => {
    const playlist = await inviteOnly();
    expect(await subscribe(playlist.slug, sub, NOW)).toEqual({ kind: "forbidden" });
    expect(await unsubscribe(playlist.slug, endpoint)).toEqual({ kind: "forbidden" });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);

    const user = await account();
    await claimed(playlist.id, { userId: user.id });
    expect(await subscribe(playlist.slug, sub, NOW, null, "pt-BR", person(user.id))).toEqual({
      kind: "subscribed",
    });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
    // Sem acesso não dá para cancelar a assinatura dos outros.
    expect(await unsubscribe(playlist.slug, endpoint)).toEqual({ kind: "forbidden" });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
    expect(await unsubscribe(playlist.slug, endpoint, person(user.id))).toEqual({ kind: "ok" });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("responder ao bilhete: 403 sem acesso, criada com acesso", async () => {
    const playlist = await inviteOnly();
    expect(await createReply(playlist.slug, 1, { body: "oi" }, NOW)).toEqual({
      kind: "forbidden",
    });
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect(await createReply(playlist.slug, 1, { body: "oi" }, NOW, null, device(token))).toEqual({
      kind: "created",
    });
  });

  it("denunciar: 403 sem acesso (não há o que denunciar), criada com acesso", async () => {
    const playlist = await inviteOnly();
    expect(await createReport(playlist.slug, { reason: "spam" })).toEqual({ kind: "forbidden" });
    const token = newToken();
    await claimed(playlist.id, { claimToken: token });
    expect(await createReport(playlist.slug, { reason: "spam" }, device(token))).toEqual({
      kind: "created",
    });
  });

  it("loadPlaylist: o portão vem antes da pausa; rascunho e removida antes do portão", async () => {
    const live = await inviteOnly();
    expect(await loadPlaylist(live.slug)).toEqual({ kind: "forbidden" });
    const paused = await inviteOnly({ status: "paused" });
    expect(await loadPlaylist(paused.slug)).toEqual({ kind: "forbidden" });
    const token = newToken();
    await claimed(paused.id, { claimToken: token });
    // Com acesso, a pausada continua sendo 404 para quem age sobre ela.
    expect(await loadPlaylist(paused.slug, device(token))).toEqual({ kind: "not-found" });
    expect(await loadPlaylist((await inviteOnly({ status: "draft" })).slug)).toEqual({
      kind: "not-found",
    });
    expect(await loadPlaylist((await inviteOnly({ status: "removed" })).slug)).toEqual({
      kind: "gone",
    });
  });
});

describe("meta tags e imagem de compartilhamento (getSharePreview)", () => {
  it("só para convidados: genérico sempre, também para quem tem convite", async () => {
    const playlist = await inviteOnly();
    const result = await getSharePreview(playlist.slug, NOW);
    expect(result).toEqual({ kind: "invite-only" });
    expectNothing(result);
    // A função nem recebe quem pede: com convite resgatado, é o mesmo.
    await claimed(playlist.id, { claimToken: newToken() });
    expect(await getSharePreview(playlist.slug, NOW)).toEqual({ kind: "invite-only" });
  });

  it("pausada e só para convidados: genérico, não diz que está pausada", async () => {
    const playlist = await inviteOnly({ status: "paused" });
    expect(await getSharePreview(playlist.slug, NOW)).toEqual({ kind: "invite-only" });
  });

  it("para quem tiver o link: o que sempre foi", async () => {
    const open = await seedPlaylist();
    const result = await getSharePreview(open.slug, NOW);
    expect(result.kind).toBe("ready");
  });

  it("rascunho, removida e inexistente seguem como antes", async () => {
    expect(await getSharePreview((await inviteOnly({ status: "draft" })).slug, NOW)).toEqual({
      kind: "not-found",
    });
    expect(await getSharePreview((await inviteOnly({ status: "removed" })).slug, NOW)).toEqual({
      kind: "gone",
    });
    expect(await getSharePreview("nao-existe-aaaa1111", NOW)).toEqual({ kind: "not-found" });
  });
});

describe("findClaimedFor", () => {
  it("sem conta nem token não há o que procurar (nem vai ao banco)", async () => {
    const playlist = await inviteOnly();
    expect(
      await invitesRepo.findClaimedFor(db, playlist.id, { userId: null, claimTokenHash: null }),
    ).toBeUndefined();
  });

  it("acha pelo lado que existe, e só um convite resgatado desta playlist", async () => {
    const playlist = await inviteOnly();
    const user = await account();
    const token = newToken();
    await claimed(playlist.id, { userId: user.id, claimToken: token });
    const byUser = await invitesRepo.findClaimedFor(db, playlist.id, {
      userId: user.id,
      claimTokenHash: null,
    });
    const byDevice = await invitesRepo.findClaimedFor(db, playlist.id, {
      userId: null,
      claimTokenHash: hashToken(token),
    });
    expect(byUser?.id).toBeDefined();
    expect(byDevice?.id).toBe(byUser?.id);
    expect(
      await invitesRepo.findClaimedFor(db, (await inviteOnly()).id, {
        userId: user.id,
        claimTokenHash: hashToken(token),
      }),
    ).toBeUndefined();
  });
});
