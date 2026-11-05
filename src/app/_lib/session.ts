import { cookies, headers } from "next/headers";
import { cache } from "react";
import { authMethods } from "@/server/auth/config";
import { resolveSession } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { SESSION_COOKIE } from "@/server/http/respond";

/**
 * A conta deste pedido, ou `null`. Só para Server Components. Uma ida ao banco por pedido (o `cache`), e
 * nenhuma para quem não tem o cookie da sessão. **Não passe o objeto inteiro a um componente**: o cabeçalho
 * recebe só o nome (`currentAccount`).
 */
export const currentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const found = await resolveSession(db, token, getNow(await headers()));
  return found?.user ?? null;
});

/** O que o cabeçalho pode receber (D13): só o nome, mais se a instância tem alguma forma de entrar. */
export async function currentAccount() {
  const user = await currentUser();
  return {
    account: user ? { displayName: user.displayName } : null,
    authEnabled: authMethods().any,
  };
}
