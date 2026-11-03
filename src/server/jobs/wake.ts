import { nextReleaseAfter, releasedCount, timeline } from "../../core/calendar";
import { db } from "../db/client";
import { env } from "../env";
import * as pushRepo from "../repos/push";
import type { PushSender } from "../services/push";
import { calendarConfigOf, releaseSlots } from "../views/listener";
import { recordNextWake, recordRun } from "./health";
import { notifyReleases, type NotifyResult } from "./notify-releases";

// Aviso no instante exato (T62). Em vez de espiar de tempos em tempos (cron), calcula-se o próximo instante
// em que uma faixa chega para alguém que pediu aviso e agenda-se **um** despertar para ele. Ao acordar, o
// aviso sai e o próximo é agendado. O despertar é só um relógio: quem decide quem é avisado é sempre o
// `notifyReleases`, que recupera atrasos, então um despertar perdido atrasa o aviso, nunca o perde.

/** O tópico da fila da Vercel. A mensagem leva só o instante: nada da playlist nem das faixas. */
export const WAKE_TOPIC = "wake";
/** A fila entrega com folga de segundos; a mensagem chega este tempo antes e a função espera o resto. */
export const WAKE_LEAD_MS = 15_000;
/** Quanto uma execução espera, no máximo, pelo instante (a função tem tempo limitado). */
export const WAKE_MAX_WAIT_MS = 60_000;
/** Se um envio falhou, tenta de novo daqui a tanto; a cada falha seguida a espera dobra. */
export const WAKE_RETRY_MS = 60_000;
/** O teto da espera entre tentativas (R-24): 1, 2, 4, 8, 16, 32 e depois 60 min. */
export const WAKE_RETRY_MAX_MS = 60 * 60_000;
/** A fila segura uma mensagem por até 7 dias: planejamos no máximo 6 e replanejamos ao acordar. */
export const WAKE_HORIZON_MS = 6 * 24 * 60 * 60 * 1000;
const HOUR_S = 60 * 60;

export interface WakePlan {
  at: Date;
  /** `release`: uma faixa chega neste instante. `retry`: há aviso devido que não saiu. */
  kind: "release" | "retry";
}

/** A espera antes de tentar de novo, depois de `failedCount` falhas seguidas (0 e 1 esperam o mínimo). */
export function retryDelayMs(failedCount: number): number {
  const doublings = Math.min(Math.max(failedCount - 1, 0), 20);
  return Math.min(WAKE_RETRY_MS * 2 ** doublings, WAKE_RETRY_MAX_MS);
}

/**
 * O próximo instante em que alguém precisa ser avisado: o da próxima faixa a chegar para uma
 * assinatura, ou daqui a pouco se já há aviso devido (um envio que falhou; a espera cresce com as
 * falhas seguidas, pela assinatura que menos falhou). `null` se não há o que esperar.
 */
export function planWake(
  subs: readonly pushRepo.PendingSubscription[],
  now: Date,
): WakePlan | null {
  let best: WakePlan | null = null;
  const consider = (candidate: WakePlan) => {
    if (!best || candidate.at < best.at) best = candidate;
  };
  // Só entram as que têm aviso devido; a espera vale a da que menos falhou, para não atrasar a que
  // acabou de cair no mesmo lote.
  let fewestFailures = Infinity;
  for (const sub of subs) {
    // Modo presente sem ouvinte não tem calendário (nada a avisar).
    if (sub.playlist.calendarMode === "per_listener" && !sub.listenerStartedAt) continue;
    // O epílogo entra como a liberação N+1 (T77).
    const entries = timeline(
      calendarConfigOf(sub.playlist),
      releaseSlots(sub.playlist, sub.trackCount),
      now,
      sub.listenerStartedAt ?? undefined,
    );
    if (releasedCount(entries) > sub.lastNotifiedPosition) {
      fewestFailures = Math.min(fewestFailures, sub.failedCount);
    }
    const next = nextReleaseAfter(entries, now);
    if (next) consider({ at: next, kind: "release" });
  }
  if (fewestFailures !== Infinity) {
    consider({ at: new Date(now.getTime() + retryDelayMs(fewestFailures)), kind: "retry" });
  }
  return best;
}

/** Quem acorda a aplicação no instante `at`. */
export interface WakeBackend {
  name: string;
  schedule(at: Date, now: Date): Promise<void>;
}

/**
 * Vercel: uma mensagem com atraso na Vercel Queues (beta, grátis no Hobby). A chave de idempotência é o
 * instante, então planejar o mesmo instante duas vezes manda uma mensagem só.
 */
export const queueBackend: WakeBackend = {
  name: "queue",
  async schedule(at, now) {
    const { send } = await import("@vercel/queue");
    const delaySeconds = Math.max(
      0,
      Math.floor((at.getTime() - WAKE_LEAD_MS - now.getTime()) / 1000),
    );
    await send(
      WAKE_TOPIC,
      { at: at.toISOString() },
      {
        delaySeconds,
        retentionSeconds: delaySeconds + HOUR_S,
        idempotencyKey: `wake-${at.getTime()}`,
      },
    );
  },
};

interface TimerState {
  timer: NodeJS.Timeout | null;
  at: Date | null;
  on: boolean;
  send: PushSender | undefined;
}

// Numa variável global, como em `limiters.ts`: no build de produção este módulo aparece em **duas**
// cópias, a embutida no `instrumentation` (que liga o temporizador) e a das rotas. Com variáveis de
// módulo, `wakeAfterChange()` das rotas via `timerOn` desligado e não agendava nada no Docker (M8, B5).
const shared = globalThis as unknown as { serenoWake?: TimerState };
const state = (shared.serenoWake ??= { timer: null, at: null, on: false, send: undefined });

/**
 * Docker/VPS: um `setTimeout` para o instante, no próprio processo. Só vale depois de `enableTimerWake`
 * (o agendador interno); sem ele (testes, Vercel) não agenda nada.
 */
export const timerBackend: WakeBackend = {
  name: "timer",
  async schedule(at, now) {
    if (!state.on) return;
    // Já há um despertar nesse instante ou antes: o replanejamento que ele faz cobre o resto.
    if (state.timer && state.at && state.at <= at) return;
    if (state.timer) clearTimeout(state.timer);
    state.at = at;
    state.timer = setTimeout(
      () => {
        state.timer = null;
        state.at = null;
        runWake(undefined, undefined, undefined, state.send).catch((err) =>
          console.error("Falha no despertar do aviso.", err),
        );
      },
      Math.max(0, at.getTime() - now.getTime()),
    );
    state.timer.unref();
  },
};

/**
 * Liga o despertar por temporizador; devolve a função que o desliga. `send` troca o remetente de push
 * (só os testes o usam; sem ele vale o Web Push de verdade).
 */
export function enableTimerWake(send?: PushSender): () => void {
  state.on = true;
  state.send = send;
  return () => {
    state.on = false;
    state.send = undefined;
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
    state.at = null;
  };
}

/** Na Vercel, a fila; no Docker, o temporizador (se o agendador interno o ligou); senão ninguém. */
export function defaultBackend(): WakeBackend | null {
  if (env().VERCEL === "1") return queueBackend;
  return state.on ? timerBackend : null;
}

/**
 * Planeja e agenda o próximo despertar. Idempotente e barato de repetir: chamada depois de qualquer coisa
 * que mude os instantes (assinar, mudar o calendário, faixa nova) e a cada despertar.
 */
export async function ensureWake(
  now: Date,
  backend: WakeBackend | null = defaultBackend(),
): Promise<WakePlan | null> {
  if (!backend) return null;
  const plan = planWake(await pushRepo.listPending(db), now);
  if (!plan) {
    await recordNextWake(now, backend.name, null);
    return null;
  }
  const horizon = new Date(now.getTime() + WAKE_HORIZON_MS);
  const at = plan.at < horizon ? plan.at : horizon;
  await backend.schedule(at, now);
  await recordNextWake(now, backend.name, at);
  return { ...plan, at };
}

/** Para as rotas: agenda depois de uma mudança, sem nunca fazer a mudança falhar por causa disso. */
export async function wakeAfterChange(): Promise<void> {
  try {
    await ensureWake(new Date());
  } catch (err) {
    console.error("Falha ao agendar o próximo aviso.", err);
  }
}

const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Espera até o relógio chegar a `at` (um `setTimeout` pode acordar um instante antes). */
export async function sleepUntil(
  at: Date,
  clock: () => Date = () => new Date(),
  sleep: (ms: number) => Promise<void> = sleepMs,
): Promise<void> {
  for (
    let left = at.getTime() - clock().getTime();
    left > 0;
    left = at.getTime() - clock().getTime()
  ) {
    await sleep(left);
  }
}

/**
 * O que um despertar faz: se uma faixa chega daqui a pouco, espera o instante exato; avisa quem tem faixa
 * nova; e agenda o próximo. Não confia em nada da mensagem que o acordou: só olha o banco e o relógio.
 */
export async function runWake(
  clock: () => Date = () => new Date(),
  backend: WakeBackend | null = defaultBackend(),
  sleep: (ms: number) => Promise<void> = sleepMs,
  send?: PushSender,
): Promise<NotifyResult> {
  const plan = planWake(await pushRepo.listPending(db), clock());
  if (plan?.kind === "release") {
    const wait = plan.at.getTime() - clock().getTime();
    if (wait > 0 && wait <= WAKE_MAX_WAIT_MS) await sleepUntil(plan.at, clock, sleep);
  }
  const result = await notifyReleases(clock(), send);
  await recordRun("wake", clock(), result);
  await ensureWake(clock(), backend);
  return result;
}
