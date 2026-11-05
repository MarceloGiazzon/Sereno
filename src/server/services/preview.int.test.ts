import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { listeners, playlists } from "../db/schema";
import { resetEnvForTests } from "../env";
import { hashToken } from "../security/tokens";
import { T0, at, noteBody, secrets, seedPlaylist } from "../test/fixtures";
import { PREVIEW_SLUG, clampDay, getPreview } from "./preview";
import type { ListenerView } from "../views/listener";
import { tokenKey } from "../http/editor-key";

const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";

/** O fixture grava um hash de mentira; a prévia procura pelo hash do token de verdade. */
async function seed(over: Parameters<typeof seedPlaylist>[0] = {}, tracks = 5) {
  const playlist = await seedPlaylist(over, tracks);
  await db
    .update(playlists)
    .set({ editTokenHash: hashToken(TOKEN) })
    .where(eq(playlists.id, playlist.id));
  return playlist;
}

const ready = (result: Awaited<ReturnType<typeof getPreview>>) => {
  if (result.kind !== "ok" || result.view.kind !== "ready")
    throw new Error("esperava uma prévia pronta");
  return { ...result, tracks: result.view.tracks, view: result.view };
};
const phases = (view: ListenerView) =>
  view.kind === "ready" ? view.tracks.map((track) => track.phase) : [];

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("clampDay", () => {
  it("só aceita um número inteiro de até 6 dígitos; o resto vira o dia 1; passa do fim, fica no último", () => {
    expect(clampDay("3", 5)).toBe(3);
    expect(clampDay("5", 5)).toBe(5);
    expect(clampDay("6", 5)).toBe(5);
    expect(clampDay("999999", 5)).toBe(5);
    for (const bad of [
      undefined,
      "",
      "0",
      "-2",
      "2.5",
      "abc",
      "1e3",
      " 2",
      "2 ",
      "9999999",
      3,
      null,
      ["2"],
    ]) {
      expect(clampDay(bad, 5), String(bad)).toBe(1);
    }
    expect(clampDay("1", 0)).toBe(1);
  });
});

describe("getPreview", () => {
  it("token que não existe ou de uma playlist removida: not-found", async () => {
    await seed({ status: "removed", removedAt: at(T0) });
    expect(await getPreview(tokenKey(TOKEN), "1")).toEqual({ kind: "not-found" });
    expect(await getPreview(tokenKey("outro-token-que-nao-existe-1"), "1")).toEqual({
      kind: "not-found",
    });
  });

  it("sem faixas: empty", async () => {
    await seed({}, 0);
    expect(await getPreview(tokenKey(TOKEN), "1")).toEqual({ kind: "empty" });
  });

  it("cada dia N: a faixa N em revelação (bilhete arrumado a ~60%), as de antes liberadas e as de depois fechadas", async () => {
    await seed();
    for (let day = 1; day <= 5; day++) {
      const result = ready(await getPreview(tokenKey(TOKEN), String(day)));
      expect(result.day).toBe(day);
      expect(result.days).toBe(5);
      expect(phases(result.view), `dia ${day}`).toEqual(
        [1, 2, 3, 4, 5].map((n) => (n < day ? "released" : n === day ? "revealing" : "locked")),
      );
      expect(result.view.playlist.releasedCount).toBe(day - 1);
    }
  });

  it("o bilhete em revelação vem arrumado pela metade; o das faixas liberadas, inteiro", async () => {
    await seed();
    const { tracks } = ready(await getPreview(tokenKey(TOKEN), "3"));
    const revealing = tracks[2]!;
    if (revealing.phase !== "revealing" || !revealing.reveal) throw new Error("sem revelação");
    expect(revealing.reveal.progress).toBeGreaterThan(0.4);
    expect(revealing.reveal.progress).toBeLessThan(0.8);
    expect(revealing.reveal.tokens).toHaveLength(noteBody(3).split(" ").length);
    const released = tracks[1]!;
    if (released.phase !== "released") throw new Error("devia estar liberada");
    expect(released.note).toBe(noteBody(2));
  });

  it("é o que o ouvinte veria: nada de faixa fechada além da posição e do dia", async () => {
    await seed();
    const { view } = ready(await getPreview(tokenKey(TOKEN), "2"));
    const json = JSON.stringify(view);
    for (const n of [3, 4, 5])
      for (const secret of secrets(n)) expect(json, secret).not.toContain(secret);
    // `revealStartAt` é só horário (T66): o mesmo que a rota do bilhete diz da faixa fechada.
    expect(Object.keys(view.tracks[3]!).sort()).toEqual([
      "phase",
      "position",
      "releaseAt",
      "revealStartAt",
    ]);
  });

  it("o slug é o da prévia, nunca o verdadeiro, e nada do token de edição sai", async () => {
    const playlist = await seed();
    const { view } = ready(await getPreview(tokenKey(TOKEN), "1"));
    expect(view.playlist.slug).toBe(PREVIEW_SLUG);
    expect(JSON.stringify(view)).not.toContain(playlist.slug);
    expect(JSON.stringify(view)).not.toContain(TOKEN);
    expect(JSON.stringify(view)).not.toContain(hashToken(TOKEN));
  });

  it("rascunho tem prévia (é para isso que ela existe); publicada também", async () => {
    await seed({ status: "draft", publishedAt: null });
    expect((await getPreview(tokenKey(TOKEN), "2")).kind).toBe("ok");
    await db.update(playlists).set({ status: "published" });
    expect((await getPreview(tokenKey(TOKEN), "2")).kind).toBe("ok");
  });

  it("não depende da hora de verdade nem de a playlist já ter começado", async () => {
    await seed({ startDate: "2031-01-01" });
    const first = phases(ready(await getPreview(tokenKey(TOKEN), "4")).view);
    await db.update(playlists).set({ startDate: "2001-01-01" });
    expect(phases(ready(await getPreview(tokenKey(TOKEN), "4")).view)).toEqual(first);
  });

  it("modo presente: a página já começada, com os dias desde a data de início, sem criar ouvinte", async () => {
    await seed({ calendarMode: "per_listener" });
    const result = ready(await getPreview(tokenKey(TOKEN), "3"));
    expect(result.view.kind).toBe("ready");
    expect(phases(result.view)).toEqual(["released", "released", "revealing", "locked", "locked"]);
    expect(await db.select().from(listeners)).toEqual([]);
  });

  it("dia fora do alcance ou que não é número: ajustado, nunca erro", async () => {
    await seed();
    expect(ready(await getPreview(tokenKey(TOKEN), "99")).day).toBe(5);
    expect(ready(await getPreview(tokenKey(TOKEN), "0")).day).toBe(1);
    expect(ready(await getPreview(tokenKey(TOKEN), "abc")).day).toBe(1);
    expect(ready(await getPreview(tokenKey(TOKEN), undefined)).day).toBe(1);
    expect(ready(await getPreview(tokenKey(TOKEN), ["4", "2"])).day).toBe(4);
  });

  it("dia curto (300 s): 60% da janela de 5 minutos", async () => {
    vi.stubEnv("ALLOW_SHORT_DAYS", "1");
    resetEnvForTests();
    await seed({ dayLengthSeconds: 300 });
    const { tracks } = ready(await getPreview(tokenKey(TOKEN), "2"));
    expect(tracks.map((t) => t.phase)).toEqual([
      "released",
      "revealing",
      "locked",
      "locked",
      "locked",
    ]);
    const reveal = tracks[1]!;
    if (reveal.phase !== "revealing" || !reveal.reveal) throw new Error("sem revelação");
    expect(reveal.reveal.progress).toBeGreaterThan(0.4);
  });

  it("não escreve nada: a playlist fica como estava", async () => {
    const playlist = await seed();
    const before = (await db.select().from(playlists).where(eq(playlists.id, playlist.id)))[0];
    await getPreview(tokenKey(TOKEN), "3");
    expect((await db.select().from(playlists).where(eq(playlists.id, playlist.id)))[0]).toEqual(
      before,
    );
  });
});
