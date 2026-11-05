import type { TFunction } from "@/i18n";
import type { PasswordLabels } from "./fields";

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
