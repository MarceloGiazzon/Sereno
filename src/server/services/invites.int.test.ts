import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { invites, playlists, pushSubscriptions } from "../db/schema";
import { resetEnvForTests } from "../env";
import { tokenKey } from "../http/editor-key";
import { HttpError } from "../http/errors";
import * as invitesRepo from "../repos/invites";
import * as listenersRepo from "../repos/listeners";
import * as usersRepo from "../repos/users";
import { hashToken, newToken } from "../security/tokens";
import { DAY, T0, at, seedPlaylist } from "../test/fixtures";
import { attachClaims } from "./accounts";
import { listenerAccess } from "./access";
import { getEditor } from "./editor";
import {
  claimInvite,
  generateInvites,
  inspectInvite,
  reopenInvite,
  revokeInvite,
  updateInviteLabel,
} from "./invites";

// Convites (T128, 12 · 8.7, 8.8 e 11.6): quem cria gera, nomeia, revoga e reabre; quem recebe abre uma vez.

const NOW = at(T0 + DAY + 3_600_000);
const EDIT = "AbCdEfGhIjKlMnOpQrStUvWx";
const NOBODY = { userId: null, claimTokens: [] as string[] };

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

/** Uma playlist só para convidados, com o link de edição conhecido. */
async function inviteOnly(over: Partial<typeof playlists.$inferInsert> = {}) {
  const playlist = await seedPlaylist(
    { audience: "invite", editTokenHash: hashToken(EDIT), ...over },
    3,
  );
  return { playlist, key: tokenKey(EDIT) };
}

async function fails(promise: Promise<unknown>, status: number, code: string, key?: string) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error, `esperava ${status} ${code}`).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status, code, ...(key ? { key } : {}) });
}

const rowsOf = (playlistId: string) =>
  db.select().from(invites).where(eq(invites.playlistId, playlistId)).orderBy(invites.createdAt);
const account = (email = "ana@exemplo.com", displayName = "Ana Souza") =>
  usersRepo.insert(db, { email, displayName });

/** Gera um convite e devolve a linha. */
async function oneInvite(key: ReturnType<typeof tokenKey>, playlistId: string, label = "") {
  await generateInvites(key, label ? { labels: [label] } : { count: 1 }, NOW);
  const rows = await rowsOf(playlistId);
  return rows[rows.length - 1]!;
}

describe("gerar convites", () => {
  it("por nomes: um convite por nome, aparado, os vazios saem; cada um com um código novo", async () => {
    const { playlist, key } = await inviteOnly();
    const view = await generateInvites(key, { labels: ["  Ana  ", "", "   ", "Bia", "\t"] }, NOW);
    expect(view.invites.items.map((i) => i.label)).toEqual(["Ana", "Bia"]);
    const rows = await rowsOf(playlist.id);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.code).toMatch(/^[0-9a-zA-Z]{24}$/);
    expect(new Set(rows.map((r) => r.code)).size).toBe(2);
    expect(rows.every((r) => r.status === "pending" && r.claimedAt === null)).toBe(true);
  });

  it("por quantidade: convites sem nome", async () => {
    const { playlist, key } = await inviteOnly();
    const view = await generateInvites(key, { count: 3 }, NOW);
    expect(view.invites.items).toHaveLength(3);
    expect(view.invites.items.every((i) => i.label === "")).toBe(true);
    expect(await rowsOf(playlist.id)).toHaveLength(3);
  });

  it("só nomes vazios não gera nada (400), e uma playlist de outra pessoa não é tocada", async () => {
    const { playlist, key } = await inviteOnly();
    await fails(
      generateInvites(key, { labels: ["", "  "] }, NOW),
      400,
      "VALIDATION",
      "error.inviteLabels",
    );
    expect(await rowsOf(playlist.id)).toHaveLength(0);
  });

  it("o teto conta só os convites desta playlist, e a lista do editor mostra só os dela", async () => {
    const { playlist, key } = await inviteOnly();
    const other = await seedPlaylist({ audience: "invite" });
    await invitesRepo.insertMany(
      db,
      Array.from({ length: 150 }, (_, i) => ({
        playlistId: other.id,
        code: newToken(),
        label: `alheio ${i}`,
      })),
    );
    // 100 da outra playlist não contam: aqui ainda cabem os 200.
    for (let i = 0; i < 4; i++) await generateInvites(key, { count: 50 }, NOW);
    expect(await rowsOf(playlist.id)).toHaveLength(200);
    const view = await getEditor(key, NOW);
    expect(view.invites.items).toHaveLength(200);
    expect(view.invites.items.some((i) => i.label.startsWith("alheio"))).toBe(false);
    expect(await rowsOf(other.id)).toHaveLength(150);
  });

  it("o teto é de 200 por playlist, de qualquer estado: passar dele é 409 LIMIT e não gera nenhum", async () => {
    const { playlist, key } = await inviteOnly();
    for (let i = 0; i < 4; i++) await generateInvites(key, { count: 50 }, NOW);
    expect(await rowsOf(playlist.id)).toHaveLength(200);
    await fails(generateInvites(key, { count: 1 }, NOW), 409, "LIMIT", "error.inviteLimit");
    // Um revogado continua contando.
    const [first] = await rowsOf(playlist.id);
    await revokeInvite(key, first!.id, NOW);
    await fails(generateInvites(key, { count: 1 }, NOW), 409, "LIMIT");
    expect(await rowsOf(playlist.id)).toHaveLength(200);
  });

  it("o lote que passaria de 200 não gera nem um", async () => {
    const { playlist, key } = await inviteOnly();
    for (let i = 0; i < 3; i++) await generateInvites(key, { count: 50 }, NOW);
    await generateInvites(key, { count: 45 }, NOW);
    await fails(generateInvites(key, { count: 10 }, NOW), 409, "LIMIT");
    expect(await rowsOf(playlist.id)).toHaveLength(195);
    await generateInvites(key, { count: 5 }, NOW); // 200 certinho passa
    expect(await rowsOf(playlist.id)).toHaveLength(200);
  });

  it("um rascunho também gera; uma removida pela moderação, 410", async () => {
    const { playlist, key } = await inviteOnly({ status: "draft" });
    await generateInvites(key, { count: 1 }, NOW);
    expect(await rowsOf(playlist.id)).toHaveLength(1);
    await db.update(playlists).set({ status: "removed" }).where(eq(playlists.id, playlist.id));
    await fails(generateInvites(key, { count: 1 }, NOW), 410, "GONE");
  });

  it("token de edição errado: 404", async () => {
    await inviteOnly();
    await fails(generateInvites(tokenKey("x".repeat(24)), { count: 1 }, NOW), 404, "NOT_FOUND");
  });
});

describe("a EditorView mostra os convites a quem cria", () => {
  it("o link com o código, o estado e quem abriu (conta pelo nome, aparelho sem nome)", async () => {
    const { playlist, key } = await inviteOnly();
    await generateInvites(key, { labels: ["Ana", "Bia", "Cris"] }, NOW);
    const [a, b] = await rowsOf(playlist.id);
    const user = await account();
    await claimInvite(a!.code, { userId: user.id, claimTokens: [] }, NOW);
    await claimInvite(b!.code, NOBODY, NOW);

    const view = await getEditor(key, NOW);
    expect(view.invites.max).toBe(200);
    const [ia, ib, ic] = view.invites.items;
    expect(ia).toMatchObject({
      label: "Ana",
      url: `https://sereno.example.com/c/${a!.code}`,
      status: "claimed",
      claimedAt: NOW.toISOString(),
      claimedBy: { kind: "account", displayName: "Ana Souza" },
    });
    expect(ib).toMatchObject({ label: "Bia", status: "claimed", claimedBy: { kind: "device" } });
    expect(ic).toMatchObject({
      label: "Cris",
      status: "pending",
      claimedAt: null,
      claimedBy: null,
    });
  });

  it("nunca o hash do token do aparelho, o id da conta ou o do ouvinte", async () => {
    const { playlist, key } = await inviteOnly();
    await generateInvites(key, { count: 1 }, NOW);
    const [row] = await rowsOf(playlist.id);
    const user = await account();
    await claimInvite(row!.code, { userId: user.id, claimTokens: [] }, NOW);
    const text = JSON.stringify(await getEditor(key, NOW));
    const [after] = await rowsOf(playlist.id);
    expect(text).not.toContain(after!.claimTokenHash!);
    expect(text).not.toContain(user.id);
    expect(text).not.toContain("claimTokenHash");
    expect(text).not.toContain("claimedUserId");
    expect(text).not.toContain("listenerId");
  });

  it("sem convites, a lista vem vazia (e o teto)", async () => {
    const { key } = await inviteOnly();
    expect((await getEditor(key, NOW)).invites).toEqual({ max: 200, items: [] });
  });

  it("dentro de um lote, na ordem em que os nomes foram escritos", async () => {
    const { key } = await inviteOnly();
    const names = Array.from({ length: 12 }, (_, i) => `pessoa ${i}`);
    await generateInvites(key, { labels: names }, NOW);
    expect((await getEditor(key, NOW)).invites.items.map((i) => i.label)).toEqual(names);
  });

  it("do mais antigo ao mais novo", async () => {
    const { key } = await inviteOnly();
    await generateInvites(key, { labels: ["primeiro"] }, at(T0));
    await generateInvites(key, { labels: ["segundo"] }, at(T0 + 1000));
    expect((await getEditor(key, NOW)).invites.items.map((i) => i.label)).toEqual([
      "primeiro",
      "segundo",
    ]);
  });
});

describe("o nome de um convite", () => {
  it("muda o `para quem`, aparado (pode ficar vazio)", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id, "Ana");
    const view = await updateInviteLabel(key, invite.id, "  Ana Maria  ", NOW);
    expect(view.invites.items[0]!.label).toBe("Ana Maria");
    expect((await updateInviteLabel(key, invite.id, "", NOW)).invites.items[0]!.label).toBe("");
  });

  it("o convite de outra playlist, ou que não existe, é 404 e nada muda", async () => {
    const { playlist, key } = await inviteOnly();
    const mine = await oneInvite(key, playlist.id, "minha");
    const other = await seedPlaylist({ audience: "invite" });
    const [theirs] = await invitesRepo.insertMany(db, [
      { playlistId: other.id, code: newToken(), label: "alheia" },
    ]);
    await fails(updateInviteLabel(key, theirs!.id, "invadida", NOW), 404, "NOT_FOUND");
    await fails(
      updateInviteLabel(key, "3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f", "x", NOW),
      404,
      "NOT_FOUND",
    );
    expect((await rowsOf(other.id))[0]!.label).toBe("alheia");
    expect((await rowsOf(playlist.id))[0]!.id).toBe(mine.id);
  });
});

describe("abrir o convite (claimInvite)", () => {
  it("logado: o convite fica ligado à conta E ao aparelho (token novo)", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const user = await account();
    const result = await claimInvite(invite.code, { userId: user.id, claimTokens: [] }, NOW);
    expect(result).toMatchObject({ kind: "ok", slug: playlist.slug });
    const token = (result as { claimToken: string }).claimToken;
    expect(token).toMatch(/^[0-9a-zA-Z]{24}$/);
    const [row] = await rowsOf(playlist.id);
    expect(row).toMatchObject({
      status: "claimed",
      claimedUserId: user.id,
      claimTokenHash: hashToken(token),
    });
    expect(row!.claimedAt?.getTime()).toBe(NOW.getTime());
    // O token em texto nunca fica no banco.
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("sem conta: só o aparelho, e o convite dá acesso por ele", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const result = await claimInvite(invite.code, NOBODY, NOW);
    expect(result.kind).toBe("ok");
    const token = (result as { claimToken: string }).claimToken;
    const [row] = await rowsOf(playlist.id);
    expect(row).toMatchObject({ status: "claimed", claimedUserId: null });
    expect(await listenerAccess(db, playlist, { userId: null, claimToken: token })).toMatchObject({
      ok: true,
    });
  });

  it("de novo, no mesmo aparelho: ok sem token novo; pela mesma conta, também", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const user = await account();
    const first = await claimInvite(invite.code, { userId: user.id, claimTokens: [] }, NOW);
    const token = (first as { claimToken: string }).claimToken;

    expect(await claimInvite(invite.code, { userId: null, claimTokens: [token] }, NOW)).toEqual({
      kind: "ok",
      slug: playlist.slug,
      claimToken: null,
    });
    expect(await claimInvite(invite.code, { userId: user.id, claimTokens: [] }, NOW)).toEqual({
      kind: "ok",
      slug: playlist.slug,
      claimToken: null,
    });
    // O aparelho tem vários cookies de convite (de outras playlists): vale se um deles é deste convite.
    expect(
      await claimInvite(
        invite.code,
        { userId: null, claimTokens: [newToken(), token, newToken()] },
        NOW,
      ),
    ).toMatchObject({ kind: "ok", claimToken: null });
    // E nada mudou no convite.
    const [row] = await rowsOf(playlist.id);
    expect(row!.claimTokenHash).toBe(hashToken(token));
  });

  it("por outra pessoa: INVITE_USED, e o convite continua de quem abriu primeiro", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const first = await account();
    const second = await account("bia@exemplo.com", "Bia");
    const opened = await claimInvite(invite.code, { userId: first.id, claimTokens: [] }, NOW);
    const [before] = await rowsOf(playlist.id);

    expect(await claimInvite(invite.code, NOBODY, NOW)).toEqual({ kind: "used" });
    expect(await claimInvite(invite.code, { userId: second.id, claimTokens: [] }, NOW)).toEqual({
      kind: "used",
    });
    expect(
      await claimInvite(invite.code, { userId: null, claimTokens: [newToken()] }, NOW),
    ).toEqual({ kind: "used" });
    const [after] = await rowsOf(playlist.id);
    expect(after).toMatchObject({
      claimedUserId: first.id,
      claimTokenHash: before!.claimTokenHash,
    });
    expect((opened as { claimToken: string }).claimToken).toBeDefined();
  });

  it("DUAS pessoas ao mesmo tempo, sem cookie nem conta: exatamente uma abre (com token), as outras `used`", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const results = await Promise.all(
      Array.from({ length: 8 }, () => claimInvite(invite.code, NOBODY, NOW)),
    );
    const opened = results.filter((r) => r.kind === "ok");
    expect(opened).toHaveLength(1);
    expect((opened[0] as { claimToken: string | null }).claimToken).toBeTruthy();
    expect(results.filter((r) => r.kind === "used")).toHaveLength(7);
    const [row] = await rowsOf(playlist.id);
    expect(row!.claimTokenHash).toBe(hashToken((opened[0] as { claimToken: string }).claimToken));
  });

  it("código fora do formato, inexistente ou revogado: not-found, sem ir ao banco quando nem tem forma", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    for (const code of ["", "curto", "x".repeat(25), "%".repeat(24), "' OR 1=1 --"]) {
      expect(await claimInvite(code, NOBODY, NOW), code).toEqual({ kind: "not-found" });
    }
    expect(await claimInvite("x".repeat(24), NOBODY, NOW)).toEqual({ kind: "not-found" });
    await revokeInvite(key, invite.id, NOW);
    expect(await claimInvite(invite.code, NOBODY, NOW)).toEqual({ kind: "not-found" });
  });

  it("rascunho: not-published; removida: not-found; pausada abre", async () => {
    const { playlist, key } = await inviteOnly({ status: "draft" });
    const invite = await oneInvite(key, playlist.id);
    expect(await claimInvite(invite.code, NOBODY, NOW)).toEqual({ kind: "not-published" });
    await db.update(playlists).set({ status: "paused" }).where(eq(playlists.id, playlist.id));
    expect((await claimInvite(invite.code, NOBODY, NOW)).kind).toBe("ok");
    const second = await oneInvite(key, playlist.id);
    await db.update(playlists).set({ status: "removed" }).where(eq(playlists.id, playlist.id));
    expect(await claimInvite(second.code, NOBODY, NOW)).toEqual({ kind: "not-found" });
  });

  it("um convite aberto só pela conta (sem token de aparelho no banco): vale para ela, `used` para os outros, sem erro", async () => {
    const { playlist } = await inviteOnly();
    const owner = await account();
    const [invite] = await invitesRepo.insertMany(db, [
      {
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: NOW,
        claimedUserId: owner.id,
      },
    ]);
    expect(
      await claimInvite(invite!.code, { userId: null, claimTokens: [newToken()] }, NOW),
    ).toEqual({ kind: "used" });
    expect(await claimInvite(invite!.code, { userId: owner.id, claimTokens: [] }, NOW)).toEqual({
      kind: "ok",
      slug: playlist.slug,
      claimToken: null,
    });
    expect(await inspectInvite(invite!.code, { userId: null, claimTokens: [newToken()] })).toEqual({
      kind: "used",
    });
  });

  describe("quem já tem acesso por outro convite não gasta o segundo (D-028)", () => {
    const pendingOf = async (playlistId: string, code: string) =>
      (await rowsOf(playlistId)).find((row) => row.code === code)!;

    it("o aparelho com o cookie do primeiro: ok sem token, e o segundo continua pendente", async () => {
      const { playlist, key } = await inviteOnly();
      const first = await oneInvite(key, playlist.id, "A");
      const opened = await claimInvite(first.code, NOBODY, NOW);
      const token = (opened as { claimToken: string }).claimToken;
      const second = await oneInvite(key, playlist.id, "B");

      expect(await claimInvite(second.code, { userId: null, claimTokens: [token] }, NOW)).toEqual({
        kind: "ok",
        slug: playlist.slug,
        claimToken: null,
      });
      expect(await pendingOf(playlist.id, second.code)).toMatchObject({
        status: "pending",
        claimedAt: null,
        claimedUserId: null,
        claimTokenHash: null,
      });
      // E o segundo ainda serve a outra pessoa.
      const other = await claimInvite(second.code, NOBODY, NOW);
      expect((other as { claimToken: string | null }).claimToken).toBeTruthy();
    });

    it("a conta que abriu o primeiro, em outro aparelho: o mesmo", async () => {
      const { playlist, key } = await inviteOnly();
      const user = await account();
      const first = await oneInvite(key, playlist.id);
      await claimInvite(first.code, { userId: user.id, claimTokens: [] }, NOW);
      const second = await oneInvite(key, playlist.id);

      expect(
        await claimInvite(second.code, { userId: user.id, claimTokens: [] }, NOW),
      ).toMatchObject({ kind: "ok", claimToken: null });
      expect((await pendingOf(playlist.id, second.code)).status).toBe("pending");
    });

    it("o token vem entre os cookies de outras playlists, e um token com forma errada é ignorado", async () => {
      const { playlist, key } = await inviteOnly();
      const first = await oneInvite(key, playlist.id);
      const token = ((await claimInvite(first.code, NOBODY, NOW)) as { claimToken: string })
        .claimToken;
      const second = await oneInvite(key, playlist.id);
      const result = await claimInvite(
        second.code,
        { userId: null, claimTokens: ["curto", newToken(), token, "%".repeat(24)] },
        NOW,
      );
      expect(result).toMatchObject({ kind: "ok", claimToken: null });
      expect((await pendingOf(playlist.id, second.code)).status).toBe("pending");
    });

    it("o primeiro foi revogado ou reaberto: já não dá acesso, e o segundo é gasto como sempre", async () => {
      const { playlist, key } = await inviteOnly();
      const first = await oneInvite(key, playlist.id);
      const token = ((await claimInvite(first.code, NOBODY, NOW)) as { claimToken: string })
        .claimToken;
      const second = await oneInvite(key, playlist.id);
      await revokeInvite(key, first.id, NOW);

      const result = await claimInvite(second.code, { userId: null, claimTokens: [token] }, NOW);
      expect((result as { claimToken: string | null }).claimToken).toBeTruthy();
      expect((await pendingOf(playlist.id, second.code)).status).toBe("claimed");

      const third = await oneInvite(key, playlist.id);
      const reopenedToken = (result as { claimToken: string }).claimToken;
      await reopenInvite(key, second.id, NOW);
      const again = await claimInvite(
        third.code,
        { userId: null, claimTokens: [reopenedToken] },
        NOW,
      );
      expect((again as { claimToken: string | null }).claimToken).toBeTruthy();
    });

    it("o convite de OUTRA playlist não conta: o segundo é gasto", async () => {
      const { playlist, key } = await inviteOnly();
      const other = await seedPlaylist({ audience: "invite" }, 1);
      const [elsewhere] = await invitesRepo.insertMany(db, [
        { playlistId: other.id, code: newToken(), status: "pending" },
      ]);
      const token = ((await claimInvite(elsewhere!.code, NOBODY, NOW)) as { claimToken: string })
        .claimToken;
      const mine = await oneInvite(key, playlist.id);

      const result = await claimInvite(mine.code, { userId: null, claimTokens: [token] }, NOW);
      expect((result as { claimToken: string | null }).claimToken).toBeTruthy();
      expect((await pendingOf(playlist.id, mine.code)).status).toBe("claimed");
    });

    it("um convite que outra pessoa já abriu continua `used`, mesmo para quem tem acesso por outro", async () => {
      const { playlist, key } = await inviteOnly();
      const first = await oneInvite(key, playlist.id);
      const token = ((await claimInvite(first.code, NOBODY, NOW)) as { claimToken: string })
        .claimToken;
      const second = await oneInvite(key, playlist.id);
      await claimInvite(second.code, NOBODY, NOW);

      expect(await claimInvite(second.code, { userId: null, claimTokens: [token] }, NOW)).toEqual({
        kind: "used",
      });
    });
  });

  describe("resgates da mesma playlist ao mesmo tempo (D-032)", () => {
    it("a mesma conta abrindo dois convites juntos gasta um só; o outro continua pendente", async () => {
      const { playlist, key } = await inviteOnly();
      const user = await account();
      const first = await oneInvite(key, playlist.id, "A");
      const second = await oneInvite(key, playlist.id, "B");
      const who = { userId: user.id, claimTokens: [] as string[] };

      const results = await Promise.all([
        claimInvite(first.code, who, NOW),
        claimInvite(second.code, who, NOW),
      ]);

      expect(results.every((r) => r.kind === "ok")).toBe(true);
      const rows = await rowsOf(playlist.id);
      expect(rows.filter((row) => row.status === "claimed")).toHaveLength(1);
      expect(rows.filter((row) => row.status === "pending")).toHaveLength(1);
    });

    it("dois convites abertos juntos por pessoas diferentes, com o mesmo cookie de ouvinte: só um herda o ouvinte", async () => {
      const playlist = await seedPlaylist({
        audience: "invite",
        calendarMode: "per_listener",
        editTokenHash: hashToken(EDIT),
      });
      const key = tokenKey(EDIT);
      const listenerToken = newToken();
      const listener = await listenersRepo.insert(db, {
        playlistId: playlist.id,
        tokenHash: hashToken(listenerToken),
      });
      const first = await oneInvite(key, playlist.id, "A");
      const second = await oneInvite(key, playlist.id, "B");
      const ana = await account();
      const bia = await account("bia@exemplo.com", "Bia");
      const withCookie = (userId: string) => ({
        userId,
        claimTokens: [] as string[],
        listenerTokenFor: () => listenerToken,
      });

      await Promise.all([
        claimInvite(first.code, withCookie(ana.id), NOW),
        claimInvite(second.code, withCookie(bia.id), NOW),
      ]);

      const rows = await rowsOf(playlist.id);
      expect(rows.filter((row) => row.status === "claimed")).toHaveLength(2);
      expect(rows.filter((row) => row.listenerId === listener.id)).toHaveLength(1);
    });
  });

  it("uma conta com dois convites resgatados da mesma playlist: vale sempre o mais antigo", async () => {
    const { playlist } = await inviteOnly();
    const user = await account();
    const [newer, older] = await invitesRepo.insertMany(db, [
      {
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: at(T0 + 2 * DAY),
        claimedUserId: user.id,
        claimTokenHash: hashToken(newToken()),
      },
      {
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: at(T0 + DAY),
        claimedUserId: user.id,
        claimTokenHash: hashToken(newToken()),
      },
    ]);
    for (let i = 0; i < 5; i++) {
      const found = await invitesRepo.findClaimedFor(db, playlist.id, {
        userId: user.id,
        claimTokenHash: null,
      });
      expect(found?.id).toBe(older!.id);
    }
    expect(newer!.id).not.toBe(older!.id);
  });

  it("o convite de uma playlist não abre outra: o acesso é só dela", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const other = await seedPlaylist({ audience: "invite" });
    const result = await claimInvite(invite.code, NOBODY, NOW);
    const token = (result as { claimToken: string }).claimToken;
    expect(await listenerAccess(db, other, { userId: null, claimToken: token })).toEqual({
      ok: false,
    });
  });
});

describe("a página do convite só lê (D9)", () => {
  it("abrir a página muitas vezes (o robô de prévia) não muda nada", async () => {
    const { playlist, key } = await inviteOnly({ creatorName: "Ana" });
    const invite = await oneInvite(key, playlist.id);
    const before = await rowsOf(playlist.id);
    for (let i = 0; i < 5; i++) {
      expect(await inspectInvite(invite.code, NOBODY)).toEqual({
        kind: "pending",
        title: "Doze canções",
        from: "Ana",
      });
    }
    expect(await rowsOf(playlist.id)).toEqual(before);
    expect((await rowsOf(playlist.id))[0]!.status).toBe("pending");
  });

  it("cada estado: inválido, rascunho, pendente, é seu, já aberto", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    for (const code of ["", "curto", "x".repeat(24)]) {
      expect(await inspectInvite(code, NOBODY), code).toEqual({ kind: "invalid" });
    }
    const opened = await claimInvite(invite.code, NOBODY, NOW);
    const token = (opened as { claimToken: string }).claimToken;
    expect(await inspectInvite(invite.code, { userId: null, claimTokens: [token] })).toEqual({
      kind: "mine",
      slug: playlist.slug,
    });
    expect(await inspectInvite(invite.code, NOBODY)).toEqual({ kind: "used" });
    await revokeInvite(key, invite.id, NOW);
    expect(await inspectInvite(invite.code, { userId: null, claimTokens: [token] })).toEqual({
      kind: "invalid",
    });

    const draft = await seedPlaylist({ audience: "invite", status: "draft" });
    const [pending] = await invitesRepo.insertMany(db, [
      { playlistId: draft.id, code: newToken(), label: "" },
    ]);
    expect(await inspectInvite(pending!.code, NOBODY)).toEqual({ kind: "not-published" });
    await db.update(playlists).set({ status: "removed" }).where(eq(playlists.id, draft.id));
    expect(await inspectInvite(pending!.code, NOBODY)).toEqual({ kind: "invalid" });
  });

  it("de um convite pendente só o título e o nome de quem criou, nunca uma faixa", async () => {
    const { playlist, key } = await inviteOnly({ creatorName: null, description: "SEGREDO_DESC" });
    const invite = await oneInvite(key, playlist.id);
    const page = await inspectInvite(invite.code, NOBODY);
    expect(page).toEqual({ kind: "pending", title: "Doze canções", from: null });
    expect(JSON.stringify(page)).not.toContain("SEGREDO_");
  });
});

describe("revogar", () => {
  it("o convite deixa de valer, também para quem já abriu, que perde o acesso", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const opened = await claimInvite(invite.code, NOBODY, NOW);
    const token = (opened as { claimToken: string }).claimToken;
    const who = { userId: null, claimToken: token };
    expect(await listenerAccess(db, playlist, who)).toMatchObject({ ok: true });

    const view = await revokeInvite(key, invite.id, NOW);
    expect(view.invites.items[0]!.status).toBe("revoked");
    expect(await listenerAccess(db, playlist, who)).toEqual({ ok: false });
  });

  it("apaga os avisos pedidos por esse convite e só deles", async () => {
    const { playlist, key } = await inviteOnly();
    await generateInvites(key, { count: 2 }, NOW);
    const [a, b] = await rowsOf(playlist.id);
    const sub = (inviteId: string | null, n: number) => ({
      playlistId: playlist.id,
      listenerId: null,
      inviteId,
      endpoint: `https://fcm.googleapis.com/fcm/send/convite-${n}`,
      p256dh: "a",
      auth: "b",
      locale: "pt-BR",
      lastNotifiedPosition: 0,
    });
    await db.insert(pushSubscriptions).values([sub(a!.id, 1), sub(b!.id, 2), sub(null, 3)]);
    await revokeInvite(key, a!.id, NOW);
    const left = await db.select().from(pushSubscriptions);
    expect(left.map((s) => s.endpoint).sort()).toEqual([
      "https://fcm.googleapis.com/fcm/send/convite-2",
      "https://fcm.googleapis.com/fcm/send/convite-3",
    ]);
  });

  it("revogar de novo não faz nada; o de outra playlist e o que não existe são 404", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    await revokeInvite(key, invite.id, NOW);
    expect((await revokeInvite(key, invite.id, at(T0 + 5 * DAY))).invites.items[0]!.status).toBe(
      "revoked",
    );
    expect((await rowsOf(playlist.id))[0]!.updatedAt.getTime()).toBe(NOW.getTime());

    const other = await seedPlaylist({ audience: "invite" });
    const [theirs] = await invitesRepo.insertMany(db, [
      { playlistId: other.id, code: newToken(), label: "" },
    ]);
    await fails(revokeInvite(key, theirs!.id, NOW), 404, "NOT_FOUND");
    await fails(revokeInvite(key, "3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f", NOW), 404, "NOT_FOUND");
    expect((await rowsOf(other.id))[0]!.status).toBe("pending");
  });
});

describe("reabrir (R26-9)", () => {
  it("volta a pendente, zera tudo, e quem tinha perde o acesso; outra pessoa pode abrir", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id, "Ana");
    const user = await account();
    const opened = await claimInvite(invite.code, { userId: user.id, claimTokens: [] }, NOW);
    const token = (opened as { claimToken: string }).claimToken;

    const view = await reopenInvite(key, invite.id, NOW);
    expect(view.invites.items[0]).toMatchObject({
      label: "Ana",
      status: "pending",
      claimedAt: null,
      claimedBy: null,
    });
    const [row] = await rowsOf(playlist.id);
    expect(row).toMatchObject({
      status: "pending",
      claimedAt: null,
      claimedUserId: null,
      claimTokenHash: null,
      listenerId: null,
      code: invite.code, // o link é o mesmo
    });
    expect(await listenerAccess(db, playlist, { userId: user.id, claimToken: token })).toEqual({
      ok: false,
    });

    const other = await account("bia@exemplo.com", "Bia");
    expect((await claimInvite(invite.code, { userId: other.id, claimTokens: [] }, NOW)).kind).toBe(
      "ok",
    );
  });

  it("solta o ouvinte do modo presente que o convite tinha (T131 o liga; aqui só se confere que sai)", async () => {
    const { playlist, key } = await inviteOnly({ calendarMode: "per_listener" });
    const invite = await oneInvite(key, playlist.id);
    await claimInvite(invite.code, NOBODY, NOW);
    const listener = await listenersRepo.insert(db, {
      playlistId: playlist.id,
      tokenHash: hashToken(newToken()),
      startedAt: NOW,
    });
    await db.update(invites).set({ listenerId: listener.id }).where(eq(invites.id, invite.id));
    expect((await rowsOf(playlist.id))[0]!.listenerId).toBe(listener.id);

    await reopenInvite(key, invite.id, NOW);
    expect((await rowsOf(playlist.id))[0]!.listenerId).toBeNull();
  });

  it("só de um convite já aberto: pendente e revogado dão 409 LOCKED", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    await fails(reopenInvite(key, invite.id, NOW), 409, "LOCKED", "error.cannotReopen");
    await revokeInvite(key, invite.id, NOW);
    await fails(reopenInvite(key, invite.id, NOW), 409, "LOCKED", "error.cannotReopen");
  });

  it("apaga os avisos desse convite", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    await claimInvite(invite.code, NOBODY, NOW);
    await db.insert(pushSubscriptions).values({
      playlistId: playlist.id,
      listenerId: null,
      inviteId: invite.id,
      endpoint: "https://fcm.googleapis.com/fcm/send/reabrir",
      p256dh: "a",
      auth: "b",
      locale: "pt-BR",
      lastNotifiedPosition: 0,
    });
    await reopenInvite(key, invite.id, NOW);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("o convite de outra playlist é 404", async () => {
    const { key } = await inviteOnly();
    const other = await seedPlaylist({ audience: "invite" });
    const [theirs] = await invitesRepo.insertMany(db, [
      { playlistId: other.id, code: newToken(), label: "", status: "claimed", claimedAt: NOW },
    ]);
    await fails(reopenInvite(key, theirs!.id, NOW), 404, "NOT_FOUND");
    expect((await rowsOf(other.id))[0]!.status).toBe("claimed");
  });
});

describe("attachClaims (os convites abertos sem conta passam para a conta)", () => {
  it("passa o convite do aparelho para a conta e dá acesso em qualquer aparelho", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const opened = await claimInvite(invite.code, NOBODY, NOW);
    const token = (opened as { claimToken: string }).claimToken;
    const user = await account();

    expect(await attachClaims(db, user.id, [token], NOW)).toBe(1);
    expect((await rowsOf(playlist.id))[0]!.claimedUserId).toBe(user.id);
    expect(await listenerAccess(db, playlist, { userId: user.id, claimToken: null })).toMatchObject(
      {
        ok: true,
      },
    );
  });

  it("nunca rouba o convite de outra conta: com o token de outro aparelho, nada muda", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const owner = await account();
    const opened = await claimInvite(invite.code, { userId: owner.id, claimTokens: [] }, NOW);
    const token = (opened as { claimToken: string }).claimToken;
    const thief = await account("ladra@exemplo.com", "Ladra");

    expect(await attachClaims(db, thief.id, [token], NOW)).toBe(0);
    expect((await rowsOf(playlist.id))[0]!.claimedUserId).toBe(owner.id);
  });

  it("um convite reaberto não vem junto: o token dele já não vale", async () => {
    const { playlist, key } = await inviteOnly();
    const invite = await oneInvite(key, playlist.id);
    const opened = await claimInvite(invite.code, NOBODY, NOW);
    const token = (opened as { claimToken: string }).claimToken;
    await reopenInvite(key, invite.id, NOW);
    const user = await account();
    expect(await attachClaims(db, user.id, [token], NOW)).toBe(0);
    expect((await rowsOf(playlist.id))[0]!.claimedUserId).toBeNull();
  });
});
