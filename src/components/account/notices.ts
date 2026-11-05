import type { TFunction } from "@/i18n";

/**
 * O aviso de `/entrar?erro=<código>&provedor=<id>` (a volta de um login com Google ou Facebook que não deu certo,
 * 12 · 8.4). Só os códigos conhecidos viram texto: o resto da URL nunca é mostrado (nada de refletir o que a pessoa,
 * ou um link malicioso, escreveu na barra de endereço).
 */
export function loginNotice(
  code: string | undefined,
  provider: string | undefined,
  t: TFunction,
): string | null {
  const name =
    provider === "google" || provider === "facebook" ? t(`auth.provider.${provider}`) : null;
  switch (code) {
    case "cancelado":
      return t("auth.notice.cancelado");
    case "state":
      return t("auth.notice.state");
    case "email-em-uso":
      return name ? t("auth.notice.emailEmUso", { provider: name }) : t("auth.error.generic");
    case "provedor":
      return name ? t("auth.notice.provedor", { provider: name }) : t("auth.error.generic");
    default:
      return null;
  }
}

/** `?x=1&x=2` chega como lista: vale o primeiro. */
export const firstParam = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** `/criar-conta?next=…`, e só leva o `next` se ele não for o padrão (o endereço fica curto). */
export function withNext(path: string, next: string | undefined): string {
  return next && next !== "/conta" ? `${path}?next=${encodeURIComponent(next)}` : path;
}
