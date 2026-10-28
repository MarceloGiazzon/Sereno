import { sql } from "drizzle-orm";
import pkg from "../../../../package.json";
import { db } from "@/server/db/client";
import { json } from "@/server/http/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Para o balanceador, o Docker e quem monta a instância. Não devolve detalhe do erro do banco. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
  } catch {
    return json({ ok: false, db: false, version: pkg.version }, { status: 503 });
  }
  return json({ ok: true, db: true, version: pkg.version });
}
