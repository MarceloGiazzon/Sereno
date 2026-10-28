import { defineConfig } from "drizzle-kit";

// O drizzle-kit não carrega o .env sozinho (Node 24 tem process.loadEnvFile).
try {
  process.loadEnvFile(".env");
} catch {
  /* sem .env: usa o ambiente */
}

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
