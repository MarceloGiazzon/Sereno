import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { instanceSettings, listeners, pushSubscriptions } from "../db/schema";
import { CLAIM_MS, notifyReleases } from "../jobs/notify-releases";
import * as listenersRepo from "../repos/listeners";
import * as pushRepo from "../repos/push";
import { hashToken } from "../security/tokens";
import { DAY, T0, at, noteBody, secrets, seedPlaylist as seed } from "../test/fixtures";
import { startListener } from "./listener";
import {
  getVapidKeys,
  subscribe,
  unsubscribe,
  vapidSubject,
  type PushPayload,
  type PushSender,
  type PushTarget,
  type SendResult,
} from "./push";

const present = { calendarMode: "per_listener" } as const;
const HOUR = 3_600_000;

let nextEndpoint = 0;
/** Um aparelho diferente a cada chamada. */
const device = (): PushTarget => {
  nextEndpoint += 1;
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/device-${nextEndpoint}`,
    p256dh: "p256dh-" + nextEndpoint,
    auth: "auth-" + nextEndpoint,
  };
};
const input = (target: PushTarget) => ({
  endpoint: target.endpoint,
  keys: { p256dh: target.p256dh, auth: target.auth },
});

const rowOf = async (endpoint: string, playlistId?: string) =>
  (
    await db
      .select()
      .from(pushSubscriptions)
      .where(
        playlistId === undefined
          ? eq(pushSubscriptions.endpoint, endpoint)
          : and(
              eq(pushSubscriptions.endpoint, endpoint),
              eq(pushSubscriptions.playlistId, playlistId),
            ),
      )
  )[0];

/** Um remetente que anota o que recebe e responde o que o teste mandar. */
function fakeSender(
  answer: (target: PushTarget) => SendResult | Promise<SendResult> = () => "sent",
) {
  const calls: { target: PushTarget; payload: PushPayload }[] = [];
  const send: PushSender = async (target, payload) => {
    calls.push({ target, payload });
    return answer(target);
  };
  return { send, calls };
}

describe("getVapidKeys", () => {
  it("gera o par na primeira vez e devolve o mesmo depois", async () => {
    expect(await db.select().from(instanceSettings)).toHaveLength(0);
    const first = await getVapidKeys();
    expect(first.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/); // 65 bytes
    expect(first.privateKey).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes
    expect(await getVapidKeys()).toEqual(first);

    const rows = await db.select().from(instanceSettings);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: "vapid", value: first });
  });

  it("vários pedidos ao mesmo tempo acabam com um par só", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => getVapidKeys()));
    expect(await db.select().from(instanceSettings)).toHaveLength(1);
    for (const keys of results) expect(keys).toEqual(results[0]);
  });

  it("não troca as chaves se o valor guardado estiver íntegro", async () => {
    await db
      .insert(instanceSettings)
      .values({ key: "vapid", value: { publicKey: "pub", privateKey: "priv" } });
    expect(await getVapidKeys()).toEqual({ publicKey: "pub", privateKey: "priv" });
  });
});

describe("vapidSubject", () => {
  it("é o endereço da instância; em http (desenvolvimento) troca só o esquema", () => {
    expect(vapidSubject("https://sereno.example")).toBe("https://sereno.example");
    expect(vapidSubject("http://127.0.0.1:3000")).toBe("https://127.0.0.1:3000");
    expect(vapidSubject("https://a.example/http://b")).toBe("https://a.example/http://b");
  });
});

describe("subscribe", () => {
  it("guarda a assinatura; o passado não gera aviso (começa nas faixas já liberadas)", async () => {
    const playlist = await seed();
    const target = device();
    // Faixas 1 e 2 já chegaram.
    const result = await subscribe(playlist.slug, input(target), at(T0 + DAY + HOUR));
    expect(result).toEqual({ kind: "subscribed" });

    const row = await rowOf(target.endpoint);
    expect(row).toMatchObject({
      playlistId: playlist.id,
      listenerId: null,
      p256dh: target.p256dh,
      auth: target.auth,
      lastNotifiedPosition: 2,
      failedCount: 0,
    });
  });

  it("antes da primeira faixa: 0", async () => {
    const playlist = await seed();
    const target = device();
    await subscribe(playlist.slug, input(target), at(T0 - 5 * DAY));
    expect((await rowOf(target.endpoint))!.lastNotifiedPosition).toBe(0);
  });

  it("assinar de novo a mesma playlist atualiza a linha (chaves, língua e falhas), sem criar outra", async () => {
    const playlist = await seed();
    const target = device();
    await subscribe(playlist.slug, input(target), at(T0 + HOUR));
    await db.update(pushSubscriptions).set({ failedCount: 3, failingSince: at(T0) });

    const renewed = { ...input(target), keys: { p256dh: "novo-p256dh", auth: "novo-auth" } };
    await subscribe(playlist.slug, renewed, at(T0 + 3 * DAY + HOUR), null, "es");

    const rows = await db.select().from(pushSubscriptions);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      playlistId: playlist.id,
      p256dh: "novo-p256dh",
      auth: "novo-auth",
      locale: "es",
      lastNotifiedPosition: 4,
      failedCount: 0,
      failingSince: null,
    });
  });

  it("o mesmo aparelho assina duas playlists: são duas linhas, cada uma com o seu ponto de partida (D-008)", async () => {
    const first = await seed();
    const second = await seed();
    const target = device();
    await subscribe(first.slug, input(target), at(T0 + HOUR)); // faixa 1 já chegou
    await subscribe(second.slug, input(target), at(T0 + 3 * DAY + HOUR)); // 4 já chegaram

    const rows = await db.select().from(pushSubscriptions);
    expect(rows).toHaveLength(2);
    expect((await rowOf(target.endpoint, first.id))!.lastNotifiedPosition).toBe(1);
    expect((await rowOf(target.endpoint, second.id))!.lastNotifiedPosition).toBe(4);
  });

  it("a língua da assinatura é a da interface ao assinar; sem informar, português", async () => {
    const playlist = await seed();
    const spanish = device();
    const plain = device();
    await subscribe(playlist.slug, input(spanish), at(T0), null, "es");
    await subscribe(playlist.slug, input(plain), at(T0));
    expect((await rowOf(spanish.endpoint))!.locale).toBe("es");
    expect((await rowOf(plain.endpoint))!.locale).toBe("pt-BR");
  });

  it("slug que não existe e rascunho: not-found; removida: gone; nada é gravado", async () => {
    const draft = await seed({ status: "draft" });
    const removed = await seed({ status: "removed", removedAt: at(T0) });
    const target = device();
    expect(await subscribe("nao-existe", input(target), at(T0))).toEqual({ kind: "not-found" });
    expect(await subscribe(draft.slug, input(target), at(T0))).toEqual({ kind: "not-found" });
    expect(await subscribe(removed.slug, input(target), at(T0))).toEqual({ kind: "gone" });
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  describe("modo presente", () => {
    it("sem ouvinte não há calendário: needs-start, e nada é gravado", async () => {
      const playlist = await seed(present);
      expect(await subscribe(playlist.slug, input(device()), at(T0))).toEqual({
        kind: "needs-start",
      });
      expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
    });

    it("cookie lixo, ou de outra playlist, também é sem ouvinte", async () => {
      const playlist = await seed(present);
      const other = await seed(present);
      const started = await startListener(other.slug, at(T0));
      if (started.kind !== "started") throw new Error("deveria ter começado");

      for (const token of ["lixo", started.token, ""]) {
        expect(await subscribe(playlist.slug, input(device()), at(T0), token)).toEqual({
          kind: "needs-start",
        });
      }
    });

    it("com o cookie: associa o ouvinte e conta as faixas liberadas a partir do início dele", async () => {
      const playlist = await seed(present);
      const started = await startListener(playlist.slug, at(T0 + 10 * DAY));
      if (started.kind !== "started") throw new Error("deveria ter começado");
      const target = device();

      // Um dia e uma hora depois de ele começar: faixas 1 e 2.
      const result = await subscribe(
        playlist.slug,
        input(target),
        at(T0 + 11 * DAY + HOUR),
        started.token,
      );
      expect(result).toEqual({ kind: "subscribed" });

      const [listener] = await db
        .select()
        .from(listeners)
        .where(eq(listeners.tokenHash, hashToken(started.token)));
      const row = await rowOf(target.endpoint);
      expect(row).toMatchObject({ listenerId: listener!.id, lastNotifiedPosition: 2 });
    });
  });
});

describe("unsubscribe", () => {
  it("remove a assinatura desta playlist e responde ok de novo se ela já não existe", async () => {
    const playlist = await seed();
    const target = device();
    await subscribe(playlist.slug, input(target), at(T0));

    expect(await unsubscribe(playlist.slug, target.endpoint)).toEqual({ kind: "ok" });
    expect(await rowOf(target.endpoint)).toBeUndefined();
    expect(await unsubscribe(playlist.slug, target.endpoint)).toEqual({ kind: "ok" });
  });

  it("não apaga a assinatura de outra playlist, nem de outro aparelho", async () => {
    const mine = await seed();
    const theirs = await seed();
    const mineTarget = device();
    const theirTarget = device();
    await subscribe(mine.slug, input(mineTarget), at(T0));
    await subscribe(theirs.slug, input(theirTarget), at(T0));

    await unsubscribe(mine.slug, theirTarget.endpoint);
    expect(await rowOf(theirTarget.endpoint)).toBeDefined();
    expect(await rowOf(mineTarget.endpoint)).toBeDefined();
  });

  it("cancelar uma playlist não tira o aparelho das outras que ele assinou", async () => {
    const first = await seed();
    const second = await seed();
    const target = device();
    await subscribe(first.slug, input(target), at(T0));
    await subscribe(second.slug, input(target), at(T0));

    await unsubscribe(first.slug, target.endpoint);
    expect(await rowOf(target.endpoint, first.id)).toBeUndefined();
    expect(await rowOf(target.endpoint, second.id)).toBeDefined();
  });

  it("rascunho e slug inexistente: not-found; playlist removida pela moderação ainda deixa sair", async () => {
    const draft = await seed({ status: "draft" });
    expect(await unsubscribe("nao-existe", "x")).toEqual({ kind: "not-found" });
    expect(await unsubscribe(draft.slug, "x")).toEqual({ kind: "not-found" });

    const playlist = await seed();
    const target = device();
    await subscribe(playlist.slug, input(target), at(T0));
    await db.update((await import("../db/schema")).playlists).set({ status: "removed" });
    expect(await unsubscribe(playlist.slug, target.endpoint)).toEqual({ kind: "ok" });
    expect(await rowOf(target.endpoint)).toBeUndefined();
  });
});

describe("notifyReleases", () => {
  it("sem assinaturas: não envia nem grava chaves VAPID", async () => {
    await seed();
    const { send, calls } = fakeSender();
    expect(await notifyReleases(at(T0 + 3 * DAY), send)).toMatchObject({ sent: 0 });
    expect(calls).toHaveLength(0);
    expect(await db.select().from(instanceSettings)).toHaveLength(0);
  });

  it("o mesmo aparelho recebe o aviso das duas playlists, cada um com o seu título e a sua tag", async () => {
    const first = await seed({ title: "Primeira" });
    const second = await seed({ title: "Segunda" });
    const target = device();
    await subscribe(first.slug, input(target), at(T0 + HOUR));
    await subscribe(second.slug, input(target), at(T0 + HOUR));
    const { send, calls } = fakeSender();

    expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toMatchObject({ sent: 2 });
    expect(calls.map((c) => c.payload.tag).sort()).toEqual([first.slug, second.slug].sort());
    expect(calls.map((c) => c.payload.body).sort()).toEqual([
      "Faixa 2 de “Primeira”",
      "Faixa 2 de “Segunda”",
    ]);
  });

  it("um 410 para o aparelho remove as assinaturas dele em todas as playlists que o serviço recusar", async () => {
    const first = await seed();
    const second = await seed();
    const target = device();
    await subscribe(first.slug, input(target), at(T0 + HOUR));
    await subscribe(second.slug, input(target), at(T0 + HOUR));
    const { send } = fakeSender(() => "gone");

    await notifyReleases(at(T0 + DAY + HOUR), send);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("o aviso sai na língua de quem assinou, e uma língua desconhecida guardada cai no português (D-015)", async () => {
    const playlist = await seed({ title: "Doze canções" });
    const es = device();
    const en = device();
    const pt = device();
    const odd = device();
    await subscribe(playlist.slug, input(es), at(T0 + HOUR), null, "es");
    await subscribe(playlist.slug, input(en), at(T0 + HOUR), null, "en");
    await subscribe(playlist.slug, input(pt), at(T0 + HOUR));
    await subscribe(playlist.slug, input(odd), at(T0 + HOUR));
    await db
      .update(pushSubscriptions)
      .set({ locale: "xx" })
      .where(eq(pushSubscriptions.endpoint, odd.endpoint));
    const { send, calls } = fakeSender();

    expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toMatchObject({ sent: 4 });
    const by = (target: PushTarget) => calls.find((c) => c.target.endpoint === target.endpoint)!;
    expect(by(es).payload).toMatchObject({
      title: "Llegó una canción nueva",
      body: "Canción 2 de “Doze canções”",
    });
    expect(by(en).payload).toMatchObject({
      title: "A new song has arrived",
      body: "Track 2 of “Doze canções”",
    });
    expect(by(pt).payload.title).toBe("Uma nova música chegou");
    expect(by(odd).payload.title).toBe("Uma nova música chegou");
  });

  it("manda um aviso quando uma faixa nova chega, com o texto neutro, o endereço e a tag", async () => {
    const playlist = await seed();
    const target = device();
    await subscribe(playlist.slug, input(target), at(T0 + HOUR)); // faixa 1 já chegou
    const { send, calls } = fakeSender();

    expect(await notifyReleases(at(T0 + HOUR), send)).toMatchObject({ sent: 0 });
    expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toMatchObject({ sent: 1 });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.target).toMatchObject(target);
    expect(calls[0]!.payload).toEqual({
      title: "Uma nova música chegou",
      body: "Faixa 2 de “Doze canções”",
      url: `http://127.0.0.1:3000/p/${playlist.slug}`,
      tag: playlist.slug,
    });
    expect((await rowOf(target.endpoint))!.lastNotifiedPosition).toBe(2);

    // Rodar de novo, sem faixa nova, não repete.
    expect(await notifyReleases(at(T0 + DAY + 2 * HOUR), send)).toMatchObject({ sent: 0 });
    expect(calls).toHaveLength(1);
  });

  it("só depois da liberação: com a faixa em revelação, ou um milissegundo antes, não avisa", async () => {
    const playlist = await seed();
    await subscribe(playlist.slug, input(device()), at(T0 + HOUR));
    const { send, calls } = fakeSender();

    expect(await notifyReleases(at(T0 + DAY - 12 * HOUR), send)).toMatchObject({ sent: 0 }); // em revelação
    expect(await notifyReleases(at(T0 + DAY - 1), send)).toMatchObject({ sent: 0 });
    expect(calls).toHaveLength(0);
    expect(await notifyReleases(at(T0 + DAY), send)).toMatchObject({ sent: 1 });
  });

  it("várias faixas liberadas entre duas execuções geram um aviso só, com a posição mais nova", async () => {
    const playlist = await seed();
    const target = device();
    await subscribe(playlist.slug, input(target), at(T0 + HOUR));
    const { send, calls } = fakeSender();

    expect(await notifyReleases(at(T0 + 3 * DAY + HOUR), send)).toMatchObject({ sent: 1 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.payload.body).toBe("Faixa 4 de “Doze canções”");
    expect((await rowOf(target.endpoint))!.lastNotifiedPosition).toBe(4);
  });

  it("depois da última faixa não há mais o que avisar", async () => {
    const playlist = await seed();
    await subscribe(playlist.slug, input(device()), at(T0 + 4 * DAY + HOUR)); // todas liberadas
    const { send, calls } = fakeSender();
    expect(await notifyReleases(at(T0 + 30 * DAY), send)).toMatchObject({ sent: 0 });
    expect(calls).toHaveLength(0);
  });

  describe("epílogo (T77)", () => {
    // 5 faixas: o epílogo é a liberação 6, em T0 + 5 dias.
    const EPILOGUE_AT = T0 + 5 * DAY;
    const EPILOGO = "SEGREDO_EPILOGO obrigado por ouvir";

    it("chega como mais uma liberação, com o texto neutro, e nunca antes da hora", async () => {
      const playlist = await seed({ epilogue: EPILOGO });
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + 4 * DAY + HOUR)); // todas as faixas
      const { send, calls } = fakeSender();

      expect(await notifyReleases(at(EPILOGUE_AT - 1), send)).toMatchObject({ sent: 0 });
      expect(await notifyReleases(at(EPILOGUE_AT), send)).toMatchObject({ sent: 1 });
      expect(calls[0]!.payload).toEqual({
        title: "Um último bilhete chegou",
        body: "Em “Doze canções”",
        url: `http://127.0.0.1:3000/p/${playlist.slug}`,
        tag: playlist.slug,
      });
      expect(JSON.stringify(calls.map((call) => call.payload))).not.toContain("SEGREDO_EPILOGO");
      expect((await rowOf(target.endpoint))!.lastNotifiedPosition).toBe(6);

      // Depois dele não há mais nada.
      expect(await notifyReleases(at(EPILOGUE_AT + 30 * DAY), send)).toMatchObject({ sent: 0 });
      expect(calls).toHaveLength(1);
    });

    it("a última faixa ainda é aviso de música; o epílogo vem no dia seguinte", async () => {
      const playlist = await seed({ epilogue: EPILOGO });
      await subscribe(playlist.slug, input(device()), at(T0 + 3 * DAY + HOUR));
      const { send, calls } = fakeSender();
      await notifyReleases(at(T0 + 4 * DAY), send);
      await notifyReleases(at(EPILOGUE_AT), send);
      expect(calls.map((call) => call.payload.title)).toEqual([
        "Uma nova música chegou",
        "Um último bilhete chegou",
      ]);
      expect(calls[0]!.payload.body).toBe("Faixa 5 de “Doze canções”");
    });

    it("assinar depois que o epílogo chegou: o passado não gera aviso", async () => {
      const playlist = await seed({ epilogue: EPILOGO });
      await subscribe(playlist.slug, input(device()), at(EPILOGUE_AT + HOUR));
      const { send, calls } = fakeSender();
      expect(await notifyReleases(at(EPILOGUE_AT + 2 * DAY), send)).toMatchObject({ sent: 0 });
      expect(calls).toHaveLength(0);
    });

    it("sem epílogo nada muda: depois da última faixa não há aviso", async () => {
      const playlist = await seed();
      await subscribe(playlist.slug, input(device()), at(T0 + 4 * DAY + HOUR));
      const { send, calls } = fakeSender();
      expect(await notifyReleases(at(EPILOGUE_AT + DAY), send)).toMatchObject({ sent: 0 });
      expect(calls).toHaveLength(0);
    });

    it("modo presente: o epílogo conta do início do ouvinte que assinou", async () => {
      const playlist = await seed({ ...present, epilogue: EPILOGO });
      const startedAt = T0 + 10 * DAY;
      const started = await startListener(playlist.slug, at(startedAt));
      if (started.kind !== "started") throw new Error("esperava started");
      await subscribe(
        playlist.slug,
        input(device()),
        at(startedAt + 4 * DAY + HOUR),
        started.token,
      );
      const { send, calls } = fakeSender();
      expect(await notifyReleases(at(startedAt + 5 * DAY - 1), send)).toMatchObject({ sent: 0 });
      expect(await notifyReleases(at(startedAt + 5 * DAY), send)).toMatchObject({ sent: 1 });
      expect(calls[0]!.payload.title).toBe("Um último bilhete chegou");
    });
  });

  it("o aviso não leva nada das faixas, só posição e título da playlist", async () => {
    const playlist = await seed();
    await subscribe(playlist.slug, input(device()), at(T0 - DAY));
    const { send, calls } = fakeSender();
    for (let day = 0; day < 6; day++) await notifyReleases(at(T0 + day * DAY + HOUR), send);

    expect(calls.length).toBeGreaterThanOrEqual(5);
    const text = JSON.stringify(calls.map((call) => call.payload));
    for (let n = 1; n <= 5; n++) {
      for (const secret of [...secrets(n), noteBody(n), `yt${n}_AAAAAAA`]) {
        expect(text, `vazou ${secret}`).not.toContain(secret);
      }
    }
  });

  it("cada assinatura avisa só do que é dela", async () => {
    const playlist = await seed();
    const early = device();
    const late = device();
    await subscribe(playlist.slug, input(early), at(T0 + HOUR)); // já viu a faixa 1
    await subscribe(playlist.slug, input(late), at(T0 + DAY + HOUR)); // já viu até a 2
    const { send, calls } = fakeSender();

    await notifyReleases(at(T0 + DAY + 2 * HOUR), send);
    expect(calls.map((c) => c.target.endpoint)).toEqual([early.endpoint]);
    expect(calls[0]!.payload.body).toContain("Faixa 2");
  });

  it("playlist removida ou voltada a rascunho não recebe aviso", async () => {
    const { playlists } = await import("../db/schema");
    const playlist = await seed();
    await subscribe(playlist.slug, input(device()), at(T0 + HOUR));
    const { send, calls } = fakeSender();

    for (const status of ["removed", "draft"] as const) {
      await db.update(playlists).set({ status });
      expect(await notifyReleases(at(T0 + 3 * DAY), send)).toEqual({
        due: 0,
        sent: 0,
        failed: 0,
        gone: 0,
        skipped: 0,
      });
    }
    expect(calls).toHaveLength(0);
  });

  describe("falhas", () => {
    it("404 ou 410 do serviço de push removem a assinatura", async () => {
      const playlist = await seed();
      const gone = device();
      const fine = device();
      await subscribe(playlist.slug, input(gone), at(T0 + HOUR));
      await subscribe(playlist.slug, input(fine), at(T0 + HOUR));
      const { send } = fakeSender((target) =>
        target.endpoint === gone.endpoint ? "gone" : "sent",
      );

      expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toEqual({
        due: 2,
        sent: 1,
        failed: 0,
        gone: 1,
        skipped: 0,
      });
      expect(await rowOf(gone.endpoint)).toBeUndefined();
      expect((await rowOf(fine.endpoint))!.lastNotifiedPosition).toBe(2);
    });

    it("outra falha soma ao contador sem anotar o aviso, e a próxima execução tenta de novo", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      let answer: SendResult = "failed";
      const { send, calls } = fakeSender(() => answer);

      expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toEqual({
        due: 1,
        sent: 0,
        failed: 1,
        gone: 0,
        skipped: 0,
      });
      expect(await rowOf(target.endpoint)).toMatchObject({
        failedCount: 1,
        failingSince: at(T0 + DAY + HOUR),
        lastNotifiedPosition: 1,
      });
      expect(await notifyReleases(at(T0 + DAY + 2 * HOUR), send)).toMatchObject({ sent: 0 });
      // a sequência continua contada desde a primeira falha
      expect(await rowOf(target.endpoint)).toMatchObject({
        failedCount: 2,
        failingSince: at(T0 + DAY + HOUR),
      });

      answer = "sent";
      expect(await notifyReleases(at(T0 + DAY + 3 * HOUR), send)).toMatchObject({ sent: 1 });
      expect(calls).toHaveLength(3);
      // Deu certo: as duas colunas voltam a zero.
      expect(await rowOf(target.endpoint)).toMatchObject({
        failedCount: 0,
        failingSince: null,
        lastNotifiedPosition: 2,
      });
    });

    it("20 falhas seguidas ao longo de 1 h não removem a assinatura (uma queda passageira, T96)", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const { send } = fakeSender(() => "failed");

      for (let attempt = 1; attempt <= 20; attempt++) {
        await notifyReleases(at(T0 + DAY + attempt * 3 * 60_000), send);
        expect((await rowOf(target.endpoint))?.failedCount, `tentativa ${attempt}`).toBe(attempt);
      }
      expect(await rowOf(target.endpoint)).toMatchObject({
        failedCount: 20,
        lastNotifiedPosition: 1,
        failingSince: at(T0 + DAY + 3 * 60_000),
      });
    });

    it("só remove com 5 falhas ou mais e 7 dias falhando desde a primeira (nem um instante antes)", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const { send } = fakeSender(() => "failed");
      const first = T0 + DAY;
      const week = 7 * DAY;

      for (let attempt = 0; attempt < 5; attempt++) {
        await notifyReleases(at(first + attempt * 60_000), send);
      }
      // 5 falhas, mas só 4 minutos desde a primeira
      expect((await rowOf(target.endpoint))?.failedCount).toBe(5);
      await notifyReleases(at(first + week - 1), send);
      expect((await rowOf(target.endpoint))?.failedCount).toBe(6);
      await notifyReleases(at(first + week), send);
      expect(await rowOf(target.endpoint)).toBeUndefined();
    });

    it("com poucas falhas não remove, mesmo passados 7 dias", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const { send } = fakeSender(() => "failed");
      await notifyReleases(at(T0 + DAY), send);
      await notifyReleases(at(T0 + 9 * DAY), send); // 8 dias depois da primeira, 2 falhas
      expect((await rowOf(target.endpoint))?.failedCount).toBe(2);
    });

    it("gone (404 ou 410) remove na primeira, sem esperar nada", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      await notifyReleases(at(T0 + DAY), fakeSender(() => "gone").send);
      expect(await rowOf(target.endpoint)).toBeUndefined();
    });

    it("uma assinatura que dá erro inesperado não impede o aviso das outras", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const playlist = await seed();
      const broken = device();
      const fine = device();
      await subscribe(playlist.slug, input(broken), at(T0 + HOUR));
      await subscribe(playlist.slug, input(fine), at(T0 + HOUR));
      const { send } = fakeSender((target) => {
        if (target.endpoint === broken.endpoint) throw new Error("rede caiu");
        return "sent";
      });

      // O erro inesperado conta como falha, uma vez só.
      expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toEqual({
        due: 2,
        sent: 1,
        failed: 1,
        gone: 0,
        skipped: 0,
      });
      expect((await rowOf(fine.endpoint))!.lastNotifiedPosition).toBe(2);
      expect((await rowOf(broken.endpoint))!.lastNotifiedPosition).toBe(1);
      expect(error).toHaveBeenCalled();
      error.mockRestore();
    });
  });

  describe("um aviso sai uma vez só (T97)", () => {
    it("dois envios ao mesmo tempo chamam o remetente uma vez por assinatura", async () => {
      const playlist = await seed();
      const targets = [device(), device()];
      for (const target of targets) await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const slow = fakeSender(async (): Promise<SendResult> => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return "sent";
      });

      const now = at(T0 + DAY + HOUR);
      const [one, two] = await Promise.all([
        notifyReleases(now, slow.send),
        notifyReleases(now, slow.send),
      ]);

      expect(slow.calls).toHaveLength(2);
      expect(new Set(slow.calls.map((c) => c.target.endpoint)).size).toBe(2);
      expect(one.sent + two.sent).toBe(2);
      expect(one.skipped + two.skipped).toBe(2);
      expect(one.failed + two.failed).toBe(0);
      for (const target of targets) {
        expect(await rowOf(target.endpoint)).toMatchObject({
          lastNotifiedPosition: 2,
          claimedUntil: null,
        });
      }
    });

    it("uma reserva ainda válida bloqueia; vencida, a execução seguinte a toma e o aviso sai", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const now = at(T0 + DAY + HOUR);
      const row = (await rowOf(target.endpoint))!;
      // um processo reservou e caiu antes de enviar
      expect(await pushRepo.claim(db, row.id, 2, now, 2 * 60_000)).toBe(true);
      const { send, calls } = fakeSender();

      const during = await notifyReleases(at(now.getTime() + 60_000), send);
      expect(during).toMatchObject({ due: 1, sent: 0, skipped: 1, failed: 0 });
      expect(calls).toHaveLength(0);

      const after = await notifyReleases(at(now.getTime() + 3 * 60_000), send);
      expect(after).toMatchObject({ due: 1, sent: 1, skipped: 0 });
      expect(calls).toHaveLength(1);
      expect(await rowOf(target.endpoint)).toMatchObject({
        lastNotifiedPosition: 2,
        claimedUntil: null,
      });
    });

    it("a reserva conta do instante em que foi tomada, não do começo da execução (T111)", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const now = at(T0 + DAY + HOUR);
      let reservedUntil: Date | null | undefined;
      const spy = fakeSender(async (): Promise<SendResult> => {
        reservedUntil = (await rowOf(target.endpoint))!.claimedUntil;
        return "sent";
      });

      // Os lotes anteriores levaram 130 s: a reserva de 2 min tomada agora não pode nascer vencida
      // (começo da execução + 2 min), senão outra execução acha que ninguém cuida da assinatura.
      const elapsed = 130_000;
      await notifyReleases(now, spy.send, () => elapsed);

      expect(reservedUntil).toEqual(at(now.getTime() + elapsed + CLAIM_MS));
    });

    it("o remetente que lança solta a reserva: a execução seguinte tenta já", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const now = at(T0 + DAY + HOUR);
      const boom = fakeSender(() => {
        throw new Error("rede caiu");
      });
      expect(await notifyReleases(now, boom.send)).toMatchObject({ failed: 1, skipped: 0 });
      expect((await rowOf(target.endpoint))!.claimedUntil).toBeNull();
      const ok = fakeSender();
      expect(await notifyReleases(now, ok.send)).toMatchObject({ sent: 1 });
      error.mockRestore();
    });

    it("falha e gone também soltam a reserva (a assinatura segue tentável)", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const now = at(T0 + DAY + HOUR);
      await notifyReleases(now, fakeSender(() => "failed").send);
      expect((await rowOf(target.endpoint))!.claimedUntil).toBeNull();
      expect(await notifyReleases(now, fakeSender().send)).toMatchObject({ sent: 1 });
    });

    it("não há reserva sem aviso devido (a posição já anotada alcança o que chegou)", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + HOUR));
      const row = (await rowOf(target.endpoint))!;
      expect(await pushRepo.claim(db, row.id, row.lastNotifiedPosition, at(T0), 60_000)).toBe(
        false,
      );
    });

    it("markNotified com uma posição menor que a gravada não volta atrás", async () => {
      const playlist = await seed();
      const target = device();
      await subscribe(playlist.slug, input(target), at(T0 + 3 * DAY + HOUR)); // já partia de 4
      const row = (await rowOf(target.endpoint))!;
      await pushRepo.markNotified(db, row.id, 2);
      expect((await rowOf(target.endpoint))!.lastNotifiedPosition).toBe(4);
      await pushRepo.markNotified(db, row.id, 5);
      expect((await rowOf(target.endpoint))!.lastNotifiedPosition).toBe(5);
    });
  });

  it("avisa todo mundo, mesmo com bem mais assinaturas que a concorrência (10)", async () => {
    const playlist = await seed();
    const targets = Array.from({ length: 25 }, device);
    for (const target of targets) await subscribe(playlist.slug, input(target), at(T0 + HOUR));
    const { send, calls } = fakeSender();

    expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toMatchObject({ sent: 25 });
    expect(new Set(calls.map((c) => c.target.endpoint)).size).toBe(25);
  });

  describe("modo presente", () => {
    it("cada ouvinte é avisado pelo calendário dele", async () => {
      const playlist = await seed(present);
      const ana = await startListener(playlist.slug, at(T0));
      const bia = await startListener(playlist.slug, at(T0 + 5 * DAY));
      if (ana.kind !== "started" || bia.kind !== "started")
        throw new Error("deveriam ter começado");
      const anaDevice = device();
      const biaDevice = device();
      await subscribe(playlist.slug, input(anaDevice), at(T0 + HOUR), ana.token);
      await subscribe(playlist.slug, input(biaDevice), at(T0 + 5 * DAY + HOUR), bia.token);
      const { send, calls } = fakeSender();

      // Um dia depois do início de cada uma: a faixa 2 chegou para a Ana, mas não para a Bia.
      expect(await notifyReleases(at(T0 + DAY + HOUR), send)).toMatchObject({ sent: 1 });
      expect(calls.map((c) => c.target.endpoint)).toEqual([anaDevice.endpoint]);

      // Seis dias e uma hora depois de T0: a Ana está na faixa 5 (todas) e a Bia, um dia e uma
      // hora depois do início dela, na faixa 2. Cada uma recebe a sua posição.
      calls.length = 0;
      expect(await notifyReleases(at(T0 + 6 * DAY + HOUR), send)).toMatchObject({ sent: 2 });
      const bodies = new Map(calls.map((c) => [c.target.endpoint, c.payload.body]));
      expect(bodies.get(anaDevice.endpoint)).toBe("Faixa 5 de “Doze canções”");
      expect(bodies.get(biaDevice.endpoint)).toBe("Faixa 2 de “Doze canções”");
    });

    it("assinatura sem ouvinte (ouvinte apagado) não recebe aviso e não quebra as outras", async () => {
      const playlist = await seed(present);
      const started = await startListener(playlist.slug, at(T0));
      if (started.kind !== "started") throw new Error("deveria ter começado");
      const orphan = device();
      await subscribe(playlist.slug, input(orphan), at(T0 + HOUR), started.token);
      // O ouvinte some e a assinatura fica sem dono (listener_id é nulo).
      await db.update(pushSubscriptions).set({ listenerId: null });
      const { send, calls } = fakeSender();

      expect(await notifyReleases(at(T0 + 5 * DAY), send)).toMatchObject({ sent: 0 });
      expect(calls).toHaveLength(0);
      expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
    });
  });
});
