"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { normalizeEmail } from "@/core/auth";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { errorText, forgotPassword } from "./auth-api";
import { FormMessage, TextField, focusFirstInvalid } from "./fields";
import type { ForgotLabels } from "./labels";

/** “Esqueci a senha” (12 · 8.3): a resposta é a mesma com ou sem conta, e a tela também. */
export function ForgotForm({ labels, loginHref }: { labels: ForgotLabels; loginHref: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    if (normalizeEmail(email) === null) {
      setError(labels.errors.email);
      return focusFirstInvalid(formRef.current);
    }
    setError(undefined);
    setBusy(true);
    const result = await forgotPassword(email);
    setBusy(false);
    if (result.ok) setSent(true);
    else setFormError(errorText(result, labels.errors));
  }

  return (
    <form
      className="stack"
      style={stackGap(4)}
      onSubmit={submit}
      noValidate
      ref={formRef}
      aria-busy={busy || undefined}
    >
      <TextField
        id="forgot-email"
        label={labels.email}
        type="email"
        value={email}
        onChange={setEmail}
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        error={error}
        autoFocus
      />
      {sent ? <FormMessage kind="ok">{labels.sent}</FormMessage> : null}
      {formError ? <FormMessage kind="error">{formError}</FormMessage> : null}
      <BusyButton
        className="btn btn--primary btn--block"
        type="submit"
        busy={busy}
        busyLabel={labels.submitting}
      >
        {labels.submit}
      </BusyButton>
      <Link className="btn btn--ghost btn--block" href={loginHref}>
        {labels.back}
      </Link>
    </form>
  );
}
