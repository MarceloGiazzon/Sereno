import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { playlists, pushSubscriptions } from "../db/schema";
import { resetEnvForTests } from "../env";
import { tokenKey } from "../http/editor-key";
import { HttpError } from "../http/errors";
import { notifyReleases } from "../jobs/notify-releases";
import * as playlistsRepo from "../repos/playlists";
import { hashToken } from "../security/tokens";
import { DAY, T0, at, noteBody, secrets, seedPlaylist } from "../test/fixtures";
import {
  addTrack,
  createPlaylist,
  deletePlaylist,
  deleteTrack,
  getEditor,
  publish,
  unpublish,
  updatePlaylist,
} from "./editor";
import { getListenerPage, getNoteState, startListener } from "./listener";
import { subscribe, unsubscribe, type PushPayload, type PushSender, type PushTarget } from "./push";
import { createReply } from "./replies";
import { createReport } from "./reports";

// Despublicar é pausar (T126, D7): a playlist continua no mesmo endereço, as travas de edição ficam como as de uma
// publicada, o ouvinte só vê que ela está pausada, e os avisos param.

const BEFORE = at(T0 - 30 * DAY);
const DAY_TWO = at(T0 + DAY + 3_600_000);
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

async function fails(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error, `esperava ${status} ${code}`).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status, code });
}

/** Uma playlist publicada pelo editor, com `n` faixas, no calendário dos testes. */
async function published(n = 3) {
  const { editToken } = await createPlaylist({ timezone: "UTC" }, BEFORE);
  const key = tokenKey(editToken);
  await updatePlaylist(
    key,
    { title: "Doze canções", releaseTime: "00:00", startDate: "2026-12-01" },
    BEFORE,
  );
  for (let i = 1; i <= n; i++) await addTrack(key, { url: yt(i) }, BEFORE);
  const view = await publish(key, BEFORE);
  return { key, editToken, slug: view.playlist.slug };
}
const rowOf = async (editToken: string) =>
  (await playlistsRepo.findByEditTokenHash(db, hashToken(editToken)))!;

describe("unpublish", () => {
  it("pausa uma publicada: status paused, o mesmo slug e a mesma data de publicação", async () => {
    const { key, editToken, slug } = await published();
    const before = await rowOf(editToken);

    const view = await unpublish(key, BEFORE);
    expect(view.playlist.status).toBe("paused");
    expect(view.playlist.slug).toBe(slug);
    // O endereço continua: a página mostra que está pausada.
    expect(view.playlist.publicUrl).toBe(`https://sereno.example.com/p/${slug}`);

    const after = await rowOf(editToken);
    expect(after.status).toBe("paused");
    expect(after.slug).toBe(before.slug);
    expect(after.publishedAt?.getTime()).toBe(before.publishedAt?.getTime());
  });

  it("só de uma publicada: rascunho e pausada dão 409; removida, 410; token errado, 404", async () => {
    const draft = await createPlaylist({ timezone: "UTC" }, BEFORE);
    await fails(unpublish(tokenKey(draft.editToken), BEFORE), 409, "LOCKED");

    const { key, editToken } = await published();
    await unpublish(key, BEFORE);
    await fails(unpublish(key, BEFORE), 409, "LOCKED");

    await db
      .update(playlists)
      .set({ status: "removed" })
      .where(eq(playlists.editTokenHash, hashToken(editToken)));
    await fails(unpublish(key, BEFORE), 410, "GONE");

    await fails(unpublish(tokenKey("x".repeat(24)), BEFORE), 404, "NOT_FOUND");
  });

  it("a mensagem do 409 é a de error.cannotUnpublish", async () => {
    const draft = await createPlaylist({ timezone: "UTC" }, BEFORE);
    const error = await unpublish(tokenKey(draft.editToken), BEFORE).catch((e: unknown) => e);
    expect(error).toMatchObject({ key: "error.cannotUnpublish" });
  });

  it("duas pausas ao mesmo tempo: uma passa e as outras dão 409", async () => {
    const { key } = await published();
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => unpublish(key, BEFORE)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) {
      if (r.status === "rejected") expect(r.reason).toMatchObject({ status: 409 });
    }
  });
});

describe("publicar de novo", () => {
  it("volta a published no mesmo endereço e com a mesma data de publicação", async () => {
    const { key, editToken, slug } = await published();
    const first = await rowOf(editToken);
    await unpublish(key, BEFORE);

    const later = at(T0 + 3 * DAY);
    const view = await publish(key, later);
    expect(view.playlist.status).toBe("published");
    expect(view.playlist.slug).toBe(slug);

    const row = await rowOf(editToken);
    expect(row.status).toBe("published");
    expect(row.slug).toBe(first.slug);
    // Não é uma publicação nova: a data é a primeira.
    expect(row.publishedAt?.getTime()).toBe(first.publishedAt?.getTime());
  });

  it("publicar uma publicada continua sem mudar nada (idempotente)", async () => {
    const { key, editToken } = await published();
    const first = await rowOf(editToken);
    await publish(key, at(T0 + DAY));
    const row = await rowOf(editToken);
    expect(row.publishedAt?.getTime()).toBe(first.publishedAt?.getTime());
    expect(row.slug).toBe(first.slug);
  });

  it("ida e volta repetidas não mexem no slug", async () => {
    const { key, slug } = await published();
    for (let i = 0; i < 3; i++) {
      await unpublish(key, BEFORE);
      expect((await publish(key, BEFORE)).playlist.slug).toBe(slug);
    }
  });
});

describe("as travas de edição de uma pausada são as de uma publicada (D7)", () => {
  it("o calendário trava depois que a faixa 1 chegou, pausada ou não", async () => {
    const { key } = await published();
    await unpublish(key, DAY_TWO);
    expect((await getEditor(key, DAY_TWO)).playlist.calendarEditable).toBe(false);
    await fails(updatePlaylist(key, { startDate: "2026-12-25" }, DAY_TWO), 409, "LOCKED");
    // Antes de qualquer revelação ainda dá para mexer, como numa publicada.
    expect((await getEditor(key, BEFORE)).playlist.calendarEditable).toBe(true);
  });

  it("as faixas já liberadas continuam travadas e as outras editáveis, igual ao que era publicada", async () => {
    const { key } = await published(5);
    const live = (await getEditor(key, DAY_TWO)).tracks.map((t) => t.editable);
    await unpublish(key, DAY_TWO);
    const view = await getEditor(key, DAY_TWO);
    // As faixas 1 e 2 já chegaram; a 3 está em revelação (editável, menos o bilhete) e as outras estão fechadas.
    expect(view.tracks.map((t) => t.editable)).toEqual([false, false, true, true, true]);
    expect(view.tracks.map((t) => t.editable)).toEqual(live);
    const [first, , , fourth] = view.tracks;
    await fails(deleteTrack(key, first!.id, DAY_TWO), 409, "LOCKED");
    expect((await deleteTrack(key, fourth!.id, DAY_TWO)).tracks).toHaveLength(4);
  });

  it("o título continua obrigatório: apagar o título de uma pausada dá 400", async () => {
    const { key } = await published();
    await unpublish(key, BEFORE);
    await fails(updatePlaylist(key, { title: "   " }, BEFORE), 400, "VALIDATION");
    expect((await updatePlaylist(key, { title: "Outro nome" }, BEFORE)).playlist.title).toBe(
      "Outro nome",
    );
  });

  it("só no ar o título é obrigatório: num rascunho dá para esvaziá-lo", async () => {
    const draft = await createPlaylist({ timezone: "UTC" }, BEFORE);
    const key = tokenKey(draft.editToken);
    await updatePlaylist(key, { title: "Algo" }, BEFORE);
    expect((await updatePlaylist(key, { title: "" }, BEFORE)).playlist.title).toBe("");
  });

  it("apagar uma pausada apaga a playlist", async () => {
    const { key, editToken } = await published();
    await unpublish(key, BEFORE);
    await deletePlaylist(key);
    expect(await playlistsRepo.findByEditTokenHash(db, hashToken(editToken))).toBeUndefined();
  });
});

describe("o que o ouvinte vê de uma pausada", () => {
  it("a página devolve só o título: nenhum outro campo, nenhuma faixa, nenhum texto", async () => {
    const playlist = await seedPlaylist({
      status: "paused",
      title: "Doze canções",
      description: "DESCRICAO_SECRETA",
      creatorName: "CRIADOR_SECRETO",
    });
    const result = await getListenerPage(playlist.slug, DAY_TWO);
    expect(result).toEqual({ kind: "paused", title: "Doze canções" });

    const json = JSON.stringify(result);
    for (const n of [1, 2, 3, 4, 5]) {
      for (const secret of [
        ...secrets(n),
        noteBody(n),
        `SEGREDO_LETRA_${n}`,
        `SEGREDO_TRADUCAO_${n}`,
        `SEGREDO_CIFRA_${n}`,
      ]) {
        expect(json).not.toContain(secret);
      }
    }
    expect(json).not.toContain("DESCRICAO_SECRETA");
    expect(json).not.toContain("CRIADOR_SECRETO");
    expect(Object.keys(result).sort()).toEqual(["kind", "title"]);
  });

  it("a mesma playlist publicada de novo mostra a página inteira", async () => {
    const playlist = await seedPlaylist({ status: "paused" });
    await db.update(playlists).set({ status: "published" }).where(eq(playlists.id, playlist.id));
    expect((await getListenerPage(playlist.slug, DAY_TWO)).kind).toBe("ready");
  });

  it("a nota, o começo, a resposta e a denúncia são 404, como num rascunho", async () => {
    const playlist = await seedPlaylist({ status: "paused", repliesEnabled: true });
    const notFound = { kind: "not-found" };
    expect(await getNoteState(playlist.slug, 2, DAY_TWO)).toEqual(notFound);
    expect(await startListener(playlist.slug, DAY_TWO)).toEqual(notFound);
    expect(await createReply(playlist.slug, 1, { body: "oi" }, DAY_TWO)).toEqual(notFound);
    expect(await createReport(playlist.slug, { reason: "spam" })).toEqual(notFound);
  });

  it("assinar o aviso é 404, e cancelar continua dando certo", async () => {
    const playlist = await seedPlaylist();
    const target: PushTarget = {
      endpoint: "https://fcm.googleapis.com/fcm/send/pausa-1",
      p256dh: "p256dh-pausa",
      auth: "auth-pausa",
    };
    const input = { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } };
    expect(await subscribe(playlist.slug, input, DAY_TWO)).toEqual({ kind: "subscribed" });

    await db.update(playlists).set({ status: "paused" }).where(eq(playlists.id, playlist.id));
    expect(
      await subscribe(playlist.slug, { ...input, endpoint: `${input.endpoint}-2` }, DAY_TWO),
    ).toEqual({ kind: "not-found" });
    // Quem já tinha assinado pode cancelar enquanto está pausada.
    expect(await unsubscribe(playlist.slug, input.endpoint)).toEqual({ kind: "ok" });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("slug inexistente e rascunho continuam 404; removida, 410", async () => {
    expect(await getListenerPage("nao-existe-aaaa1111", DAY_TWO)).toEqual({ kind: "not-found" });
    const draft = await seedPlaylist({ status: "draft" });
    expect(await getListenerPage(draft.slug, DAY_TWO)).toEqual({ kind: "not-found" });
    const removed = await seedPlaylist({ status: "removed" });
    expect(await getListenerPage(removed.slug, DAY_TWO)).toEqual({ kind: "gone" });
  });
});

describe("os avisos de uma pausada (notifyReleases)", () => {
  function fakeSender() {
    const calls: { target: PushTarget; payload: PushPayload }[] = [];
    const send: PushSender = async (target, payload) => {
      calls.push({ target, payload });
      return "sent";
    };
    return { send, calls };
  }
  const target: PushTarget = {
    endpoint: "https://fcm.googleapis.com/fcm/send/pausa-aviso",
    p256dh: "p256dh-aviso",
    auth: "auth-aviso",
  };
  const input = { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } };

  it("uma pausada não recebe aviso; publicada de novo, a faixa devida sai", async () => {
    const playlist = await seedPlaylist();
    // Assina quando só a faixa 1 chegou; a faixa 2 chega 24 h depois.
    await subscribe(playlist.slug, input, at(T0 + 3_600_000));

    await db.update(playlists).set({ status: "paused" }).where(eq(playlists.id, playlist.id));
    const paused = fakeSender();
    expect(await notifyReleases(at(T0 + DAY + 3_600_000), paused.send)).toMatchObject({ sent: 0 });
    expect(paused.calls).toHaveLength(0);

    await db.update(playlists).set({ status: "published" }).where(eq(playlists.id, playlist.id));
    const resumed = fakeSender();
    expect(await notifyReleases(at(T0 + DAY + 3_600_000), resumed.send)).toMatchObject({ sent: 1 });
    expect(resumed.calls).toHaveLength(1);
    expect(resumed.calls[0]!.payload.tag).toBe(playlist.slug);
  });

  it("a pausada de um aparelho não impede o aviso de outra playlist dele", async () => {
    const paused = await seedPlaylist({ title: "Pausada" });
    const live = await seedPlaylist({ title: "No ar" });
    await subscribe(paused.slug, input, at(T0 + 3_600_000));
    await subscribe(live.slug, input, at(T0 + 3_600_000));
    await db.update(playlists).set({ status: "paused" }).where(eq(playlists.id, paused.id));

    const { send, calls } = fakeSender();
    expect(await notifyReleases(at(T0 + DAY + 3_600_000), send)).toMatchObject({ sent: 1 });
    expect(calls.map((c) => c.payload.tag)).toEqual([live.slug]);
  });
});
