import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import path from "node:path";
import { env } from "../env";

export async function runMigrations() {
  // `onnotice`: sem isso, o "já existe, ignorando" do Postgres sai no log a cada boot.
  const client = postgres(env().DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  } finally {
    await client.end();
  }
}
