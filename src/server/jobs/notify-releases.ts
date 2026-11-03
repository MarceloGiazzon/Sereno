import { releasedCount, timeline } from "../../core/calendar";
import { createT } from "../../i18n";
import { db } from "../db/client";
import { env } from "../env";
import * as pushRepo from "../repos/push";
import { createWebPushSender, localeOf, type PushSender, type SendResult } from "../services/push";
import { calendarConfigOf, releaseSlots } from "../views/listener";

/**
 * Uma assinatura que não é 404 nem 410 só é removida com tantas falhas seguidas **e** depois de tanto
 * tempo falhando sem nenhum envio dar certo: uma queda de rede ou do serviço de push não pode apagar
 * quem espera o aviso (M8, T96, R-24). O aparelho que sumiu de verdade responde 404 ou 410.
 */
const MAX_FAILURES = 5;
export const MAX_FAILING_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * Quanto tempo um envio reserva a assinatura (T97, R-24). Os envios saem em lotes de 10 e a rota da fila
 * tem 120 s; se o processo cair no meio, a reserva vence e o próximo despertar avisa.
 */
export const CLAIM_MS = 2 * 60_000;
/** Envios ao mesmo tempo: o suficiente para não levar minutos com muita gente, sem abrir mil conexões. */
const CONCURRENCY = 10;

/** Quanto tempo se passou desde que a execução começou: soma-se ao `now` injetado, que não anda. */
function stopwatch(): () => number {
  const start = performance.now();
  return () => performance.now() - start;
}

/**
 * Quantas faixas já chegaram para esta assinatura: no calendário fixo vale o da playlist, no modo
 * presente o do ouvinte que assinou. Modo presente sem ouvinte não tem calendário (nada a avisar).
 */
function releasedFor(sub: pushRepo.PendingSubscription, now: Date): number {
  const { playlist } = sub;
  if (playlist.calendarMode === "per_listener" && !sub.listenerStartedAt) return 0;
  return releasedCount(
    timeline(
      calendarConfigOf(playlist),
      releaseSlots(playlist, sub.trackCount),
      now,
      sub.listenerStartedAt ?? undefined,
    ),
  );
}

/**
 * O que uma execução fez: quantas assinaturas tinham aviso devido, quantos saíram, quantos falharam (a
 * próxima execução tenta de novo; um erro inesperado também conta aqui) e quantas foram descartadas
 * porque o serviço de push disse que o aparelho não existe mais. `skipped`: outro envio já estava
 * cuidando da assinatura (T97), o que não é falha.
 */
export interface NotifyResult {
  due: number;
  sent: number;
  failed: number;
  gone: number;
  skipped: number;
}

/**
 * Manda **um** aviso a cada assinatura que tem faixa nova liberada desde o último, mesmo que
 * tenham chegado várias entre duas execuções. Só conta o que já foi liberado (`now` vem de quem
 * chama) e o texto é neutro: posição e título da playlist, nada da faixa, na língua de quem assinou.
 *
 * Antes de enviar reserva a assinatura no banco (`claim`): dois envios ao mesmo tempo não avisam a
 * mesma pessoa duas vezes, e uma reserva que ficou para trás vence sozinha. Se o envio dá certo,
 * anota até onde avisou. 404 e 410 removem a assinatura; outra falha soma ao
 * `failedCount` e marca `failingSince` (sem anotar o aviso, então a próxima execução tenta de novo, com
 * as tentativas espaçadas por `planWake`) e só remove com 5 falhas seguidas **e** 7 dias falhando.
 */
export async function notifyReleases(
  now: Date,
  send?: PushSender,
  elapsedMs: () => number = stopwatch(),
): Promise<NotifyResult> {
  const due = (await pushRepo.listPending(db)).flatMap((sub) => {
    const released = releasedFor(sub, now);
    return released > sub.lastNotifiedPosition ? [{ sub, released }] : [];
  });
  if (due.length === 0) return { due: 0, sent: 0, failed: 0, gone: 0, skipped: 0 };

  // O remetente de verdade só nasce se há o que enviar: sem assinaturas não grava chaves VAPID.
  const sender = send ?? (await createWebPushSender());
  const publicUrl = env().publicUrl;

  const deliver = async ({
    sub,
    released,
  }: (typeof due)[number]): Promise<SendResult | "skipped"> => {
    // `now` é o instante em que a execução começou; os lotes anteriores podem ter levado minutos, e a
    // reserva tem de contar de agora, senão já nasce vencida e outra execução envia de novo.
    const claimAt = new Date(now.getTime() + elapsedMs());
    if (!(await pushRepo.claim(db, sub.id, released, claimAt, CLAIM_MS))) return "skipped";
    try {
      return await deliverClaimed(sub, released);
    } catch (err) {
      // O envio nem chegou a ser decidido: solta a reserva para a próxima execução tentar.
      await pushRepo.release(db, sub.id).catch(() => {});
      throw err;
    }
  };

  const deliverClaimed = async (sub: pushRepo.PendingSubscription, released: number) => {
    const { playlist } = sub;
    const t = createT(localeOf(sub.locale));
    // A liberação N+1 é o epílogo (T77): o texto diz que chegou um último bilhete, nada dele.
    const epilogue = released > sub.trackCount;
    const result = await sender(sub, {
      title: epilogue ? t("push.epilogueTitle") : t("push.title"),
      body: epilogue
        ? t("push.epilogueBody", { title: playlist.title })
        : t("push.body", { n: released, title: playlist.title }),
      url: `${publicUrl}/p/${playlist.slug}`,
      tag: playlist.slug,
    });
    if (result === "sent") {
      await pushRepo.markNotified(db, sub.id, released);
    } else if (result === "gone") {
      await pushRepo.removeById(db, sub.id);
    } else {
      const streak = await pushRepo.bumpFailed(db, sub.id, now);
      if (
        streak &&
        streak.failedCount >= MAX_FAILURES &&
        now.getTime() - streak.failingSince.getTime() >= MAX_FAILING_MS
      ) {
        await pushRepo.removeById(db, sub.id);
      }
    }
    return result;
  };

  const counts = { sent: 0, failed: 0, gone: 0, skipped: 0 };
  for (let i = 0; i < due.length; i += CONCURRENCY) {
    // Um erro inesperado numa assinatura (o banco, por exemplo) não impede o aviso das outras.
    const settled = await Promise.allSettled(due.slice(i, i + CONCURRENCY).map(deliver));
    for (const outcome of settled) {
      if (outcome.status === "fulfilled") {
        counts[outcome.value] += 1;
      } else {
        counts.failed += 1;
        console.error("Falha ao avisar uma assinatura.", outcome.reason);
      }
    }
  }
  return { due: due.length, ...counts };
}
