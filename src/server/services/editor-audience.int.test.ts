import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { pushSubscriptions } from "../db/schema";
import { resetEnvForTests } from "../env";
import { tokenKey } from "../http/editor-key";
import { HttpError } from "../http/errors";
import { playlistPatch } from "../http/schemas";
import * as playlistsRepo from "../repos/playlists";
import { hashToken } from "../security/tokens";
import { DAY, T0, at, seedPlaylist } from "../test/fixtures";
import { createPlaylist, getEditor, updatePlaylist } from "./editor";
import { subscribe } from "./push";

// A audiência da playlist (T127, D8): `link` (padrão) ou `invite`, mudada pelo editor.

const NOW = at(T0 + DAY + 3_600_000);
const BEFORE = at(T0 - 30 * DAY);

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function draft() {
  const { editToken } = await createPlaylist({ timezone: "UTC" }, BEFORE);
  return { editToken, key: tokenKey(editToken) };
}
const rowOf = async (editToken: string) =>
  (await playlistsRepo.findByEditTokenHash(db, hashToken(editToken)))!;

describe("audience no editor", () => {
  it("nasce `link` (como sempre) e a EditorView diz qual é", async () => {
    const { key, editToken } = await draft();
    expect((await getEditor(key, BEFORE)).playlist.audience).toBe("link");
    expect((await rowOf(editToken)).audience).toBe("link");
  });

  it("o PATCH muda para `invite` e volta, e a view acompanha", async () => {
    const { key, editToken } = await draft();
    expect((await updatePlaylist(key, { audience: "invite" }, BEFORE)).playlist.audience).toBe(
      "invite",
    );
    expect((await rowOf(editToken)).audience).toBe("invite");
    expect((await updatePlaylist(key, { audience: "link" }, BEFORE)).playlist.audience).toBe(
      "link",
    );
  });

  it("mudar só a audiência não mexe no resto da playlist", async () => {
    const { key } = await draft();
    await updatePlaylist(key, { title: "Meu título", description: "Minha descrição" }, BEFORE);
    const view = await updatePlaylist(key, { audience: "invite" }, BEFORE);
    expect(view.playlist).toMatchObject({ title: "Meu título", description: "Minha descrição" });
  });

  it("é permitido numa publicada e numa pausada: a audiência não trava como o calendário", async () => {
    const playlist = await seedPlaylist({
      status: "published",
      editTokenHash: hashToken("A".repeat(24)),
    });
    const key = tokenKey("A".repeat(24));
    expect((await updatePlaylist(key, { audience: "invite" }, NOW)).playlist.audience).toBe(
      "invite",
    );
    await playlistsRepo.update(db, playlist.id, { status: "paused" });
    expect((await updatePlaylist(key, { audience: "link" }, NOW)).playlist.audience).toBe("link");
  });

  it("numa removida pela moderação é 410", async () => {
    await seedPlaylist({ status: "removed", editTokenHash: hashToken("B".repeat(24)) });
    const error = await updatePlaylist(tokenKey("B".repeat(24)), { audience: "invite" }, NOW).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 410 });
  });
});

describe("o corpo do PATCH", () => {
  it("aceita `link` e `invite`; qualquer outro valor é erro", () => {
    expect(playlistPatch.safeParse({ audience: "link" }).success).toBe(true);
    expect(playlistPatch.safeParse({ audience: "invite" }).success).toBe(true);
    for (const audience of ["", "public", "INVITE", "private", null, 1, true, ["invite"]]) {
      expect(playlistPatch.safeParse({ audience }).success, JSON.stringify(audience)).toBe(false);
    }
  });
});

describe("passar a só convidados tira os avisos de quem assinou antes", () => {
  const sub = (n: number) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/audiencia-${n}`,
    keys: { p256dh: `p256dh-${n}`, auth: `auth-${n}` },
  });

  it("as assinaturas dessa playlist somem; as das outras ficam", async () => {
    const mine = await seedPlaylist({ editTokenHash: hashToken("C".repeat(24)) });
    const other = await seedPlaylist();
    await subscribe(mine.slug, sub(1), NOW);
    await subscribe(mine.slug, sub(2), NOW);
    await subscribe(other.slug, sub(3), NOW);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(3);

    await updatePlaylist(tokenKey("C".repeat(24)), { audience: "invite" }, NOW);
    const left = await db.select().from(pushSubscriptions);
    expect(left).toHaveLength(1);
    expect(left[0]!.playlistId).toBe(other.id);
  });

  it("voltar a `link`, ou repetir `invite`, não apaga mais nada", async () => {
    const mine = await seedPlaylist({ editTokenHash: hashToken("D".repeat(24)) });
    const key = tokenKey("D".repeat(24));
    await updatePlaylist(key, { audience: "invite" }, NOW);
    // Já só para convidados: uma assinatura nova (inserida direto) sobrevive a outro `invite`.
    await db.insert(pushSubscriptions).values({
      playlistId: mine.id,
      listenerId: null,
      endpoint: sub(9).endpoint,
      p256dh: "a",
      auth: "b",
      locale: "pt-BR",
      lastNotifiedPosition: 0,
    });
    await updatePlaylist(key, { audience: "invite" }, NOW);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
    await updatePlaylist(key, { audience: "link" }, NOW);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
  });

  it("um PATCH sem audiência não mexe nas assinaturas", async () => {
    const mine = await seedPlaylist({ editTokenHash: hashToken("E".repeat(24)) });
    await subscribe(mine.slug, sub(5), NOW);
    await updatePlaylist(tokenKey("E".repeat(24)), { title: "Novo título" }, NOW);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
  });
});
