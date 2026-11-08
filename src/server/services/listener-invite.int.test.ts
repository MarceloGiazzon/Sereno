import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import {
  invites,
  listeners,
  playlists,
  pushSubscriptions,
  type Invite,
  type Playlist,
} from "../db/schema";
import { resetEnvForTests } from "../env";
import { tokenKey } from "../http/editor-key";
import * as invitesRepo from "../repos/invites";
import * as listenersRepo from "../repos/listeners";
import * as usersRepo from "../repos/users";
import { hashToken, newToken } from "../security/tokens";
import { DAY, T0, at, seedPlaylist } from "../test/fixtures";
import type { ListenerWho } from "./access";
import { generateInvites, revokeInvite, reopenInvite, claimInvite } from "./invites";
import { findListener, getListenerPage, getNoteState, startListener } from "./listener";
import { subscribe } from "./push";
import { createReply } from "./replies";

// O modo presente com convite (T131, 12 · 5.3): o ouvinte de um convite resgatado é o do convite, e não só o do cookie do
// aparelho. Quem abriu o convite com a conta começa num aparelho e vê o **mesmo dia** em outro, sem o cookie do ouvinte.

const EDIT = "AbCdEfGhIjKlMnOpQrStUvWx";
const START = at(T0 + 3_600_000); // o dia 1 do ouvinte
const LATER = at(T0 + 2 * DAY + 3_600_000); // dois dias depois: as faixas 1 a 3 já chegaram para quem começou em START

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const present = { calendarMode: "per_listener", repliesEnabled: true } as const;

/** Uma playlist no modo presente com um convite resgatado pela conta `userId` e pelo aparelho `claimToken`. */
async function inviteOnly(over: Partial<typeof invites.$inferInsert> = {}, audience = "invite") {
  const playlist = await seedPlaylist({ ...present, audience: audience as Playlist["audience"] });
  const user = await usersRepo.insert(db, {
    email: `a${newToken()}@exemplo.com`,
    displayName: "A",
  });
  const claimToken = newToken();
  const invite = await invitesRepo.insert(db, {
    playlistId: playlist.id,
    code: newToken(),
    status: "claimed",
    claimedAt: START,
    claimedUserId: user.id,
    claimTokenHash: hashToken(claimToken),
    ...over,
  });
  return { playlist, user, claimToken, invite };
}

/** O aparelho A: só o cookie do convite (e depois o do ouvinte). B: só a conta. */
const deviceA = (claimToken: string): ListenerWho => ({ userId: null, claimToken });
const deviceB = (userId: string): ListenerWho => ({ userId, claimToken: null });

const inviteRow = async (id: string): Promise<Invite> =>
  (await db.select().from(invites).where(eq(invites.id, id)))[0]!;

const sub = (n: number) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/presente-${n}`,
  keys: { p256dh: `p${n}`, auth: `a${n}` },
});

describe("o ouvinte do convite", () => {
  it("o convite começa no aparelho A, a conta entra no B (sem o cookie do ouvinte) e vê o mesmo dia", async () => {
    const { playlist, user, claimToken, invite } = await inviteOnly();
    // Antes de começar, nos dois aparelhos: a tela de começar, e nada de faixa.
    expect((await getListenerPage(playlist.slug, START, null, deviceA(claimToken))).kind).toBe(
      "needs-start",
    );
    expect((await getListenerPage(playlist.slug, START, null, deviceB(user.id))).kind).toBe(
      "needs-start",
    );

    const started = await startListener(playlist.slug, START, null, deviceA(claimToken));
    if (started.kind !== "started") throw new Error("esperava started");
    expect((await inviteRow(invite.id)).listenerId).not.toBeNull();

    // Em A, com o cookie do ouvinte; em B, só com a conta. Dois dias depois, os dois estão no mesmo dia.
    const onA = await getListenerPage(playlist.slug, LATER, started.token, deviceA(claimToken));
    const onB = await getListenerPage(playlist.slug, LATER, null, deviceB(user.id));
    expect(onA.kind).toBe("ready");
    expect(onB).toEqual(onA);
    if (onB.kind !== "ready") throw new Error("esperava ready");
    expect(onB.tracks.filter((track) => track.phase === "released").length).toBe(3);

    // O bilhete do mesmo dia também sai em B.
    const note = await getNoteState(playlist.slug, 1, LATER, null, deviceB(user.id));
    expect(note).toMatchObject({ kind: "ok", state: { phase: "released" } });
  });

  it("começar com um convite que já tem ouvinte é “já começou”: não cria outro", async () => {
    const { playlist, user, claimToken, invite } = await inviteOnly();
    await startListener(playlist.slug, START, null, deviceA(claimToken));
    expect(await startListener(playlist.slug, LATER, null, deviceB(user.id))).toEqual({
      kind: "already-started",
    });
    // O mesmo aparelho, sem o cookie do ouvinte (apagado), também: o convite o devolve.
    expect(await startListener(playlist.slug, LATER, null, deviceA(claimToken))).toEqual({
      kind: "already-started",
    });
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
    // O dia 1 continua o de quem começou primeiro.
    const stored = await db.select().from(listeners).where(eq(listeners.playlistId, playlist.id));
    expect(stored[0]!.startedAt.toISOString()).toBe(START.toISOString());
    expect((await inviteRow(invite.id)).listenerId).toBe(stored[0]!.id);
  });

  it("o cookie do ouvinte vem primeiro: um aparelho com o seu ouvinte segue o dele, não o do convite", async () => {
    const { playlist, user, claimToken, invite } = await inviteOnly();
    // O ouvinte do convite começa em START; o do cookie, num aparelho antigo, começou 1 dia antes.
    await startListener(playlist.slug, START, null, deviceA(claimToken));
    const cookieToken = newToken();
    await listenersRepo.insert(db, {
      playlistId: playlist.id,
      tokenHash: hashToken(cookieToken),
      startedAt: at(START.getTime() - DAY),
    });
    const found = await findListener(playlist, cookieToken, invite);
    expect(found?.startedAt.toISOString()).toBe(at(START.getTime() - DAY).toISOString());
    // Sem o cookie, o do convite.
    const viaInvite = await findListener(playlist, null, await inviteRow(invite.id));
    expect(viaInvite?.startedAt.toISOString()).toBe(START.toISOString());
    // E uma pessoa sem o cookie vê o dia do convite (3 faixas em LATER), não o do aparelho antigo (4).
    const onB = await getListenerPage(playlist.slug, LATER, null, deviceB(user.id));
    if (onB.kind !== "ready") throw new Error("esperava ready");
    expect(onB.tracks.filter((track) => track.phase === "released").length).toBe(3);
    const withCookie = await getListenerPage(playlist.slug, LATER, cookieToken, deviceB(user.id));
    if (withCookie.kind !== "ready") throw new Error("esperava ready");
    expect(withCookie.tracks.filter((track) => track.phase === "released").length).toBe(4);
  });

  it("dois aparelhos começando ao mesmo tempo com o mesmo convite criam um ouvinte só", async () => {
    const { playlist, user, claimToken, invite } = await inviteOnly();
    const results = await Promise.all([
      startListener(playlist.slug, START, null, deviceA(claimToken)),
      startListener(playlist.slug, START, null, deviceB(user.id)),
      startListener(playlist.slug, START, null, deviceB(user.id)),
    ]);
    expect(results.map((result) => result.kind).sort()).toEqual([
      "already-started",
      "already-started",
      "started",
    ]);
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
    expect((await inviteRow(invite.id)).listenerId).not.toBeNull();
  });

  it("sem convite (playlist aberta, sem resgate) tudo como antes: o ouvinte é só o do cookie", async () => {
    const playlist = await seedPlaylist({ ...present });
    const anonymous: ListenerWho = { userId: null, claimToken: null };
    const one = await startListener(playlist.slug, START, null, anonymous);
    const two = await startListener(playlist.slug, START, null, anonymous);
    if (one.kind !== "started" || two.kind !== "started") throw new Error("esperava started");
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(2);
    expect(await db.select().from(invites)).toHaveLength(0);
  });

  it("numa playlist aberta, quem tem convite também segue a conta (o convite guarda o ouvinte)", async () => {
    const { playlist, user, claimToken, invite } = await inviteOnly({}, "link");
    await startListener(playlist.slug, START, null, deviceA(claimToken));
    expect((await inviteRow(invite.id)).listenerId).not.toBeNull();
    const onB = await getListenerPage(playlist.slug, LATER, null, deviceB(user.id));
    expect(onB.kind).toBe("ready");
  });

  it("o ouvinte que o convite aponta tem de ser desta playlist (a de outra não vale)", async () => {
    const { playlist, invite } = await inviteOnly();
    const other = await seedPlaylist({ ...present });
    const foreign = await listenersRepo.insert(db, {
      playlistId: other.id,
      tokenHash: hashToken(newToken()),
      startedAt: START,
    });
    expect(await findListener(playlist, null, { listenerId: foreign.id })).toBeUndefined();
    expect(await listenersRepo.findById(db, playlist.id, foreign.id)).toBeUndefined();
    expect(await listenersRepo.findById(db, other.id, foreign.id)).toMatchObject({
      id: foreign.id,
    });
    void invite;
  });

  it("calendário fixo: o convite não muda nada (nem grava ouvinte, nem o segue)", async () => {
    const playlist = await seedPlaylist({ audience: "invite" });
    const user = await usersRepo.insert(db, { email: "fixa@exemplo.com", displayName: "F" });
    // Um ouvinte da playlist que o convite aponta: no calendário fixo ele não existe para ninguém.
    const stray = await listenersRepo.insert(db, {
      playlistId: playlist.id,
      tokenHash: hashToken(newToken()),
      startedAt: START,
    });
    const invite = await invitesRepo.insert(db, {
      playlistId: playlist.id,
      code: newToken(),
      status: "claimed",
      claimedAt: START,
      claimedUserId: user.id,
      claimTokenHash: hashToken(newToken()),
      listenerId: stray.id,
    });
    expect(await startListener(playlist.slug, START, null, deviceB(user.id))).toEqual({
      kind: "not-per-listener",
    });
    expect(await findListener(playlist, null, invite)).toBeUndefined();
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
  });

  it("revogado entre o portão e a trava: não começa e não cria ouvinte", async () => {
    const { playlist, user, claimToken, invite } = await inviteOnly();
    await invitesRepo.update(db, invite.id, { status: "revoked" });
    expect(await startListener(playlist.slug, START, null, deviceB(user.id))).toEqual({
      kind: "forbidden",
    });
    expect(await startListener(playlist.slug, START, null, deviceA(claimToken))).toEqual({
      kind: "forbidden",
    });
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(0);
  });
});

describe("avisos e respostas seguem o ouvinte do convite", () => {
  it("o aviso pedido no aparelho B (sem o cookie do ouvinte) guarda o ouvinte e o convite", async () => {
    const { playlist, user, claimToken, invite } = await inviteOnly();
    await startListener(playlist.slug, START, null, deviceA(claimToken));
    const listener = (await inviteRow(invite.id)).listenerId;

    expect(await subscribe(playlist.slug, sub(1), LATER, null, "pt-BR", deviceB(user.id))).toEqual({
      kind: "subscribed",
    });
    const [row] = await db.select().from(pushSubscriptions);
    expect(row).toMatchObject({
      listenerId: listener,
      inviteId: invite.id,
      lastNotifiedPosition: 3,
    });
  });

  it("sem ouvinte nem cookie, o aviso continua pedindo “começar” (needs-start)", async () => {
    const { playlist, user } = await inviteOnly();
    expect(await subscribe(playlist.slug, sub(2), START, null, "pt-BR", deviceB(user.id))).toEqual({
      kind: "needs-start",
    });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("numa playlist de calendário fixo o aviso também anota o convite", async () => {
    const playlist = await seedPlaylist({ audience: "invite" });
    const user = await usersRepo.insert(db, { email: "fixa2@exemplo.com", displayName: "F" });
    const invite = await invitesRepo.insert(db, {
      playlistId: playlist.id,
      code: newToken(),
      status: "claimed",
      claimedAt: START,
      claimedUserId: user.id,
      claimTokenHash: hashToken(newToken()),
    });
    await subscribe(playlist.slug, sub(3), LATER, null, "pt-BR", deviceB(user.id));
    const [row] = await db.select().from(pushSubscriptions);
    expect(row).toMatchObject({ listenerId: null, inviteId: invite.id });
  });

  it("quem assina sem convite (playlist aberta) não anota convite nenhum", async () => {
    const playlist = await seedPlaylist();
    await subscribe(playlist.slug, sub(4), LATER, null, "pt-BR");
    const [row] = await db.select().from(pushSubscriptions);
    expect(row!.inviteId).toBeNull();
  });

  it("assinar de novo o mesmo aparelho atualiza o convite da linha (e sem convite, solta)", async () => {
    // Playlist aberta: o convite é só um a mais; o mesmo aparelho pode assinar com ele e depois sem ele.
    const { playlist, claimToken, invite } = await inviteOnly({}, "link");
    const started = await startListener(playlist.slug, START, null, deviceA(claimToken));
    if (started.kind !== "started") throw new Error("esperava started");
    await subscribe(playlist.slug, sub(5), LATER, started.token, "pt-BR", deviceA(claimToken));
    let rows = await db.select().from(pushSubscriptions);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.inviteId).toBe(invite.id);

    // Agora sem o cookie do convite: a mesma linha deixa de apontar para ele (revogá-lo já não a apagaria).
    await subscribe(playlist.slug, sub(5), LATER, started.token, "pt-BR");
    rows = await db.select().from(pushSubscriptions);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.inviteId).toBeNull();
  });

  it("a resposta a uma faixa já liberada vale no aparelho B, que só tem a conta", async () => {
    const { playlist, user, claimToken } = await inviteOnly();
    await startListener(playlist.slug, START, null, deviceA(claimToken));
    const body = { body: "Obrigada por esta." };
    // A faixa 3 chegou em LATER para o ouvinte do convite; a 4, não.
    expect(await createReply(playlist.slug, 3, body, LATER, null, deviceB(user.id))).toEqual({
      kind: "created",
    });
    expect(await createReply(playlist.slug, 4, body, LATER, null, deviceB(user.id))).toEqual({
      kind: "not-found",
    });
  });

  it("sem ouvinte (ninguém começou), responder dá 404 como antes", async () => {
    const { playlist, user } = await inviteOnly();
    expect(
      await createReply(playlist.slug, 1, { body: "Oi" }, LATER, null, deviceB(user.id)),
    ).toEqual({ kind: "not-found" });
  });
});

describe("revogar e reabrir soltam o ouvinte e apagam os avisos", () => {
  /** Um convite resgatado de verdade (pelo serviço), o ouvinte começado e um aviso pedido. */
  async function started() {
    const playlist = await seedPlaylist({
      ...present,
      audience: "invite",
      editTokenHash: hashToken(EDIT),
    });
    const key = tokenKey(EDIT);
    await generateInvites(key, { count: 2 }, START);
    const [first, second] = await invitesRepo.listByPlaylist(db, playlist.id);
    const claimed = await claimInvite(first!.invite.code, { userId: null, claimTokens: [] }, START);
    if (claimed.kind !== "ok" || !claimed.claimToken) throw new Error("esperava ok com token");
    const who = deviceA(claimed.claimToken);
    const result = await startListener(playlist.slug, START, null, who);
    if (result.kind !== "started") throw new Error("esperava started");
    await subscribe(playlist.slug, sub(10), LATER, result.token, "pt-BR", who);
    // O aviso de outro convite, que nada disto toca.
    const otherToken = newToken();
    await invitesRepo.update(db, second!.invite.id, {
      status: "claimed",
      claimedAt: START,
      claimTokenHash: hashToken(otherToken),
    });
    const otherWho = deviceA(otherToken);
    const otherStart = await startListener(playlist.slug, START, null, otherWho);
    if (otherStart.kind !== "started") throw new Error("esperava started");
    await subscribe(playlist.slug, sub(11), LATER, otherStart.token, "pt-BR", otherWho);
    return { playlist, key, who, first: first!.invite, second: second!.invite };
  }

  it("revogar: o ouvinte sai do convite, o aviso some, e o do outro convite fica", async () => {
    const { key, first, second } = await started();
    expect((await inviteRow(first.id)).listenerId).not.toBeNull();
    expect(await db.select().from(pushSubscriptions)).toHaveLength(2);

    await revokeInvite(key, first.id, LATER);

    const row = await inviteRow(first.id);
    expect(row).toMatchObject({ status: "revoked", listenerId: null });
    const left = await db.select().from(pushSubscriptions);
    expect(left.map((s) => s.inviteId)).toEqual([second.id]);
    // O do outro convite segue com o ouvinte.
    expect((await inviteRow(second.id)).listenerId).not.toBeNull();
  });

  it("reabrir: o convite volta a pendente sem ouvinte; quem o abrir depois começa do zero, em outro dia", async () => {
    const { playlist, key, first } = await started();
    await reopenInvite(key, first.id, LATER);
    expect(await inviteRow(first.id)).toMatchObject({ status: "pending", listenerId: null });
    expect((await db.select().from(pushSubscriptions)).every((s) => s.inviteId !== first.id)).toBe(
      true,
    );

    // Outra pessoa abre o mesmo convite, em outro aparelho: não herda o dia de quem tinha, e começa o seu agora.
    const claim = await claimInvite(first.code, { userId: null, claimTokens: [] }, LATER);
    if (claim.kind !== "ok" || !claim.claimToken) throw new Error("esperava ok com token");
    const who = deviceA(claim.claimToken);
    expect((await getListenerPage(playlist.slug, LATER, null, who)).kind).toBe("needs-start");
    expect((await startListener(playlist.slug, LATER, null, who)).kind).toBe("started");
    const page = await getListenerPage(playlist.slug, LATER, null, who);
    if (page.kind !== "ready") throw new Error("esperava ready");
    expect(page.tracks.filter((track) => track.phase === "released").length).toBe(1);
  });

  it("quem teve o convite revogado perde o acesso, mesmo com o cookie do ouvinte", async () => {
    const { playlist, key, who, first } = await started();
    await revokeInvite(key, first.id, LATER);
    expect(await getListenerPage(playlist.slug, LATER, null, who)).toMatchObject({
      kind: "forbidden",
    });
  });
});

describe("o resgate adota o ouvinte do aparelho (D-029)", () => {
  /** Uma playlist do modo presente que era aberta: o aparelho A começou com o cookie, e só depois ela virou só para convidados. */
  async function startedBeforeTheInvite() {
    const playlist = await seedPlaylist({ ...present, audience: "link" });
    const started = await startListener(playlist.slug, START, null);
    if (started.kind !== "started") throw new Error("esperava started");
    const [listener] = await db
      .select()
      .from(listeners)
      .where(eq(listeners.playlistId, playlist.id));
    await db.update(playlists).set({ audience: "invite" }).where(eq(playlists.id, playlist.id));
    const user = await usersRepo.insert(db, {
      email: `a${newToken()}@exemplo.com`,
      displayName: "A",
    });
    const [invite] = await invitesRepo.insertMany(db, [
      { playlistId: playlist.id, code: newToken(), status: "pending" },
    ]);
    return { playlist, user, invite: invite!, listener: listener!, cookieToken: started.token };
  }

  const claimWith = (
    code: string,
    userId: string | null,
    cookies: Record<string, string> = {},
    claimTokens: string[] = [],
  ) => claimInvite(code, { userId, claimTokens, listenerTokenFor: (slug) => cookies[slug] }, LATER);

  it("o convite herda o ouvinte do cookie, e a conta, em outro aparelho, vê o mesmo dia", async () => {
    const { playlist, user, invite, listener, cookieToken } = await startedBeforeTheInvite();
    const result = await claimWith(invite.code, user.id, { [playlist.slug]: cookieToken });
    expect(result.kind).toBe("ok");
    expect((await inviteRow(invite.id)).listenerId).toBe(listener.id);

    // O aparelho B (só a conta) vê o dia do ouvinte que já tinha começado, e não um dia 1 novo.
    const found = await findListener(playlist, null, await inviteRow(invite.id));
    expect(found?.id).toBe(listener.id);
    const onB = await getListenerPage(playlist.slug, LATER, null, deviceB(user.id));
    if (onB.kind !== "ready") throw new Error("esperava ready");
    expect(onB.tracks.filter((track) => track.phase === "released").length).toBe(3);
    // E começar de novo, lá, é "já começou": nenhum ouvinte novo.
    expect(await startListener(playlist.slug, LATER, null, deviceB(user.id))).toEqual({
      kind: "already-started",
    });
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
  });

  it("sem o cookie do ouvinte, o convite fica sem ouvinte, como antes; sem `listenerTokenFor`, também", async () => {
    const first = await startedBeforeTheInvite();
    await claimWith(first.invite.code, first.user.id);
    expect((await inviteRow(first.invite.id)).listenerId).toBeNull();

    const second = await startedBeforeTheInvite();
    await claimInvite(second.invite.code, { userId: null, claimTokens: [] }, LATER);
    expect((await inviteRow(second.invite.id)).listenerId).toBeNull();
  });

  it("um token que não é de um ouvinte desta playlist não é adotado: forma errada, de outra playlist ou inventado", async () => {
    const { playlist, invite } = await startedBeforeTheInvite();
    const other = await seedPlaylist({ ...present });
    const foreign = await startListener(other.slug, START, null);
    if (foreign.kind !== "started") throw new Error("esperava started");

    for (const token of ["curto", "%".repeat(24), newToken(), foreign.token]) {
      await claimWith(invite.code, null, { [playlist.slug]: token });
      const row = await inviteRow(invite.id);
      // Cada tentativa gasta o convite; reabre para a seguinte.
      expect(row.listenerId, token).toBeNull();
      await db
        .update(invites)
        .set({ status: "pending", claimedAt: null, claimTokenHash: null })
        .where(eq(invites.id, invite.id));
    }
  });

  it("só no modo presente: no calendário fixo o convite não ganha ouvinte", async () => {
    const { playlist, user, invite, cookieToken } = await startedBeforeTheInvite();
    await db.update(playlists).set({ calendarMode: "fixed" }).where(eq(playlists.id, playlist.id));
    await claimWith(invite.code, user.id, { [playlist.slug]: cookieToken });
    expect((await inviteRow(invite.id)).listenerId).toBeNull();
  });

  it("um ouvinte já usado por outro convite não é adotado de novo", async () => {
    const { playlist, user, invite, listener, cookieToken } = await startedBeforeTheInvite();
    const [taken] = await invitesRepo.insertMany(db, [
      {
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: START,
        claimTokenHash: hashToken(newToken()),
        listenerId: listener.id,
      },
    ]);
    await claimWith(invite.code, user.id, { [playlist.slug]: cookieToken });
    expect((await inviteRow(invite.id)).listenerId).toBeNull();
    expect((await inviteRow(taken!.id)).listenerId).toBe(listener.id);
  });

  it("um convite que já aponta para um ouvinte (um pendente nunca aponta; é a defesa) mantém o seu", async () => {
    const { playlist, user, invite, cookieToken } = await startedBeforeTheInvite();
    const other = await listenersRepo.insert(db, {
      playlistId: playlist.id,
      tokenHash: hashToken(newToken()),
      startedAt: START,
    });
    await db.update(invites).set({ listenerId: other.id }).where(eq(invites.id, invite.id));
    await claimWith(invite.code, user.id, { [playlist.slug]: cookieToken });
    expect((await inviteRow(invite.id)).listenerId).toBe(other.id);
  });
});
