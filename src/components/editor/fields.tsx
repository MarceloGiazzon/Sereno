"use client";

import type { HTMLInputTypeAttribute, ReactNode } from "react";
import type { Bound } from "./EditorContext";

const ids = (...parts: (string | false | undefined)[]) =>
  parts.filter(Boolean).join(" ") || undefined;

/** Rótulo, campo, dica e erro (`role="alert"`) de um campo de texto ligado ao servidor. */
export function TextField({
  id,
  label,
  optionalText,
  hint,
  bound,
  multiline,
  rows,
  type = "text",
  maxLength,
  disabled,
  immediate,
  autoFocus,
  counter,
  min,
  max,
  className,
  inputMode,
  autoComplete = "off",
  placeholder,
  lang,
}: {
  id: string;
  label: string;
  /** "(opcional)" ao lado do rótulo. */
  optionalText?: string;
  hint?: string;
  bound: Bound;
  multiline?: boolean;
  rows?: number;
  type?: HTMLInputTypeAttribute;
  maxLength?: number;
  disabled?: boolean;
  /** Seleção, data e hora salvam na hora; texto espera a pausa da digitação. */
  immediate?: boolean;
  autoFocus?: boolean;
  /** Ao lado do rótulo, como o contador do bilhete. */
  counter?: ReactNode;
  min?: string;
  max?: string;
  className?: string;
  inputMode?: "text" | "url" | "numeric";
  autoComplete?: string;
  placeholder?: string;
  /** O idioma do texto digitado: o corretor ortográfico do navegador segue o `lang` do campo. */
  lang?: string;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const common = {
    id,
    value: bound.value,
    disabled,
    maxLength,
    autoFocus,
    autoComplete,
    placeholder,
    lang,
    "aria-invalid": bound.error ? true : undefined,
    "aria-describedby": ids(hint && hintId, bound.error && errorId),
    onFocus: bound.onFocus,
    onBlur: bound.onBlur,
  };
  const labelNode = (
    <label className="field__label" htmlFor={id}>
      {label}
      {optionalText ? <small> {optionalText}</small> : null}
    </label>
  );

  return (
    <div className="field">
      {counter ? (
        <div className="field__row">
          {labelNode}
          {counter}
        </div>
      ) : (
        labelNode
      )}
      {multiline ? (
        <textarea
          {...common}
          className={`textarea${className ? ` ${className}` : ""}`}
          rows={rows}
          onChange={(event) => bound.onChange(event.target.value, immediate)}
        />
      ) : (
        <input
          {...common}
          className={`input${className ? ` ${className}` : ""}`}
          type={type}
          min={min}
          max={max}
          inputMode={inputMode}
          onChange={(event) => bound.onChange(event.target.value, immediate)}
        />
      )}
      {hint ? (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {bound.error ? (
        <p className="field-result" data-state="error" role="alert" id={errorId}>
          {bound.error}
        </p>
      ) : null}
    </div>
  );
}

export function SelectField({
  id,
  label,
  bound,
  options,
  disabled,
  hint,
}: {
  id: string;
  label: string;
  bound: Bound;
  options: { id: string; label: string; disabled?: boolean }[];
  disabled?: boolean;
  hint?: string;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select
        className="select"
        id={id}
        value={bound.value}
        disabled={disabled}
        aria-invalid={bound.error ? true : undefined}
        aria-describedby={ids(hint && hintId, bound.error && errorId)}
        onFocus={bound.onFocus}
        onBlur={bound.onBlur}
        onChange={(event) => bound.onChange(event.target.value, true)}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {bound.error ? (
        <p className="field-result" data-state="error" role="alert" id={errorId}>
          {bound.error}
        </p>
      ) : null}
    </div>
  );
}
