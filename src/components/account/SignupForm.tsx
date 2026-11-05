"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { normalizeEmail, passwordProblem } from "@/core/auth";
import { MAX_DISPLAY_NAME } from "@/core/auth";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { errorText, resendVerification, signUp } from "./auth-api";
import { FormMessage, PasswordField, TextField, focusFirstInvalid } from "./fields";
import type { SignupLabels } from "./labels";

type Errors = { name?: string; email?: string; password?: string };

/**
 * Criar conta com e-mail e senha (12 · 8.1). O servidor responde 202 igual com e-mail novo ou já cadastrado, então
 * a tela nunca diz se havia conta: só “enviamos um link para …” e o botão de reenviar.
 */
export function SignupForm({
  labels,
  next,
  loginHref,
}: {
  labels: SignupLabels;
  next: string | undefined;
  loginHref: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState<"signup" | "resend" | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);

    const found: Errors = {};
    const trimmed = name.trim();
    if (trimmed === "" || Array.from(trimmed).length > MAX_DISPLAY_NAME)
      found.name = labels.errors.name;
    if (normalizeEmail(email) === null) found.email = labels.errors.email;
    const problem = passwordProblem(password);
    if (problem === "short") found.password = labels.errors.passwordShort;
    if (problem === "long") found.password = labels.errors.passwordLong;
    setErrors(found);
    if (found.name || found.email || found.password) return focusFirstInvalid(formRef.current);

    setBusy("signup");
    const result = await signUp({
      email,
      password,
      displayName: trimmed,
      ...(next ? { next } : {}),
    });
    setBusy(null);
    if (result.ok) {
      setPassword(""); // a senha não fica na tela depois de enviada
      setSentTo(normalizeEmail(email));
    } else {
      setFormError(errorText(result, labels.errors));
    }
  }

  async function resend() {
    if (busy || !sentTo) return;
    setBusy("resend");
    setResent(false);
    const result = await resendVerification(sentTo);
    setBusy(null);
    if (result.ok) setResent(true);
    else setFormError(errorText(result, labels.errors));
  }

  if (sentTo) {
    return (
      <section className="card stack" style={stackGap(4)} aria-labelledby="signup-sent">
        <h2 className="section-title" id="signup-sent">
          {labels.sentTitle}
        </h2>
        <p role="status">{labels.sent.replace("{email}", sentTo)}</p>
        <p className="muted">{labels.sentHint}</p>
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
        {formError ? <FormMessage kind="error">{formError}</FormMessage> : null}
      </section>
    );
  }

  return (
    <form
      className="stack"
      style={stackGap(4)}
      onSubmit={submit}
      noValidate
      ref={formRef}
      aria-busy={busy === "signup" || undefined}
    >
      <TextField
        id="signup-name"
        label={labels.name}
        value={name}
        onChange={setName}
        autoComplete="name"
        maxLength={MAX_DISPLAY_NAME}
        hint={labels.nameHint}
        error={errors.name}
        autoFocus
      />
      <TextField
        id="signup-email"
        label={labels.email}
        type="email"
        value={email}
        onChange={setEmail}
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        error={errors.email}
      />
      <PasswordField
        id="signup-password"
        label={labels.password}
        labels={labels.passwordField}
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        maxLength={128}
        hint={labels.passwordHint}
        error={errors.password}
      />
      {formError ? <FormMessage kind="error">{formError}</FormMessage> : null}
      <BusyButton
        className="btn btn--primary btn--block"
        type="submit"
        busy={busy === "signup"}
        busyLabel={labels.submitting}
      >
        {labels.submit}
      </BusyButton>
      <Link className="btn btn--ghost btn--block" href={loginHref}>
        {labels.have}
      </Link>
    </form>
  );
}
