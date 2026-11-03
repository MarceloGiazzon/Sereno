"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_REPLY } from "@/core/limits";
import { stackGap } from "../shared/css";
import { replyFailure, replyUrl, type ReplyLabels } from "./reply-state";
import { BusyButton } from "../shared/BusyButton";

type Status = "closed" | "open" | "sending" | "done";

/**
 * "Responder ao bilhete" (T78), embaixo do bilhete de uma faixa já liberada. Só leva o texto, para
 * a faixa desta posição: o servidor confere de novo que ela chegou para esta pessoa e que as
 * respostas estão ligadas. Nada de nome, e nada do que foi escrito volta para a página.
 */
export function ReplyForm({
  slug,
  position,
  labels,
}: {
  slug: string;
  position: number;
  labels: ReplyLabels;
}) {
  const [status, setStatus] = useState<Status>("closed");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = `reply-${position}`;
  const doneRef = useRef<HTMLParagraphElement>(null);
  // O botão de enviar some quando a resposta chega: o foco vai para a mensagem, e não para o <body>.
  useEffect(() => {
    if (status === "done") doneRef.current?.focus();
  }, [status]);
  const blank = body.trim() === "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (blank || status === "sending") return;
    setStatus("sending");
    setError(null);
    let failure = 0;
    try {
      const response = await fetch(replyUrl(slug, position), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (response.status === 201) {
        setBody("");
        setStatus("done");
        return;
      }
      failure = response.status;
    } catch {
      // sem rede: `0`, a mensagem genérica
    }
    setStatus("open");
    setError(labels.errors[replyFailure(failure)]);
  }

  if (status === "closed") {
    return (
      <div className="cluster">
        <button className="btn btn--sm" type="button" onClick={() => setStatus("open")}>
          {labels.open}
        </button>
      </div>
    );
  }

  if (status === "done") {
    return (
      <div className="stack" style={stackGap(2)}>
        <p className="text-s" role="status" tabIndex={-1} ref={doneRef}>
          {labels.done}
        </p>
        <div className="cluster">
          <button
            className="btn btn--ghost btn--sm"
            type="button"
            onClick={() => setStatus("open")}
          >
            {labels.again}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="stack" style={stackGap(3)} onSubmit={(event) => void submit(event)}>
      <div className="field">
        <div className="field__row">
          <label className="field__label" htmlFor={id}>
            {labels.label}
          </label>
          <span className="text-xs subtle">
            {labels.count.replace("{n}", String(body.length)).replace("{max}", String(MAX_REPLY))}
          </span>
        </div>
        <textarea
          className="textarea"
          id={id}
          rows={3}
          maxLength={MAX_REPLY}
          value={body}
          // Durante o envio o texto não muda: apagar tudo tornaria o botão focado `disabled` de
          // verdade (o foco cairia no <body>), e o que fosse digitado seria apagado quando a
          // resposta chegasse. `readOnly` (e não `disabled`) mantém o campo no foco e legível.
          readOnly={status === "sending"}
          onChange={(event) => setBody(event.target.value)}
          aria-describedby={`${id}-lead`}
        />
        <p className="field__hint" id={`${id}-lead`}>
          {labels.lead}
        </p>
      </div>
      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cluster">
        <button
          className="btn btn--sm"
          type="button"
          onClick={() => {
            setStatus("closed");
            setError(null);
          }}
          disabled={status === "sending"}
        >
          {labels.cancel}
        </button>
        <BusyButton
          className="btn btn--primary btn--sm"
          type="submit"
          disabled={blank}
          busy={status === "sending"}
          busyLabel={labels.sending}
        >
          {labels.send}
        </BusyButton>
      </div>
    </form>
  );
}
