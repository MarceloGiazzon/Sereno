import type { TFunction } from "@/i18n";

// Os textos da página de um convite, tirados do dicionário no servidor (uma função `t` não atravessa a fronteira
// servidor → cliente). `{name}` fica para o cliente preencher.

export const claimLabels = (t: TFunction) => ({
  someone: t("invite.someone"),
  sentMid: t("invite.sentMid"),
  oneOnly: t("invite.oneOnly"),
  asYou: t("invite.asYou", { name: "{name}" }),
  open: t("invite.open"),
  opening: t("invite.opening"),
  openHere: t("invite.openHere"),
  signInOpen: t("invite.signInOpen"),
  withAccount: t("invite.withAccount"),
  inApp: t("invite.inApp"),
  errorGeneric: t("invite.errorGeneric"),
  errorLimit: t("invite.errorLimit"),
});
export type ClaimLabels = ReturnType<typeof claimLabels>;
