import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "../auth/sessions";
import { db } from "../db/client";
import { resetEnvForTests } from "../env";
import { resolveEditorKey, tokenKey, type EditorKey } from "../http/editor-key";
import { HttpError } from "../http/errors";
import * as playlistsRepo from "../repos/playlists";
import * as usersRepo from "../repos/users";
import { hashToken } from "../security/tokens";
import { DAY, T0, at } from "../test/fixtures";
import {
  addTrack,
  attachPlaylist,
  createPlaylist,
  deletePlaylist,
  getEditor,
  publish,
  updatePlaylist,
} from "./editor";
import { exportPlaylist } from "./export";
import { duplicatePlaylist, importPlaylist } from "./import";
import { getPreview } from "./preview";

const NOW = at(T0 - 30 * DAY);
const yt = (n: number) => `https://www.youtube.com/watch?v=vid${String(n).padStart(8, "0")}`;

beforeEach(() => {
  vi.stubEnv("SERENO_FAKE_OEMBED", "1");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function account(email: string) {
  const user = await usersRepo.insert(db, {
    email,
    passwordHash: "x",
    displayName: "Conta",
    emailVerifiedAt: NOW,
  });
  return { user, session: await createSession(db, user.id, NOW) };
}

const idOf = async (token: string) =>
  (await playlistsRepo.findByEditTokenHash(db, hashToken(token)))!.id;
const ownerOf = async (token: string) =>
  (await playlistsRepo.findByEditTokenHash(db, hashToken(token)))!.ownerUserId;

async function fails(promise: Promise<unknown>, status: number, code: string, key?: string) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error, `esperava ${status} ${code}`).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status, code, ...(key ? { key } : {}) });
}

/** Uma playlist da conta `userId`, criada logada, com título, calendário e `tracks` faixas. */
async function ownedBy(userId: string, tracks = 2) {
  const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW, userId);
  const key = tokenKey(editToken, userId);
  await updatePlaylist(key, { releaseTime: "00:00", startDate: "2026-12-01", title: "Dez" }, NOW);
  for (let n = 1; n <= tracks; n++) await addTrack(key, { url: yt(n) }, NOW);
  return { editToken, id: await idOf(editToken) };
}
const ownerKey = (id: string, userId: string): EditorKey => ({
  kind: "owner",
  playlistId: id,
  userId,
});

describe("criar com a sessão", () => {
  it("a playlist nasce da conta e o link de edição vem do mesmo jeito", async () => {
    const { user } = await account("ana@exemplo.com");
    const created = await createPlaylist({ timezone: "UTC" }, NOW, user.id);
    expect(created.editToken).toMatch(/^[0-9a-zA-Z]{24}$/);
    expect(await ownerOf(created.editToken)).toBe(user.id);
  });

  it("sem sessão a playlist não tem dono", async () => {
    const created = await createPlaylist({ timezone: "UTC" }, NOW);
    expect(await ownerOf(created.editToken)).toBeNull();
  });

  it("CREATE_REQUIRES_ACCOUNT=1: sem sessão 403 ACCOUNT_REQUIRED; logado, cria", async () => {
    vi.stubEnv("CREATE_REQUIRES_ACCOUNT", "1");
    resetEnvForTests();
    await fails(createPlaylist({ timezone: "UTC" }, NOW), 403, "ACCOUNT_REQUIRED");
    await fails(createPlaylist({ timezone: "UTC" }, NOW, null), 403, "ACCOUNT_REQUIRED");
    const { user } = await account("ana@exemplo.com");
    const created = await createPlaylist({ timezone: "UTC" }, NOW, user.id);
    expect(await ownerOf(created.editToken)).toBe(user.id);
  });
});

describe("o dono edita pelo id da playlist", () => {
  it("lê, edita, publica, pré-visualiza e exporta como pelo token", async () => {
    const { user } = await account("ana@exemplo.com");
    const { id } = await ownedBy(user.id);
    const key = ownerKey(id, user.id);

    const view = await getEditor(key, NOW);
    expect(view.playlist.title).toBe("Dez");
    expect(view.access).toEqual({ via: "owner", owned: true, canAttach: false });

    const edited = await updatePlaylist(key, { title: "Dezembro" }, NOW);
    expect(edited.playlist.title).toBe("Dezembro");
    expect(edited.access.via).toBe("owner");

    const added = await addTrack(key, { url: yt(9) }, NOW);
    expect(added.tracks).toHaveLength(3);

    expect((await publish(key, NOW)).playlist.status).toBe("published");
    const preview = await getPreview(key, "1");
    expect(preview.kind).toBe("ok");
    expect((await exportPlaylist(key)).file.title).toBe("Dezembro");
  });

  it("apagar pelo id apaga a playlist; o token deixa de abrir", async () => {
    const { user } = await account("ana@exemplo.com");
    const { id, editToken } = await ownedBy(user.id, 1);
    await deletePlaylist(ownerKey(id, user.id));
    await fails(getEditor(tokenKey(editToken), NOW), 404, "NOT_FOUND");
    await fails(getEditor(ownerKey(id, user.id), NOW), 404, "NOT_FOUND");
  });

  it("outra conta com o mesmo id: 404, em cada operação, e nada muda", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const { id, editToken } = await ownedBy(ana.user.id);
    const intruder = ownerKey(id, bia.user.id);

    await fails(getEditor(intruder, NOW), 404, "NOT_FOUND");
    await fails(updatePlaylist(intruder, { title: "Invadida" }, NOW), 404, "NOT_FOUND");
    await fails(addTrack(intruder, { url: yt(7) }, NOW), 404, "NOT_FOUND");
    await fails(publish(intruder, NOW), 404, "NOT_FOUND");
    await fails(deletePlaylist(intruder), 404, "NOT_FOUND");
    await fails(exportPlaylist(intruder), 404, "NOT_FOUND");
    expect(await getPreview(intruder, "1")).toEqual({ kind: "not-found" });
    await fails(duplicatePlaylist(intruder, "pt-BR", NOW), 404, "NOT_FOUND");

    const view = await getEditor(tokenKey(editToken), NOW);
    expect(view.playlist.title).toBe("Dez");
    expect(view.tracks).toHaveLength(2);
  });

  it("um id que não existe dá o mesmo 404 de um id de outra conta", async () => {
    const { user } = await account("ana@exemplo.com");
    const missing = ownerKey("3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f", user.id);
    await fails(getEditor(missing, NOW), 404, "NOT_FOUND");
  });

  it("uma playlist sem dono não abre por id, nem para quem tem sessão", async () => {
    const { user } = await account("ana@exemplo.com");
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    await fails(getEditor(ownerKey(await idOf(editToken), user.id), NOW), 404, "NOT_FOUND");
  });
});

describe("EditorView.access pelo token", () => {
  it("sem sessão: nem dono nem pode guardar", async () => {
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    expect((await getEditor(tokenKey(editToken), NOW)).access).toEqual({
      via: "token",
      owned: false,
      canAttach: false,
    });
  });

  it("com sessão e sem dono: pode guardar", async () => {
    const { user } = await account("ana@exemplo.com");
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    expect((await getEditor(tokenKey(editToken, user.id), NOW)).access).toEqual({
      via: "token",
      owned: false,
      canAttach: true,
    });
  });

  it("a dona abrindo pelo link: dona, e não há o que guardar", async () => {
    const { user } = await account("ana@exemplo.com");
    const { editToken } = await ownedBy(user.id);
    expect((await getEditor(tokenKey(editToken, user.id), NOW)).access).toEqual({
      via: "token",
      owned: true,
      canAttach: false,
    });
  });

  it("outra conta abrindo pelo link: o link vale, mas não é dona e não pode guardar", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const { editToken } = await ownedBy(ana.user.id);
    expect((await getEditor(tokenKey(editToken, bia.user.id), NOW)).access).toEqual({
      via: "token",
      owned: false,
      canAttach: false,
    });
  });
});

describe("playlistsRepo.setOwner", () => {
  it("só dá a playlist enquanto ela não tem dono: a segunda tentativa não faz nada", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    const id = await idOf(editToken);
    expect((await playlistsRepo.setOwner(db, id, ana.user.id))?.ownerUserId).toBe(ana.user.id);
    expect(await playlistsRepo.setOwner(db, id, bia.user.id)).toBeUndefined();
    expect(await playlistsRepo.setOwner(db, id, ana.user.id)).toBeUndefined();
    expect(await ownerOf(editToken)).toBe(ana.user.id);
  });
});

describe("attachPlaylist", () => {
  it("dá a playlist à conta; depois ela abre por id e o token continua valendo", async () => {
    const { user } = await account("ana@exemplo.com");
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    const view = await attachPlaylist(tokenKey(editToken, user.id), NOW);
    expect(view.access).toEqual({ via: "token", owned: true, canAttach: false });
    expect(await ownerOf(editToken)).toBe(user.id);
    expect((await getEditor(ownerKey(await idOf(editToken), user.id), NOW)).access.via).toBe(
      "owner",
    );
    expect((await getEditor(tokenKey(editToken), NOW)).playlist.status).toBe("draft");
  });

  it("de novo, pela mesma conta: não muda nada (idempotente)", async () => {
    const { user } = await account("ana@exemplo.com");
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    await attachPlaylist(tokenKey(editToken, user.id), NOW);
    const again = await attachPlaylist(tokenKey(editToken, user.id), NOW);
    expect(again.access.owned).toBe(true);
    expect(await ownerOf(editToken)).toBe(user.id);
  });

  it("já é de outra conta: 409 e o dono não muda", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const { editToken } = await ownedBy(ana.user.id);
    await fails(
      attachPlaylist(tokenKey(editToken, bia.user.id), NOW),
      409,
      "LOCKED",
      "error.ownedByOther",
    );
    expect(await ownerOf(editToken)).toBe(ana.user.id);
  });

  it("sem sessão: 401; token errado: 404; chave de dono: 404", async () => {
    const { user } = await account("ana@exemplo.com");
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    await fails(attachPlaylist(tokenKey(editToken), NOW), 401, "UNAUTHENTICATED");
    await fails(attachPlaylist(tokenKey("x".repeat(24), user.id), NOW), 404, "NOT_FOUND");
    await fails(attachPlaylist(ownerKey(await idOf(editToken), user.id), NOW), 404, "NOT_FOUND");
    expect(await ownerOf(editToken)).toBeNull();
  });

  it("a dona abrindo pelo id não tem o que guardar: 404, e nada muda", async () => {
    const { user } = await account("ana@exemplo.com");
    const { id, editToken } = await ownedBy(user.id);
    await fails(attachPlaylist(ownerKey(id, user.id), NOW), 404, "NOT_FOUND");
    expect(await ownerOf(editToken)).toBe(user.id);
  });

  it("duas contas ao mesmo tempo: só uma leva a playlist", async () => {
    const accounts = await Promise.all(
      Array.from({ length: 8 }, (_, i) => account(`conta${i}@exemplo.com`)),
    );
    const { editToken } = await createPlaylist({ timezone: "UTC" }, NOW);
    const results = await Promise.allSettled(
      accounts.map(({ user }) => attachPlaylist(tokenKey(editToken, user.id), NOW)),
    );
    const winners = results.flatMap((r, i) =>
      r.status === "fulfilled" ? [accounts[i]!.user.id] : [],
    );
    expect(winners).toHaveLength(1);
    for (const r of results) {
      if (r.status === "rejected") expect(r.reason).toMatchObject({ status: 409, code: "LOCKED" });
    }
    expect(await ownerOf(editToken)).toBe(winners[0]);
  });
});

const FILE = {
  title: "Doze canções",
  timezone: "UTC",
  releaseTime: "00:00",
  startDate: "2026-12-01",
  tracks: [{ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "A", artist: "B" }],
};

describe("importar e duplicar com a sessão", () => {
  it("importar logado: a playlist é da conta; sem sessão, sem dono", async () => {
    const { user } = await account("ana@exemplo.com");
    const mine = await importPlaylist({ file: FILE }, "pt-BR", NOW, user.id);
    expect(await ownerOf(mine.editToken)).toBe(user.id);
    const anonymous = await importPlaylist({ file: FILE }, "pt-BR", NOW);
    expect(await ownerOf(anonymous.editToken)).toBeNull();
  });

  it("CREATE_REQUIRES_ACCOUNT=1: importar sem sessão é 403, e nada é criado", async () => {
    vi.stubEnv("CREATE_REQUIRES_ACCOUNT", "1");
    resetEnvForTests();
    await fails(importPlaylist({ file: FILE }, "pt-BR", NOW), 403, "ACCOUNT_REQUIRED");
    expect(await db.query.playlists.findMany()).toHaveLength(0);
  });

  it("duplicar: a cópia é da conta da sessão de quem pediu, mesmo aberta pelo link", async () => {
    const ana = await account("ana@exemplo.com");
    const bia = await account("bia@exemplo.com");
    const { editToken } = await ownedBy(ana.user.id);

    const byLink = await duplicatePlaylist(tokenKey(editToken, bia.user.id), "pt-BR", NOW);
    expect(await ownerOf(byLink.editToken)).toBe(bia.user.id);

    const byOwner = await duplicatePlaylist(
      ownerKey(await idOf(editToken), ana.user.id),
      "pt-BR",
      NOW,
    );
    expect(await ownerOf(byOwner.editToken)).toBe(ana.user.id);

    const anonymous = await duplicatePlaylist(tokenKey(editToken), "pt-BR", NOW);
    expect(await ownerOf(anonymous.editToken)).toBeNull();
  });

  it("CREATE_REQUIRES_ACCOUNT=1: duplicar sem sessão é 403", async () => {
    const { user } = await account("ana@exemplo.com");
    const { editToken } = await ownedBy(user.id);
    vi.stubEnv("CREATE_REQUIRES_ACCOUNT", "1");
    resetEnvForTests();
    await fails(duplicatePlaylist(tokenKey(editToken), "pt-BR", NOW), 403, "ACCOUNT_REQUIRED");
    const copy = await duplicatePlaylist(tokenKey(editToken, user.id), "pt-BR", NOW);
    expect(await ownerOf(copy.editToken)).toBe(user.id);
  });
});

describe("resolveEditorKey leva ao mesmo editor", () => {
  it("o id com a sessão da dona abre o editor dela", async () => {
    const { user, session } = await account("ana@exemplo.com");
    const { id } = await ownedBy(user.id);
    const key = await resolveEditorKey(id, session, NOW);
    expect((await getEditor(key, NOW)).playlist.title).toBe("Dez");
  });
});
