import { eq } from "drizzle-orm";
import { users, type User } from "../db/schema";
import type { Executor } from "./executor";

export type NewUser = typeof users.$inferInsert;
/** O que pode mudar. O id e as datas de controle não mudam por aqui. */
export type UserPatch = Partial<Omit<NewUser, "id" | "createdAt" | "updatedAt">>;

export async function findById(db: Executor, id: string): Promise<User | undefined> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row;
}

/** Procura pelo e-mail **já normalizado** (`normalizeEmail`); nunca passe o texto como veio. */
export async function findByEmail(db: Executor, email: string): Promise<User | undefined> {
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return row;
}

/**
 * Segura a linha até o fim da transação: duas senhas erradas ao mesmo tempo contam as duas, e dois
 * cadastros do mesmo e-mail se enfileiram. Só faz sentido dentro de `db.transaction`.
 */
export async function lockById(db: Executor, id: string): Promise<User | undefined> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1).for("update");
  return row;
}

/** Como `lockById`, mas pelo e-mail normalizado. Só dentro de `db.transaction`. */
export async function lockByEmail(db: Executor, email: string): Promise<User | undefined> {
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1).for("update");
  return row;
}

export async function insert(db: Executor, values: NewUser): Promise<User> {
  const [row] = await db.insert(users).values(values).returning();
  return row!;
}

/**
 * Cria a conta **se o e-mail ainda não existe**; se já existe (dois cadastros ao mesmo tempo), não faz nada e
 * devolve `undefined` em vez de abortar a transação com uma violação de unicidade.
 */
export async function insertIfAbsent(db: Executor, values: NewUser): Promise<User | undefined> {
  const [row] = await db
    .insert(users)
    .values(values)
    .onConflictDoNothing({ target: users.email })
    .returning();
  return row;
}

/** Atualiza `updatedAt` sozinho. Devolve `undefined` se a conta não existe. */
export async function update(
  db: Executor,
  id: string,
  patch: UserPatch,
  now: Date = new Date(),
): Promise<User | undefined> {
  const [row] = await db
    .update(users)
    .set({ ...patch, updatedAt: now })
    .where(eq(users.id, id))
    .returning();
  return row;
}

/** Apaga a conta. Sessões, identidades e tokens de e-mail saem junto (cascade); as playlists ficam sem dono. */
export async function remove(db: Executor, id: string): Promise<boolean> {
  const rows = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
  return rows.length > 0;
}
