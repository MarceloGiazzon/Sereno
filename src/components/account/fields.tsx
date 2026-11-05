"use client";

import { useState, type ChangeEvent, type HTMLInputTypeAttribute } from "react";

const ids = (...list: (string | false | undefined | null)[]) =>
  list.filter(Boolean).join(" ") || undefined;

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  /** O texto do erro deste campo; vazio ou ausente = sem erro. */
  error?: string | undefined;
  autoComplete: string;
  required?: boolean;
  maxLength?: number;
  readOnly?: boolean;
  autoFocus?: boolean;
  inputMode?: "email" | "text";
  name?: string;
};

function Message({ id, error, hint }: { id: string; error: string | undefined; hint?: string }) {
  return (
    <>
      {hint ? (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field-result" data-state="error" role="alert" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </>
  );
}

/** Um campo de texto com rótulo, dica e erro ao lado, ligados por `aria-describedby` (06, Acessibilidade). */
export function TextField({
  type = "text",
  ...props
}: FieldProps & { type?: HTMLInputTypeAttribute }) {
  const { id, label, value, onChange, hint, error, ...rest } = props;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        className="input"
        id={id}
        name={rest.name ?? id}
        type={type}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
        autoComplete={rest.autoComplete}
        inputMode={rest.inputMode}
        required={rest.required}
        maxLength={rest.maxLength}
        readOnly={rest.readOnly}
        autoFocus={rest.autoFocus}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids(hint && `${id}-hint`, error && `${id}-error`)}
      />
      <Message id={id} error={error} hint={hint} />
    </div>
  );
}

export type PasswordLabels = { show: string; hide: string; showLabel: string; hideLabel: string };

/**
 * Campo de senha com o botão “Mostrar”. O botão é `type="button"` (não envia o formulário) e diz o estado
 * em `aria-pressed`; o rótulo acessível é o da ação (“Mostrar a senha”).
 */
export function PasswordField({ labels, ...props }: FieldProps & { labels: PasswordLabels }) {
  const { id, label, value, onChange, hint, error, ...rest } = props;
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <div className="field__row field__row--center">
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
        <button
          className="btn btn--ghost btn--sm"
          type="button"
          aria-pressed={shown}
          aria-controls={id}
          aria-label={shown ? labels.hideLabel : labels.showLabel}
          onClick={() => setShown((current) => !current)}
        >
          {shown ? labels.hide : labels.show}
        </button>
      </div>
      <input
        className="input"
        id={id}
        name={rest.name ?? id}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
        autoComplete={rest.autoComplete}
        required={rest.required}
        maxLength={rest.maxLength}
        autoFocus={rest.autoFocus}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids(hint && `${id}-hint`, error && `${id}-error`)}
      />
      <Message id={id} error={error} hint={hint} />
    </div>
  );
}

/** O resultado de um envio (erro ou aviso): lido pelo leitor de tela assim que aparece. */
export function FormMessage({
  kind,
  children,
}: {
  kind: "error" | "ok";
  children: React.ReactNode;
}) {
  return (
    <div className="field-result" data-state={kind} role={kind === "error" ? "alert" : "status"}>
      <p>{children}</p>
    </div>
  );
}

/** Foca o primeiro campo com erro de um formulário (depois de o React pintar os erros). */
export function focusFirstInvalid(form: HTMLFormElement | null): void {
  requestAnimationFrame(() => {
    form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}
