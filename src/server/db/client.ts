import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };

// Reaproveita a conexão entre recarregamentos no `next dev` e, em produção, entre as cópias deste módulo:
// o build traz uma no `instrumentation` e outra nas rotas, e sem a variável global cada uma abria o seu
// pool de até 10 conexões (medido no standalone: pico de 12 com 60 requisições ao mesmo tempo; M8, B5).
const sqlClient = globalForDb.sql ?? postgres(env().DATABASE_URL, { max: 10, prepare: false });
globalForDb.sql = sqlClient;

export const db = drizzle(sqlClient, { schema });
export type Db = typeof db;

/** Fecha as conexões. Os scripts de linha de comando chamam no fim, senão o processo não termina. */
export async function closeDb() {
  await sqlClient.end();
  globalForDb.sql = undefined;
}
