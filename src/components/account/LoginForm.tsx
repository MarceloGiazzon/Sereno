"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { normalizeEmail } from "@/core/auth";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { destination, errorText, logIn, resendVerification } from "./auth-api";
import { FormMessage, PasswordField, TextField, focusFirstInvalid } from "./fields";
import type { LoginLabels } from "./labels";

/**
 * Entrar com e-mail e senha (12 · 8.2). Erros de campo ao lado do campo; o que o servidor recusa
 * (`INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`…) sai num aviso do formulário, com o texto dele, que já vem na língua
 * da pessoa. Senha certa com o e-mail por confirmar oferece reenviar o link. Depois de entrar, a página recarrega
 * inteira no destino, para os Server Components lerem o cookie novo.
 */
export function LoginForm({
  labels,
  next,
  links,
  notice,
}: {
  labels: LoginLabels;
  /** Para onde seguir depois de entrar: já passou por `safeNextPath` no servidor. */
  next: string;
  links: { forgot: string; create: string };
  /** O motivo de ter voltado de um login com Google ou Facebook (`?erro=`), já traduzido. */
  notice: string | null;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState<"login" | "resend" | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    setUnverified(false);
    setResent(false);

    const found: { email?: string; password?: string } = {};
    if (normalizeEmail(email) === null) found.email = labels.errors.email;
    if (password === "") found.password = labels.errors.passwordEmpty;
    setErrors(found);
    if (found.email || found.password) return focusFirstInvalid(formRef.current);

    setBusy("login");
    const result = await logIn({ email, password, next });
    if (result.ok) {
      window.location.assign(destination(result, next)); // fica ocupado até a página trocar
      return;
    }
    setBusy(null);
    setFormError(errorText(result, labels.errors));
    setUnverified(result.code === "EMAIL_UNVERIFIED");
  }

  async function resend() {
    if (busy) return;
    setBusy("resend");
    const result = await resendVerification(email);
    setBusy(null);
    if (result.ok) setResent(true);
    else setFormError(errorText(result, labels.errors));
  }

  return (
    <form
      className="stack"
      style={stackGap(4)}
      onSubmit={submit}
      noValidate
      ref={formRef}
      aria-busy={busy === "login" || undefined}
    >
      {notice ? <FormMessage kind="error">{notice}</FormMessage> : null}
      <TextField
        id="login-email"
        label={labels.email}
        type="email"
        value={email}
        onChange={setEmail}
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        error={errors.email}
        autoFocus
      />
      <PasswordField
        id="login-password"
        label={labels.password}
        labels={labels.passwordField}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        maxLength={128}
        error={errors.password}
      />
      {formError ? <FormMessage kind="error">{formError}</FormMessage> : null}
      {unverified ? (
        <div className="stack" style={stackGap(2)}>
          <BusyButton
            className="btn btn--block"
            type="button"
            busy={busy === "resend"}
            busyLabel={labels.resending}
            onClick={() => void resend()}
          >
            {labels.resend}
          </BusyButton>
          {resent ? <FormMessage kind="ok">{labels.resent}</FormMessage> : null}
        </div>
      ) : null}
      <BusyButton
        className="btn btn--primary btn--block"
        type="submit"
        busy={busy === "login"}
        busyLabel={labels.submitting}
      >
        {labels.submit}
      </BusyButton>
      <Link className="btn btn--ghost btn--block" href={links.forgot}>
        {labels.forgot}
      </Link>
      <div className="stack" style={stackGap(2)}>
        <p className="muted">{labels.noAccount}</p>
        <Link className="btn btn--block" href={links.create}>
          {labels.create}
        </Link>
      </div>
    </form>
  );
}
