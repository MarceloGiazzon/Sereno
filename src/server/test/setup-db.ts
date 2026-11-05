import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { resetEnvForTests } from "../env";

// Roda antes de cada arquivo de teste de integração e antes de qualquer import do banco:
// por isso o cliente e as migrations entram por `import()` dinâmico, mais abaixo.
const TEST_URL =
  process.env.DATABASE_URL_TEST ?? "postgres://sereno:sereno@127.0.0.1:5432/sereno_test";

// O TRUNCATE de cada teste apaga tudo. Nunca pode acertar o banco de desenvolvimento.
if (!/\/[^/?]*_test(\?.*)?$/.test(TEST_URL)) {
  throw new Error(
    `DATABASE_URL_TEST deve apontar para um banco que termine em "_test" (recebido: ${TEST_URL.replace(/\/\/[^@]*@/, "//***@")})`,
  );
}
process.env.DATABASE_URL = TEST_URL;
resetEnvForTests();

beforeAll(async () => {
  const { runMigrations } = await import("../db/migrate");
  await runMigrations(); // idempotente: o que já foi aplicado é pulado
});

beforeEach(async () => {
  const { db } = await import("../db/client");
  await db.execute(sql`TRUNCATE playlists, users, instance_settings RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  const shared = globalThis as unknown as { sql?: { end(): Promise<void> } };
  await shared.sql?.end();
  shared.sql = undefined;
});
