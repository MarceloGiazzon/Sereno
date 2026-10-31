import { eq, sql } from "drizzle-orm";
import { instanceSettings } from "../db/schema";
import type { Executor } from "./executor";

export async function get(db: Executor, key: string): Promise<unknown> {
  const [row] = await db
    .select({ value: instanceSettings.value })
    .from(instanceSettings)
    .where(eq(instanceSettings.key, key))
    .limit(1);
  return row?.value;
}

/**
 * Grava só se a chave ainda não existe (`ON CONFLICT DO NOTHING`): com dois pedidos ao mesmo tempo
 * vale o primeiro, e quem perdeu relê. Devolve se este pedido foi o que gravou.
 */
export async function insertIfAbsent(db: Executor, key: string, value: unknown): Promise<boolean> {
  const rows = await db
    .insert(instanceSettings)
    .values({ key, value })
    .onConflictDoNothing()
    .returning({ key: instanceSettings.key });
  return rows.length > 0;
}

/** Grava ou substitui o valor da chave (para o que muda sempre, como o registro dos avisos). */
export async function put(db: Executor, key: string, value: unknown): Promise<void> {
  await db
    .insert(instanceSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: instanceSettings.key, set: { value, updatedAt: sql`now()` } });
}
