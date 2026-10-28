import type { PgDatabase } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import type * as schema from "../db/schema";

/**
 * O que os repositórios recebem: tanto o `db` quanto o `tx` de uma transação.
 * Fica de fora o cliente de `db/client.ts`, para importar um repositório não ler o ambiente.
 */
export type Executor = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;
