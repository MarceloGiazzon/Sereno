import { z } from "zod";
import { db } from "../db/client";
import * as pushRepo from "../repos/push";
import * as settingsRepo from "../repos/settings";
import { NOTICE_SOURCES, type NoticeSource } from "../views/admin";
import type { NotifyResult } from "./notify-releases";

// O registro dos avisos (T65), para o `/admin` mostrar se eles estão saindo: na Vercel os logs do Hobby
// duram 1 h, então o que aconteceu de madrugada só fica sabido se ficar no banco. Cada origem grava a sua
// chave em `instance_settings`, sobrescrevendo a anterior (uma linha por origem, nunca um histórico), e
// nada de uma faixa nem de quem assinou entra aqui: só horários e contagens.

const runKey = (source: NoticeSource) => `notices.${source}`;
const NEXT_WAKE_KEY = "notices.next-wake";

const count = z.int().nonnegative();
const runSchema = z.object({
  at: z.iso.datetime(),
  due: count,
  sent: count,
  failed: count,
  gone: count,
});
const nextWakeSchema = z.object({
  /** Quando o despertar foi planejado. */
  plannedAt: z.iso.datetime(),
  /** Para quando; `null` se não havia nada a esperar. */
  at: z.iso.datetime().nullable(),
  backend: z.string(),
});

export type NoticeRun = z.infer<typeof runSchema>;
export type NextWake = z.infer<typeof nextWakeSchema>;

export interface NoticeHealth {
  runs: Partial<Record<NoticeSource, NoticeRun>>;
  nextWake: NextWake | null;
  subscriptions: { total: number; failing: number };
}

/** Grava sem nunca derrubar quem chamou: o aviso importa mais que o registro dele. */
async function save(key: string, value: unknown): Promise<void> {
  try {
    await settingsRepo.put(db, key, value);
  } catch (err) {
    console.error("Falha ao registrar a saúde dos avisos.", err);
  }
}

export function recordRun(source: NoticeSource, at: Date, result: NotifyResult): Promise<void> {
  return save(runKey(source), {
    at: at.toISOString(),
    due: result.due,
    sent: result.sent,
    failed: result.failed,
    gone: result.gone,
  } satisfies NoticeRun);
}

export function recordNextWake(plannedAt: Date, backend: string, at: Date | null): Promise<void> {
  return save(NEXT_WAKE_KEY, {
    plannedAt: plannedAt.toISOString(),
    at: at ? at.toISOString() : null,
    backend,
  } satisfies NextWake);
}

/** O que está gravado. Um valor que não tem o formato esperado (de uma versão antiga, digamos) conta como ausente. */
export async function readNoticeHealth(): Promise<NoticeHealth> {
  const [subscriptions, nextWake, ...runs] = await Promise.all([
    pushRepo.countHealth(db),
    settingsRepo.get(db, NEXT_WAKE_KEY),
    ...NOTICE_SOURCES.map((source) => settingsRepo.get(db, runKey(source))),
  ]);
  const health: NoticeHealth = {
    runs: {},
    nextWake: nextWakeSchema.safeParse(nextWake).data ?? null,
    subscriptions,
  };
  NOTICE_SOURCES.forEach((source, i) => {
    const run = runSchema.safeParse(runs[i]);
    if (run.success) health.runs[source] = run.data;
  });
  return health;
}
