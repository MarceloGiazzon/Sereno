import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { tracks } from "../db/schema";
import * as listenersRepo from "../repos/listeners";
import { hashToken } from "../security/tokens";
import { DAY, T0, at, seedPlaylist } from "../test/fixtures";
import { REVALIDATE_BATCH, combine, revalidateLinks, type LinkChecker } from "./revalidate-links";

// A playlist do fixture libera a faixa n em T0 + (n − 1) dias (UTC 00:00). Em NOW (T0 + 2 dias + 1 h)
// as faixas 1 a 3 já foram liberadas e a 4 e a 5 ainda não.
const NOW = at(T0 + 2 * DAY + 3_600_000);

const trackRow = async (playlistId: string, position: number) =>
  (await db
    .select()
    .from(tracks)
    .where(eq(tracks.playlistId, playlistId))
    .then((rows) => rows.find((row) => row.position === position)))!;

/** Um verificador falso que diz o que mandarem e anota o que lhe perguntaram. */
function checker(answers: Record<string, "ok" | "broken" | "unreachable"> = {}) {
  const asked: string[] = [];
  const check: LinkChecker = async (platform, id) => {
    asked.push(`${platform}:${id}`);
    return answers[id] ?? "ok";
  };
  return { check, asked };
}

afterEach(() => vi.restoreAllMocks());

describe("combine", () => {
  it("qualquer quebrado manda; todos abertos é ok; o resto não afirma nada", () => {
    expect(combine(["ok"])).toBe("ok");
    expect(combine(["ok", "ok"])).toBe("ok");
    expect(combine(["broken"])).toBe("broken");
    expect(combine(["ok", "broken"])).toBe("broken");
    expect(combine(["unreachable", "broken"])).toBe("broken");
    expect(combine(["unreachable"])).toBeUndefined();
    expect(combine(["ok", "unreachable"])).toBeUndefined();
    expect(combine([])).toBeUndefined();
  });
});

describe("revalidateLinks", () => {
  it("só checa as faixas ainda não liberadas e marca ok ou broken com a hora", async () => {
    const p = await seedPlaylist();
    const { check, asked } = checker({ yt4_AAAAAAA: "broken" });

    expect(await revalidateLinks(NOW, check)).toEqual({ checked: 2 });

    // Cada faixa do fixture tem os dois links: uma consulta para cada.
    expect(asked.sort()).toEqual(
      [
        "spotify:SEGREDO_SPOTIFY_4",
        "spotify:SEGREDO_SPOTIFY_5",
        "youtube:yt4_AAAAAAA",
        "youtube:yt5_AAAAAAA",
      ].sort(),
    );
    expect(await trackRow(p.id, 4)).toMatchObject({ linkStatus: "broken", linkCheckedAt: NOW });
    expect(await trackRow(p.id, 5)).toMatchObject({ linkStatus: "ok", linkCheckedAt: NOW });
    for (const position of [1, 2, 3]) {
      expect(await trackRow(p.id, position)).toMatchObject({
        linkStatus: "unknown",
        linkCheckedAt: null,
      });
    }
  });

  it("não mexe em updatedAt: não é uma edição", async () => {
    const p = await seedPlaylist();
    const before = (await trackRow(p.id, 4)).updatedAt;
    await revalidateLinks(NOW, checker().check);
    expect((await trackRow(p.id, 4)).updatedAt).toEqual(before);
  });

  it("um link que voltou a abrir tira o aviso", async () => {
    const p = await seedPlaylist();
    await db.update(tracks).set({ linkStatus: "broken" }).where(eq(tracks.playlistId, p.id));
    await revalidateLinks(NOW, checker().check);
    expect((await trackRow(p.id, 4)).linkStatus).toBe("ok");
    expect((await trackRow(p.id, 1)).linkStatus).toBe("broken"); // liberada: ninguém mexe mais
  });

  it("faixa com dois links: qualquer quebrado marca broken; os dois abertos, ok", async () => {
    const p = await seedPlaylist();
    await db
      .update(tracks)
      .set({ spotifyId: "SP_QUEBRADO" })
      .where(eq(tracks.id, (await trackRow(p.id, 4)).id));
    await db
      .update(tracks)
      .set({ spotifyId: "SP_BOM" })
      .where(eq(tracks.id, (await trackRow(p.id, 5)).id));
    const { check, asked } = checker({ SP_QUEBRADO: "broken" });
    await revalidateLinks(NOW, check);
    expect(asked).toContain("spotify:SP_QUEBRADO");
    expect(asked).toContain("spotify:SP_BOM");
    expect((await trackRow(p.id, 4)).linkStatus).toBe("broken");
    expect((await trackRow(p.id, 5)).linkStatus).toBe("ok");
  });

  it("serviço fora do ar: o estado fica como estava, mas a data anda (não fica na frente da fila)", async () => {
    const p = await seedPlaylist();
    await db
      .update(tracks)
      .set({ linkStatus: "broken" })
      .where(eq(tracks.id, (await trackRow(p.id, 4)).id));
    await revalidateLinks(
      NOW,
      checker({ yt4_AAAAAAA: "unreachable", yt5_AAAAAAA: "unreachable" }).check,
    );
    expect(await trackRow(p.id, 4)).toMatchObject({ linkStatus: "broken", linkCheckedAt: NOW });
    expect(await trackRow(p.id, 5)).toMatchObject({ linkStatus: "unknown", linkCheckedAt: NOW });
  });

  it("rascunho é checado (nenhuma faixa travada); removida pela moderação, não", async () => {
    const draft = await seedPlaylist({ status: "draft", publishedAt: null }, 2);
    const removed = await seedPlaylist({ status: "removed", removedAt: at(T0) }, 2);
    const { check } = checker({ yt1_AAAAAAA: "broken" });
    expect((await revalidateLinks(NOW, check)).checked).toBe(2); // só as 2 do rascunho
    expect((await trackRow(draft.id, 1)).linkCheckedAt).toEqual(NOW);
    expect((await trackRow(removed.id, 1)).linkCheckedAt).toBeNull();
    expect((await trackRow(removed.id, 2)).linkStatus).toBe("unknown");
  });

  it("modo presente: não checa o que algum ouvinte já recebeu", async () => {
    const p = await seedPlaylist({ calendarMode: "per_listener" });
    await listenersRepo.insert(db, {
      playlistId: p.id,
      tokenHash: hashToken("ouvinte"),
      startedAt: at(T0),
    });
    const { check, asked } = checker();
    await revalidateLinks(NOW, check);
    // Quem começou em T0 já recebeu as faixas 1 a 3 em NOW.
    expect(asked.filter((a) => a.startsWith("youtube:")).sort()).toEqual([
      "youtube:yt4_AAAAAAA",
      "youtube:yt5_AAAAAAA",
    ]);
  });

  it("modo presente sem ouvinte: nenhuma faixa foi entregue, todas são checadas", async () => {
    await seedPlaylist({ calendarMode: "per_listener" });
    expect((await revalidateLinks(NOW, checker().check)).checked).toBe(5);
  });

  it(`no máximo ${REVALIDATE_BATCH} por vez, as de checagem mais antiga (e as nunca checadas) primeiro`, async () => {
    const a = await seedPlaylist({ status: "draft", publishedAt: null }, 60);
    const b = await seedPlaylist({ status: "draft", publishedAt: null }, 60);
    // A playlist `a` foi checada há uma semana; `b` nunca.
    await db
      .update(tracks)
      .set({ linkCheckedAt: at(T0 - 7 * DAY) })
      .where(eq(tracks.playlistId, a.id));

    const { check, asked } = checker();
    expect(await revalidateLinks(NOW, check)).toEqual({ checked: REVALIDATE_BATCH });
    expect(asked).toHaveLength(REVALIDATE_BATCH * 2); // dois links por faixa
    // As 60 nunca checadas entram todas; as 40 restantes saem das mais antigas.
    for (const row of await db.select().from(tracks).where(eq(tracks.playlistId, b.id))) {
      expect(row.linkCheckedAt).toEqual(NOW);
    }
    const aChecked = (await db.select().from(tracks).where(eq(tracks.playlistId, a.id))).filter(
      (row) => row.linkCheckedAt?.getTime() === NOW.getTime(),
    );
    expect(aChecked).toHaveLength(40);

    // A rodada seguinte pega as que sobraram e, depois, as mais antigas de novo: ninguém fica de fora.
    await revalidateLinks(at(NOW.getTime() + 1000), checker().check);
    expect(
      (await db.select().from(tracks).where(eq(tracks.playlistId, a.id))).every(
        (row) => row.linkCheckedAt!.getTime() >= NOW.getTime(),
      ),
    ).toBe(true);
  });

  it("faixas já liberadas, mesmo as mais antigas na fila, não travam as que faltam checar", async () => {
    const released = await seedPlaylist({ startDate: "2026-11-01" }, 5); // tudo liberado em NOW
    const open = await seedPlaylist({ status: "draft", publishedAt: null }, 3);
    await db
      .update(tracks)
      .set({ linkCheckedAt: at(T0 - 30 * DAY) })
      .where(eq(tracks.playlistId, released.id));
    expect((await revalidateLinks(NOW, checker().check)).checked).toBe(3);
    expect((await trackRow(open.id, 1)).linkCheckedAt).toEqual(NOW);
    expect((await trackRow(released.id, 1)).linkCheckedAt).toEqual(at(T0 - 30 * DAY));
  });

  it("se o criador trocou o link no meio da checagem, o resultado do link antigo é descartado", async () => {
    const p = await seedPlaylist({ status: "draft", publishedAt: null }, 1);
    const first = await trackRow(p.id, 1);
    const check: LinkChecker = async () => {
      await db.update(tracks).set({ youtubeId: "yt_NOVO_BBBB" }).where(eq(tracks.id, first.id));
      return "broken";
    };
    await revalidateLinks(NOW, check);
    expect(await trackRow(p.id, 1)).toMatchObject({
      youtubeId: "yt_NOVO_BBBB",
      linkStatus: "unknown",
      linkCheckedAt: null,
    });
  });

  it("o mesmo vale se trocou só o Spotify (cada link tem a sua guarda)", async () => {
    const p = await seedPlaylist({ status: "draft", publishedAt: null }, 1);
    const first = await trackRow(p.id, 1);
    const check: LinkChecker = async () => {
      await db.update(tracks).set({ spotifyId: "SP_NOVO" }).where(eq(tracks.id, first.id));
      return "broken";
    };
    await revalidateLinks(NOW, check);
    expect(await trackRow(p.id, 1)).toMatchObject({ linkStatus: "unknown", linkCheckedAt: null });
  });

  it("um erro numa faixa não impede a checagem das outras", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await seedPlaylist();
    const check: LinkChecker = async (_platform, id) => {
      if (id === "yt4_AAAAAAA") throw new Error("falha inesperada");
      return "broken";
    };
    await revalidateLinks(NOW, check);
    expect(error).toHaveBeenCalledOnce();
    expect((await trackRow(p.id, 5)).linkStatus).toBe("broken");
    expect((await trackRow(p.id, 4)).linkStatus).toBe("unknown");
  });

  it("sem faixa a checar: zero, e nenhuma consulta", async () => {
    const { check, asked } = checker();
    expect(await revalidateLinks(NOW, check)).toEqual({ checked: 0 });
    expect(asked).toEqual([]);
  });
});
