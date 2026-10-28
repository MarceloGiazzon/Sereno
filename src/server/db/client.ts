import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };

// Reaproveita a conexão entre recarregamentos no `next dev`.
const sqlClient = globalForDb.sql ?? postgres(env().DATABASE_URL, { max: 10, prepare: false });
if (env().NODE_ENV !== "production") globalForDb.sql = sqlClient;

export const db = drizzle(sqlClient, { schema });
export type Db = typeof db;

/** Fecha as conexões. Os scripts de linha de comando chamam no fim, senão o processo não termina. */
export async function closeDb() {
  await sqlClient.end();
  globalForDb.sql = undefined;
}
