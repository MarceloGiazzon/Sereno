"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { passwordProblem } from "@/core/auth";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { destination, errorText, resetPassword } from "./auth-api";
import { FormMessage, PasswordField, focusFirstInvalid } from "./fields";
import type { ResetLabels } from "./labels";

type Errors = { password?: string; repeat?: string };

/** A senha nova (12 · 8.3), duas vezes. Gravar derruba as outras sessões da conta e abre uma só neste aparelho. */
export function ResetForm({
  labels,
  token,
  forgotHref,
}: {
  labels: ResetLabels;
  token: string;
  forgotHref: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<{ text: string; invalid: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const found: Errors = {};
    const problem = passwordProblem(password);
    if (problem === "short") found.password = labels.errors.passwordShort;
    if (problem === "long") found.password = labels.errors.passwordLong;
    if (!found.password && repeat !== password) found.repeat = labels.errors.passwordMismatch;
    setErrors(found);
    if (found.password || found.repeat) return focusFirstInvalid(formRef.current);

    setBusy(true);
    const result = await resetPassword({ token, password });
    if (result.ok) {
      window.location.assign(destination(result)); // fica ocupado até a página trocar
      return;
    }
    setBusy(false);
    const invalid = result.code === "TOKEN_INVALID";
    setError({ text: invalid ? labels.invalid : errorText(result, labels.errors), invalid });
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
      <PasswordField
        id="reset-password"
        label={labels.password}
        labels={labels.passwordField}
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        maxLength={128}
        hint={labels.passwordHint}
        error={errors.password}
        autoFocus
      />
      <PasswordField
        id="reset-repeat"
        label={labels.repeat}
        labels={labels.passwordField}
        value={repeat}
        onChange={setRepeat}
        autoComplete="new-password"
        maxLength={128}
        error={errors.repeat}
      />
      {error ? (
        <div className="stack" style={stackGap(2)}>
          <FormMessage kind="error">{error.text}</FormMessage>
          {error.invalid ? (
            <>
              <p className="muted">{labels.invalidHint}</p>
              <Link className="btn btn--block" href={forgotHref}>
                {labels.toForgot}
              </Link>
            </>
          ) : null}
        </div>
      ) : null}
      <BusyButton
        className="btn btn--primary btn--block"
        type="submit"
        busy={busy}
        busyLabel={labels.submitting}
      >
        {labels.submit}
      </BusyButton>
    </form>
  );
}
