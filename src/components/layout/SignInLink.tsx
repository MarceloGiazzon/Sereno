"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { safeNextPath } from "@/core/auth";

// Onde voltar depois de entrar não faz sentido, ou não deve ir na URL: o token de edição (`/e/`) e o
// código de um convite (`/c/`) são segredos e acabariam no endereço de `/entrar` (e nos logs); as telas
// da própria conta levam ao padrão (`/conta`).
const NO_RETURN =
  /^\/(e|c|admin|entrar|criar-conta|verificar-email|esqueci-senha|redefinir-senha|conta)(\/|$)/;

/** `/entrar` com o caminho de volta, quando há um que valha a pena. */
export function signInHref(pathname: string | null): string {
  const next = safeNextPath(pathname, "");
  return next === "" || NO_RETURN.test(next)
    ? "/entrar"
    : `/entrar?next=${encodeURIComponent(next)}`;
}

/** O “Entrar” do cabeçalho: leva à tela de entrar e, depois, de volta a esta página. */
export function SignInLink({ label }: { label: string }) {
  return (
    <Link className="btn btn--ghost btn--sm" href={signInHref(usePathname())} prefetch={false}>
      {label}
    </Link>
  );
}
