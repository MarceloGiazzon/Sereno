import type { TFunction } from "@/i18n";
import type { MessageAction } from "@/components/listener/MessageScreen";

/**
 * Os botões da tela “só para convidados” (12 · 8.6): “Entrar” para quem não entrou (se a instância tem como entrar),
 * que volta a esta página, e “Pré-visualizar” só para o dono logado.
 */
export function inviteOnlyActions(
  t: TFunction,
  slug: string,
  header: { account?: { displayName: string } | null; authEnabled?: boolean },
  previewPath: string | null,
): MessageAction[] {
  const actions: MessageAction[] = [];
  if (!header.account && header.authEnabled) {
    actions.push({
      label: t("auth.signIn"),
      href: `/entrar?next=${encodeURIComponent(`/p/${slug}`)}`,
    });
  }
  if (previewPath) actions.push({ label: t("editor.preview"), href: previewPath });
  return actions;
}
