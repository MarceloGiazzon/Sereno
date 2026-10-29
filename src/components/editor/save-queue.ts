// A fila de salvamento do editor (06, "Salvamento"). Não conhece React nem a tela: recebe o que mudou,
// junta, espera e manda um pedido por vez.
//
// - Um pedido por vez. O que chega enquanto outro está em andamento espera, e por campo só o último
//   valor conta.
// - Texto: espera `debounceMs` depois da última tecla (e no máximo `maxWaitMs` desde a primeira).
//   `immediate` (blur, select, data, radio) manda já.
// - Comandos (adicionar, remover, mover, publicar) entram na mesma fila, depois do que já estava
//   esperando: as respostas chegam na ordem em que o servidor processou, e nenhuma resposta velha
//   desfaz uma nova. Por isso a `view` só é entregue quando a fila esvazia (evento `idle`).
// - Falha de rede ou 5xx: o que ia ser mandado volta para a fila e tenta de novo (2 s, 5 s, 15 s); depois
//   disso fica parado até a próxima edição, `flush()` ou a volta da rede. Os valores digitados não se perdem.
// - 4xx: o servidor recusou (o campo travou, a playlist foi removida...). Não se repete; o evento
//   `rejected` diz quais campos.

export type QueueResult<V> =
  { ok: true; view: V } | { ok: false; status: number; code: string; message: string };

export type Failure = { status: number; code: string; message: string };

export type QueueEvent<V> =
  { type: "idle"; view: V } | { type: "rejected"; scope: string; fields: string[]; error: Failure };

export type QueueStatus = "idle" | "saving" | "error";

export type QueueSnapshot = {
  status: QueueStatus;
  /** `escopo/campo` de tudo o que ainda não foi confirmado (esperando, em andamento ou parado por falha). */
  pending: ReadonlySet<string>;
};

export const DEBOUNCE_MS = 800;
export const MAX_WAIT_MS = 5000;
export const RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 15000];

/** A chave de um campo: a mesma que a tela usa para o valor ainda não confirmado. */
export const fieldKey = (scope: string, field: string) => `${scope}/${field}`;

/** Falha que vale tentar de novo sem mudar o pedido. */
export const isTransient = (status: number) => status === 0 || status >= 500;

type Entry = {
  fields: Record<string, unknown>;
  timer: ReturnType<typeof setTimeout> | null;
  firstAt: number;
  /** Posição na fila de trabalho; `null` enquanto espera a pausa da digitação (ou parado por falha). */
  seq: number | null;
  attempts: number;
};

type Command<V> = {
  seq: number;
  run: () => Promise<QueueResult<V>>;
  resolve: (result: QueueResult<V>) => void;
};

export function createSaveQueue<V>(options: {
  send: (scope: string, patch: Record<string, unknown>) => Promise<QueueResult<V>>;
  onEvent: (event: QueueEvent<V>) => void;
  debounceMs?: number;
  maxWaitMs?: number;
  retryDelaysMs?: readonly number[];
}) {
  const debounceMs = options.debounceMs ?? DEBOUNCE_MS;
  const maxWaitMs = options.maxWaitMs ?? MAX_WAIT_MS;
  const retryDelays = options.retryDelaysMs ?? RETRY_DELAYS_MS;

  const entries = new Map<string, Entry>();
  const commands: Command<V>[] = [];
  let inflight: { scope: string; fields: Record<string, unknown> } | { command: true } | null =
    null;
  let nextSeq = 0;
  let latestView: V | undefined;
  let disposed = false;
  let snapshot: QueueSnapshot = { status: "idle", pending: new Set() };
  const listeners = new Set<() => void>();
  let waiters: (() => void)[] = [];

  /**
   * Há trabalho a caminho: algo em andamento, na fila ou esperando a pausa da digitação. O que falhou e
   * espera a nova tentativa (`attempts > 0`) não conta: o `drain` e o `idle` não ficam presos a uma rede fora do ar.
   */
  function active(): boolean {
    if (inflight || commands.length > 0) return true;
    for (const entry of entries.values()) {
      if (entry.seq !== null || (entry.timer !== null && entry.attempts === 0)) return true;
    }
    return false;
  }

  /** Falhou por rede ou 5xx e ainda não foi salvo. */
  function failing(): boolean {
    for (const entry of entries.values()) if (entry.attempts > 0) return true;
    return false;
  }

  function publish() {
    const pending = new Set<string>();
    for (const [scope, entry] of entries) {
      for (const field of Object.keys(entry.fields)) pending.add(fieldKey(scope, field));
    }
    if (inflight && "scope" in inflight) {
      for (const field of Object.keys(inflight.fields))
        pending.add(fieldKey(inflight.scope, field));
    }
    const status: QueueStatus = failing() ? "error" : active() ? "saving" : "idle";
    snapshot = { status, pending };
    for (const listener of listeners) listener();
  }

  function markReady(entry: Entry) {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    entry.seq ??= nextSeq++;
  }

  function nextWork():
    | { kind: "patch"; scope: string; entry: Entry }
    | { kind: "command"; command: Command<V> }
    | null {
    let best: { kind: "patch"; scope: string; entry: Entry } | null = null;
    for (const [scope, entry] of entries) {
      if (entry.seq === null) continue;
      if (!best || entry.seq < best.entry.seq!) best = { kind: "patch", scope, entry };
    }
    const command = commands[0];
    if (command && (!best || command.seq < best.entry.seq!)) return { kind: "command", command };
    return best;
  }

  /** Um `send` que lança conta como falha de rede, em vez de deixar a fila presa para sempre. */
  async function guarded(run: () => Promise<QueueResult<V>>): Promise<QueueResult<V>> {
    try {
      return await run();
    } catch {
      return { ok: false, status: 0, code: "NETWORK", message: "" };
    }
  }

  async function pump() {
    if (inflight || disposed) return;
    const work = nextWork();
    if (!work) {
      settle();
      return;
    }

    if (work.kind === "command") {
      commands.shift();
      inflight = { command: true };
      publish();
      const result = await guarded(work.command.run);
      inflight = null;
      if (result.ok) latestView = result.view;
      work.command.resolve(result);
    } else {
      const { scope, entry } = work;
      entries.delete(scope);
      const fields = entry.fields;
      inflight = { scope, fields };
      publish();
      const result = await guarded(() => options.send(scope, fields));
      inflight = null;
      if (disposed) return;
      if (result.ok) {
        latestView = result.view;
      } else if (isTransient(result.status)) {
        park(scope, fields, entry.attempts, entry.firstAt);
      } else {
        options.onEvent({
          type: "rejected",
          scope,
          fields: Object.keys(fields),
          error: { status: result.status, code: result.code, message: result.message },
        });
      }
    }
    if (disposed) return;
    publish();
    void pump();
  }

  /** Devolve o que falhou à fila: o que foi digitado depois, no mesmo campo, vale mais que o que falhou. */
  function park(scope: string, fields: Record<string, unknown>, attempts: number, firstAt: number) {
    const newer = entries.get(scope);
    if (newer) {
      newer.fields = { ...fields, ...newer.fields };
      newer.attempts = attempts + 1;
      return;
    }
    const entry: Entry = { fields, timer: null, firstAt, seq: null, attempts: attempts + 1 };
    entries.set(scope, entry);
    const delay = retryDelays[attempts];
    if (delay !== undefined) {
      entry.timer = setTimeout(() => {
        entry.timer = null;
        markReady(entry);
        publish();
        void pump();
      }, delay);
    }
  }

  function settle() {
    if (active()) return;
    publish();
    if (latestView !== undefined) {
      const view = latestView;
      latestView = undefined;
      options.onEvent({ type: "idle", view });
    }
    const done = waiters;
    waiters = [];
    for (const resolve of done) resolve();
  }

  function flush() {
    for (const entry of entries.values()) markReady(entry);
    publish();
    void pump();
  }

  return {
    /** Registra um valor novo para `escopo/campo`. */
    set(scope: string, field: string, value: unknown, opts: { immediate?: boolean } = {}) {
      if (disposed) return;
      const now = Date.now();
      let entry = entries.get(scope);
      if (!entry) {
        entry = { fields: {}, timer: null, firstAt: now, seq: null, attempts: 0 };
        entries.set(scope, entry);
      }
      entry.fields[field] = value;
      if (entry.seq === null) {
        if (opts.immediate) {
          markReady(entry);
        } else {
          if (entry.timer) clearTimeout(entry.timer);
          const wait = Math.max(0, Math.min(debounceMs, entry.firstAt + maxWaitMs - now));
          entry.timer = setTimeout(() => {
            entry.timer = null;
            markReady(entry);
            publish();
            void pump();
          }, wait);
        }
      }
      publish();
      void pump();
    },

    /** Manda já tudo o que está esperando (blur, a aba indo para o fundo, a rede que voltou). */
    flush,

    /** Roda um pedido na fila, depois do que já estava esperando. A `view` dele chega pelo `idle`. */
    exec(run: () => Promise<QueueResult<V>>): Promise<QueueResult<V>> {
      if (disposed) return Promise.resolve({ ok: false, status: 0, code: "DISPOSED", message: "" });
      return new Promise((resolve) => {
        for (const entry of entries.values()) markReady(entry);
        commands.push({ seq: nextSeq++, run, resolve });
        publish();
        void pump();
      });
    },

    /** Manda tudo e espera a fila esvaziar (antes de publicar, por exemplo). */
    drain(): Promise<void> {
      flush();
      if (!active()) return Promise.resolve();
      return new Promise((resolve) => waiters.push(resolve));
    },

    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    dispose() {
      disposed = true;
      for (const entry of entries.values()) if (entry.timer) clearTimeout(entry.timer);
      entries.clear();
      commands.length = 0;
      listeners.clear();
      const done = waiters;
      waiters = [];
      for (const resolve of done) resolve();
    },
  };
}

export type SaveQueue<V> = ReturnType<typeof createSaveQueue<V>>;
