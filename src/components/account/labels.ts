import type { TFunction } from "@/i18n";
import type { PasswordLabels } from "./fields";
import type { ReceivedLabels } from "../invite/ReceivedList";
import type { OwnedLabels } from "./OwnedList";

// Os textos de cada tela de conta, tirados do dicionário no servidor (uma função `t` não atravessa a fronteira
// servidor → cliente). Funções puras, para a página e o teste montarem o mesmo objeto.

export type FieldErrors = {
  email: string;
  passwordEmpty: string;
  passwordShort: string;
  passwordLong: string;
  passwordMismatch: string;
  name: string;
  network: string;
  generic: string;
};

export const passwordLabels = (t: TFunction): PasswordLabels => ({
  show: t("auth.show"),
  hide: t("auth.hide"),
  showLabel: t("auth.showLabel"),
  hideLabel: t("auth.hideLabel"),
});

export const fieldErrors = (t: TFunction): FieldErrors => ({
  email: t("auth.error.email"),
  passwordEmpty: t("auth.error.passwordEmpty"),
  passwordShort: t("auth.error.passwordShort"),
  passwordLong: t("auth.error.passwordLong"),
  passwordMismatch: t("auth.error.passwordMismatch"),
  name: t("auth.error.name"),
  network: t("auth.error.network"),
  generic: t("auth.error.generic"),
});

export const loginLabels = (t: TFunction) => ({
  email: t("auth.email"),
  password: t("auth.password"),
  submit: t("auth.login.submit"),
  submitting: t("auth.login.submitting"),
  forgot: t("auth.login.forgot"),
  noAccount: t("auth.login.noAccount"),
  create: t("auth.login.create"),
  resend: t("auth.login.resend"),
  resending: t("auth.login.resending"),
  resent: t("auth.login.resent"),
  passwordField: passwordLabels(t),
  errors: fieldErrors(t),
});
export type LoginLabels = ReturnType<typeof loginLabels>;

export const signupLabels = (t: TFunction) => ({
  name: t("auth.name"),
  nameHint: t("auth.nameHint"),
  email: t("auth.email"),
  password: t("auth.passwordNew"),
  passwordHint: t("auth.passwordHint"),
  submit: t("auth.signup.submit"),
  submitting: t("auth.signup.submitting"),
  have: t("auth.signup.have"),
  sentTitle: t("auth.signup.sentTitle"),
  // `{email}` fica para o cliente preencher com o que a pessoa digitou.
  sent: t("auth.signup.sent", { email: "{email}" }),
  sentHint: t("auth.signup.sentHint"),
  resend: t("auth.signup.resend"),
  resending: t("auth.signup.resending"),
  resent: t("auth.signup.resent"),
  passwordField: passwordLabels(t),
  errors: fieldErrors(t),
});
export type SignupLabels = ReturnType<typeof signupLabels>;

export const verifyLabels = (t: TFunction) => ({
  submit: t("auth.verify.submit"),
  submitting: t("auth.verify.submitting"),
  invalid: t("auth.verify.invalid"),
  invalidHint: t("auth.verify.invalidHint"),
  toLogin: t("auth.verify.toLogin"),
  errors: fieldErrors(t),
});
export type VerifyLabels = ReturnType<typeof verifyLabels>;

export const forgotLabels = (t: TFunction) => ({
  email: t("auth.email"),
  submit: t("auth.forgot.submit"),
  submitting: t("auth.forgot.submitting"),
  sent: t("auth.forgot.sent"),
  back: t("auth.forgot.back"),
  errors: fieldErrors(t),
});
export type ForgotLabels = ReturnType<typeof forgotLabels>;

export const resetLabels = (t: TFunction) => ({
  password: t("auth.passwordNew"),
  repeat: t("auth.passwordRepeat"),
  passwordHint: t("auth.passwordHint"),
  submit: t("auth.reset.submit"),
  submitting: t("auth.reset.submitting"),
  invalid: t("auth.reset.invalid"),
  invalidHint: t("auth.reset.invalidHint"),
  toForgot: t("auth.reset.toForgot"),
  passwordField: passwordLabels(t),
  errors: fieldErrors(t),
});
export type ResetLabels = ReturnType<typeof resetLabels>;

/** Os textos da lista de playlists da conta (a tela Conta e a página inicial). */
export const ownedLabels = (t: TFunction): OwnedLabels => ({
  edit: t("home.edit"),
  open: t("home.open"),
  editNamed: t("home.editNamed"),
  openNamed: t("home.openNamed"),
  untitled: t("home.untitled"),
  status: {
    draft: t("account.status.draft"),
    published: t("account.status.published"),
    paused: t("account.status.paused"),
    removed: t("account.status.removed"),
  },
  inviteOnly: t("account.audienceInvite"),
  trackOne: t("editor.trackCountOne"),
  // `{n}` fica para quem desenha a linha.
  trackMany: t("editor.trackCountMany", { n: "{n}" }),
});

/** Os textos da lista de playlists recebidas por convite (a tela Conta e a página inicial). `{name}` fica para a linha. */
export const receivedLabels = (t: TFunction): ReceivedLabels => ({
  open: t("home.open"),
  openNamed: t("home.openNamed"),
  untitled: t("home.untitled"),
  from: t("account.receivedFrom", { name: "{name}" }),
  someone: t("account.receivedSomeone"),
  paused: t("account.status.paused"),
});

export const accountLabels = (t: TFunction) => ({
  mine: t("account.mine"),
  receivedList: receivedLabels(t),
  receivedEmpty: t("account.receivedEmpty"),
  claimsAttached: {
    one: t("account.claimsAttachedOne"),
    // `{n}` fica para o cliente preencher.
    many: t("account.claimsAttachedMany", { n: "{n}" }),
  },
  owned: ownedLabels(t),
  mineEmpty: t("account.mineEmpty"),
  mineNew: t("account.mineNew"),
  attachLocal: {
    // `{n}` fica para o cliente preencher.
    titleOne: t("account.attachLocal.titleOne"),
    titleMany: t("account.attachLocal.titleMany", { n: "{n}" }),
    body: t("account.attachLocal.body"),
    submit: t("account.attachLocal.submit"),
    submitting: t("account.attachLocal.submitting"),
    doneOne: t("account.attachLocal.doneOne"),
    doneMany: t("account.attachLocal.doneMany", { n: "{n}" }),
    none: t("account.attachLocal.none"),
    skipped: t("account.attachLocal.skipped"),
  },
  received: t("account.received"),
  soon: t("account.soon"),
  data: t("account.data"),
  profile: {
    name: t("account.name"),
    nameSave: t("account.nameSave"),
    saving: t("account.saving"),
    nameSaved: t("account.nameSaved"),
    locale: t("account.locale"),
    localeHint: t("account.localeHint"),
    localeSaved: t("account.localeSaved"),
  },
  email: {
    label: t("account.email"),
    verified: t("account.emailVerified"),
    unverified: t("account.emailUnverified"),
    resend: t("account.emailResend"),
    resending: t("account.emailResending"),
    resent: t("account.emailResent"),
    none: t("account.emailNone"),
    addHint: t("account.emailAddHint"),
    addSubmit: t("account.emailAddSubmit"),
    adding: t("account.emailAdding"),
    // `{email}` fica para o cliente preencher com o que a pessoa digitou.
    sent: t("account.emailSent", { email: "{email}" }),
  },
  methods: {
    title: t("account.methods"),
    password: t("account.methodPassword"),
    passwordSet: t("account.passwordSet"),
    passwordNone: t("account.passwordNone"),
    linked: t("account.linked"),
    notLinked: t("account.notLinked"),
    link: t("account.link"),
    unlink: t("account.unlink"),
    unlinking: t("account.unlinking"),
    // `{provider}` fica para o cliente preencher.
    unlinked: t("account.unlinked", { provider: "{provider}" }),
    providers: { google: t("auth.provider.google"), facebook: t("auth.provider.facebook") },
    change: t("account.passwordChange"),
    create: t("account.passwordCreate"),
    current: t("account.passwordCurrent"),
    new: t("account.passwordNew"),
    repeat: t("account.passwordRepeat"),
    hint: t("auth.passwordHint"),
    submit: t("account.passwordSubmit"),
    saving: t("account.saving"),
    saved: t("account.passwordSaved"),
    needsEmail: t("account.passwordNeedsEmail"),
    passwordField: passwordLabels(t),
  },
  session: {
    title: t("account.session"),
    signOut: t("account.signOut"),
    signingOut: t("account.signingOut"),
    signOutAll: t("account.signOutAll"),
    signOutAllHint: t("account.signOutAllHint"),
  },
  del: {
    open: t("account.delete"),
    hint: t("account.deleteHint"),
    title: t("account.deleteTitle"),
    body: t("account.deleteBody"),
    // `{n}` e `{what}` ficam para o cliente preencher.
    playlists: t("account.deletePlaylists", { n: "{n}" }),
    playlistsHint: t("account.deletePlaylistsHint"),
    confirm: t("account.deleteConfirm", { what: "{what}" }),
    word: t("account.deleteWord"),
    cancel: t("account.deleteCancel"),
    action: t("account.deleteAction"),
    deleting: t("account.deleting"),
  },
  errors: fieldErrors(t),
});
export type AccountLabels = ReturnType<typeof accountLabels>;

/** O aviso de `/conta?erro=<código>&provedor=<id>` (a volta de “Ligar o Google” que não deu certo). */
export function accountNotice(
  code: string | undefined,
  provider: string | undefined,
  t: TFunction,
): string | null {
  const name =
    provider === "google" || provider === "facebook" ? t(`auth.provider.${provider}`) : null;
  switch (code) {
    case "identidade-em-uso":
      return name
        ? t("account.notice.identidadeEmUso", { provider: name })
        : t("auth.error.generic");
    case "provedor-ja-ligado":
      return name
        ? t("account.notice.provedorJaLigado", { provider: name })
        : t("auth.error.generic");
    case "cancelado":
      return t("auth.notice.cancelado");
    case "state":
      return t("auth.notice.state");
    case "provedor":
      return name ? t("auth.notice.provedor", { provider: name }) : t("auth.error.generic");
    default:
      return null;
  }
}
