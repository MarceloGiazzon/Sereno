import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEBOUNCE_MS,
  MAX_WAIT_MS,
  RETRY_DELAYS_MS,
  createSaveQueue,
  fieldKey,
  isTransient,
  type QueueEvent,
  type QueueResult,
} from "./save-queue";

type View = { n: number };
const ok = (n: number): QueueResult<View> => ({ ok: true, view: { n } });
const fail = (status: number, code = "X"): QueueResult<View> => ({
  ok: false,
  status,
  code,
  message: `erro ${status}`,
});

/** Um `send` cujas respostas o teste controla, uma a uma. */
function harness(options: { retryDelaysMs?: readonly number[] } = {}) {
  const calls: { scope: string; patch: Record<string, unknown> }[] = [];
  const waiting: ((result: QueueResult<View>) => void)[] = [];
  let auto: (() => QueueResult<View>) | null = null;
  let version = 0;
  const events: QueueEvent<View>[] = [];

  const queue = createSaveQueue<View>({
    send: (scope, patch) => {
      calls.push({ scope, patch });
      if (auto) return Promise.resolve(auto());
      return new Promise((resolve) => waiting.push(resolve));
    },
    onEvent: (event) => events.push(event),
    ...options,
  });
  return {
    queue,
    calls,
    events,
    /** Responde ao pedido mais antigo que ainda espera. */
    respond: async (result: QueueResult<View> = ok(++version)) => {
      waiting.shift()!(result);
      await vi.advanceTimersByTimeAsync(0);
    },
    autoOk: () => {
      auto = () => ok(++version);
    },
    autoFail: (status: number) => {
      auto = () => fail(status);
    },
    autoOff: () => {
      auto = null;
    },
    waiting: () => waiting.length,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("debounce", () => {
  it("espera a pausa da digitação antes de mandar", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "Dez");
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
    expect(h.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.calls).toEqual([{ scope: "playlist", patch: { title: "Dez" } }]);
  });

  it("cada tecla reinicia a espera e só o último valor vai", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "D");
    await vi.advanceTimersByTimeAsync(500);
    h.queue.set("playlist", "title", "De");
    await vi.advanceTimersByTimeAsync(500);
    h.queue.set("playlist", "title", "Dez");
    await vi.advanceTimersByTimeAsync(799);
    expect(h.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.calls).toEqual([{ scope: "playlist", patch: { title: "Dez" } }]);
  });

  it("quem digita sem parar também salva: a espera tem um teto", async () => {
    const h = harness();
    h.autoOk();
    for (let t = 0; t < MAX_WAIT_MS; t += 700) {
      h.queue.set("playlist", "title", `v${t}`);
      await vi.advanceTimersByTimeAsync(700);
    }
    expect(h.calls.length).toBeGreaterThanOrEqual(1);
    expect(h.calls.length).toBeLessThanOrEqual(2);
  });

  it("`immediate` manda já, sem esperar", async () => {
    const h = harness();
    h.queue.set("playlist", "timezone", "Europe/Lisbon", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toEqual([{ scope: "playlist", patch: { timezone: "Europe/Lisbon" } }]);
  });

  it("`immediate` leva junto o que já esperava no mesmo escopo", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "Dez");
    h.queue.set("playlist", "releaseTime", "09:00", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toEqual([{ scope: "playlist", patch: { title: "Dez", releaseTime: "09:00" } }]);
  });

  it("flush manda tudo o que espera", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "Dez");
    h.queue.set("track:a", "note", "oi");
    h.queue.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls.map((c) => c.scope)).toEqual(["playlist"]);
    await h.respond();
    expect(h.calls.map((c) => c.scope)).toEqual(["playlist", "track:a"]);
  });
});

describe("um pedido por vez", () => {
  it("o que chega durante um pedido espera, e por campo só o último valor conta", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "A", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toHaveLength(1);

    h.queue.set("playlist", "title", "B", { immediate: true });
    h.queue.set("playlist", "title", "C", { immediate: true });
    h.queue.set("playlist", "description", "d", { immediate: true });
    await vi.advanceTimersByTimeAsync(2000);
    expect(h.calls).toHaveLength(1); // nada em paralelo

    await h.respond();
    expect(h.calls).toHaveLength(2);
    expect(h.calls[1]!.patch).toEqual({ title: "C", description: "d" });
  });

  it("escopos diferentes saem na ordem em que ficaram prontos", async () => {
    const h = harness();
    h.queue.set("track:b", "note", "2", { immediate: true });
    h.queue.set("playlist", "title", "1", { immediate: true });
    h.queue.set("track:a", "title", "3", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    await h.respond();
    await h.respond();
    await h.respond();
    expect(h.calls.map((c) => c.scope)).toEqual(["track:b", "playlist", "track:a"]);
  });

  it("um escopo na fila e já pronto recebe o campo novo sem perder o lugar", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "1", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    h.queue.set("track:a", "note", "x", { immediate: true });
    h.queue.set("track:b", "note", "y", { immediate: true });
    h.queue.set("track:a", "title", "z"); // sem `immediate`, mas o escopo já está na fila
    await h.respond();
    expect(h.calls[1]).toEqual({ scope: "track:a", patch: { note: "x", title: "z" } });
  });
});

describe("ordem da fila", () => {
  it("flush não tira da frente quem já estava pronto", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "1", { immediate: true });
    await vi.advanceTimersByTimeAsync(0); // em andamento
    h.queue.set("track:a", "note", "digitando"); // espera a pausa
    h.queue.set("track:b", "note", "pronto", { immediate: true }); // já na fila
    h.queue.flush(); // `a` fica pronto agora, depois de `b`
    await h.respond();
    expect(h.calls[1]!.scope).toBe("track:b");
    await h.respond();
    expect(h.calls[2]!.scope).toBe("track:a");
  });
});

describe("comandos", () => {
  it("entram depois do que já esperava, mesmo antes do fim da digitação", async () => {
    const h = harness();
    const order: string[] = [];
    h.queue.set("track:a", "note", "bilhete"); // ainda no debounce
    const done = h.queue.exec(async () => {
      order.push("comando");
      return ok(9);
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toEqual([{ scope: "track:a", patch: { note: "bilhete" } }]);
    expect(order).toEqual([]); // o comando espera o pedido em andamento
    await h.respond();
    expect(order).toEqual(["comando"]);
    expect(await done).toEqual(ok(9));
  });

  it("o que é digitado depois do comando vai depois dele", async () => {
    const h = harness();
    const order: string[] = [];
    void h.queue.exec(async () => {
      order.push("comando");
      return ok(1);
    });
    h.queue.set("playlist", "title", "novo", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(["comando"]);
    expect(h.calls).toHaveLength(1);
  });

  it("a falha de um comando volta a quem chamou e a fila segue", async () => {
    const h = harness();
    h.autoOk();
    const bad = await h.queue.exec(async () => fail(409, "LIMIT"));
    expect(bad).toEqual(fail(409, "LIMIT"));
    h.queue.set("playlist", "title", "x", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toHaveLength(1);
  });

  it("um comando que lança vira falha de rede, não fila presa", async () => {
    const h = harness();
    const result = await h.queue.exec(async () => {
      throw new Error("boom");
    });
    expect(result).toMatchObject({ ok: false, status: 0, code: "NETWORK" });
    expect(h.queue.getSnapshot().status).toBe("idle");
  });

  it("depois de `dispose`, comandos falham na hora", async () => {
    const h = harness();
    h.queue.dispose();
    expect(await h.queue.exec(async () => ok(1))).toMatchObject({ ok: false, code: "DISPOSED" });
  });
});

describe("a view só chega quando a fila esvazia", () => {
  it("uma resposta antiga não aparece enquanto ainda há pedidos atrás dela", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "A", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    h.queue.set("track:a", "note", "B", { immediate: true });
    await h.respond(ok(1));
    expect(h.events).toEqual([]);
    await h.respond(ok(2));
    expect(h.events).toEqual([{ type: "idle", view: { n: 2 } }]);
  });

  it("entrega a última view uma vez só", async () => {
    const h = harness();
    h.autoOk();
    h.queue.set("playlist", "title", "A", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.events).toEqual([{ type: "idle", view: { n: 1 } }]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.events).toHaveLength(1);
  });

  it("a view de um comando chega pelo mesmo caminho", async () => {
    const h = harness();
    await h.queue.exec(async () => ok(7));
    expect(h.events).toEqual([{ type: "idle", view: { n: 7 } }]);
  });

  it("um pedido que termina com outro campo ainda em debounce não entrega a view", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "A", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    h.queue.set("track:a", "note", "ainda digitando"); // espera a pausa
    await h.respond(ok(1)); // o pedido em andamento termina
    expect(h.events).toEqual([]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    await h.respond(ok(2));
    expect(h.events).toEqual([{ type: "idle", view: { n: 2 } }]);
  });

  it("enquanto alguém ainda digita (o debounce corre) não entrega", async () => {
    const h = harness();
    h.autoOk();
    h.queue.set("playlist", "title", "A", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    h.events.length = 0;
    h.queue.set("playlist", "description", "d");
    await vi.advanceTimersByTimeAsync(100);
    expect(h.events).toEqual([]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(h.events).toHaveLength(1);
  });
});

describe("recusa do servidor", () => {
  it("4xx: avisa quais campos, não repete e segue com o resto", async () => {
    const h = harness();
    h.queue.set("track:a", "title", "x", { immediate: true });
    h.queue.set("playlist", "title", "y", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    await h.respond(fail(409, "LOCKED"));
    expect(h.events).toEqual([
      {
        type: "rejected",
        scope: "track:a",
        fields: ["title"],
        error: { status: 409, code: "LOCKED", message: "erro 409" },
      },
    ]);
    expect(h.calls).toHaveLength(2);
    await h.respond(ok(3));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.calls).toHaveLength(2); // nada foi repetido
    expect(h.queue.getSnapshot().status).toBe("idle");
    expect(h.queue.getSnapshot().pending.size).toBe(0);
  });

  it("400, 404, 410 e 429 também são recusas (não adianta repetir o mesmo pedido)", async () => {
    for (const status of [400, 404, 410, 422, 429]) {
      const h = harness();
      h.autoFail(status);
      h.queue.set("playlist", "title", "x", { immediate: true });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(h.calls, String(status)).toHaveLength(1);
      expect(h.events[0], String(status)).toMatchObject({ type: "rejected" });
    }
  });
});

describe("falha de rede e 5xx", () => {
  it("isTransient: rede e 5xx sim, 4xx não", () => {
    expect([0, 500, 502, 503].every(isTransient)).toBe(true);
    expect([200, 400, 404, 409, 429].some(isTransient)).toBe(false);
  });

  it("o valor digitado fica pendente, o estado vira erro e tenta de novo depois de 2 s", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "Dez", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    await h.respond(fail(0, "NETWORK"));
    expect(h.queue.getSnapshot().status).toBe("error");
    expect([...h.queue.getSnapshot().pending]).toEqual([fieldKey("playlist", "title")]);

    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]! - 1);
    expect(h.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.calls).toHaveLength(2);
    expect(h.calls[1]).toEqual({ scope: "playlist", patch: { title: "Dez" } });

    await h.respond(ok(5));
    expect(h.queue.getSnapshot()).toMatchObject({ status: "idle" });
    expect(h.queue.getSnapshot().pending.size).toBe(0);
    expect(h.events).toEqual([{ type: "idle", view: { n: 5 } }]);
  });

  it("tenta em 2 s, 5 s e 15 s e depois para, esperando a próxima edição", async () => {
    const h = harness();
    h.autoFail(503);
    h.queue.set("playlist", "title", "Dez", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    for (const delay of RETRY_DELAYS_MS) await vi.advanceTimersByTimeAsync(delay);
    expect(h.calls).toHaveLength(1 + RETRY_DELAYS_MS.length);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(h.calls).toHaveLength(1 + RETRY_DELAYS_MS.length); // parou
    expect(h.queue.getSnapshot().status).toBe("error");
    expect(h.queue.getSnapshot().pending.size).toBe(1); // o texto continua guardado

    h.autoOk();
    h.queue.set("playlist", "title", "Dezembro");
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(h.calls.at(-1)).toEqual({ scope: "playlist", patch: { title: "Dezembro" } });
    expect(h.queue.getSnapshot().status).toBe("idle");
  });

  it("o que foi digitado durante o pedido que falhou vale mais que o que falhou", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "velho", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    h.queue.set("playlist", "title", "novo", { immediate: true });
    h.queue.set("playlist", "description", "d", { immediate: true });
    await h.respond(fail(0, "NETWORK")); // falha o primeiro; o segundo já estava na fila
    // O 2º pedido (título "novo" + descrição) sai antes de qualquer nova tentativa do 1º.
    expect(h.calls[1]!.patch).toEqual({ title: "novo", description: "d" });
    await h.respond(ok(1));
    await vi.advanceTimersByTimeAsync(60_000);
    // O que falhou foi fundido no pedido mais novo (o valor novo ganha): não sobra nova tentativa,
    // e o título velho nunca é reenviado por cima do novo.
    expect(h.calls).toHaveLength(2);
    expect(h.calls.filter((c) => c.patch.title === "velho")).toHaveLength(1);
    expect(h.queue.getSnapshot().pending.size).toBe(0);
  });

  it("um `send` que lança conta como falha de rede", async () => {
    const queue = createSaveQueue<View>({
      send: async () => {
        throw new Error("boom");
      },
      onEvent: () => {},
    });
    queue.set("playlist", "title", "x", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.getSnapshot().status).toBe("error");
    expect(queue.getSnapshot().pending.size).toBe(1);
    queue.dispose();
  });

  it("flush tenta já, sem esperar o prazo", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "Dez", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    await h.respond(fail(0, "NETWORK"));
    h.queue.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toHaveLength(2);
  });

  it("drain não fica preso à rede fora do ar: volta depois da primeira falha, com o que sobrou pendente", async () => {
    const h = harness();
    h.autoFail(0);
    h.queue.set("playlist", "title", "Dez");
    let resolved = false;
    void h.queue.drain().then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBe(true);
    expect(h.queue.getSnapshot().pending.size).toBe(1);
  });
});

describe("drain", () => {
  it("manda o que está esperando e só volta quando tudo foi confirmado", async () => {
    const h = harness();
    h.queue.set("track:a", "note", "x");
    let resolved = false;
    const p = h.queue.drain().then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toHaveLength(1);
    expect(resolved).toBe(false);
    await h.respond();
    await p;
    expect(resolved).toBe(true);
  });

  it("com a fila vazia volta na hora", async () => {
    const h = harness();
    await h.queue.drain();
  });
});

describe("estado observável", () => {
  it("saving enquanto espera e durante o pedido; idle depois", async () => {
    const h = harness();
    expect(h.queue.getSnapshot().status).toBe("idle");
    h.queue.set("playlist", "title", "x");
    expect(h.queue.getSnapshot().status).toBe("saving");
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(h.queue.getSnapshot().status).toBe("saving");
    await h.respond();
    expect(h.queue.getSnapshot().status).toBe("idle");
  });

  it("pending lista o que espera e o que está em andamento", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "x", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    h.queue.set("track:a", "note", "y");
    expect([...h.queue.getSnapshot().pending].sort()).toEqual(["playlist/title", "track:a/note"]);
  });

  it("avisa os ouvintes a cada mudança e para de avisar quando cancelam", async () => {
    const h = harness();
    const seen: string[] = [];
    const off = h.queue.subscribe(() => seen.push(h.queue.getSnapshot().status));
    h.queue.set("playlist", "title", "x", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    await h.respond();
    expect(seen).toContain("saving");
    expect(seen.at(-1)).toBe("idle");
    off();
    const count = seen.length;
    h.queue.set("playlist", "title", "y", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toHaveLength(count);
  });

  it("o snapshot é um objeto novo a cada mudança (serve ao useSyncExternalStore)", () => {
    const h = harness();
    const a = h.queue.getSnapshot();
    expect(h.queue.getSnapshot()).toBe(a);
    h.queue.set("playlist", "title", "x");
    expect(h.queue.getSnapshot()).not.toBe(a);
  });
});

describe("dispose", () => {
  it("cancela o que esperava e não manda mais nada", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "x");
    h.queue.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.calls).toEqual([]);
    h.queue.set("playlist", "title", "y", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toEqual([]);
  });

  it("libera quem esperava no drain", async () => {
    const h = harness();
    h.queue.set("playlist", "title", "x", { immediate: true });
    await vi.advanceTimersByTimeAsync(0);
    const p = h.queue.drain();
    h.queue.dispose();
    await p;
  });
});
