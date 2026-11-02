"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_REPORT_DETAILS, type ReportReason } from "@/core/limits";
import { cssVars, stackGap } from "../shared/css";
import { reportFailure, type ReportLabels } from "./report-state";
import { BusyButton } from "../shared/BusyButton";

type Status = "idle" | "sending" | "done";

/** Um link no rodapé, não um botão: a mesma cor do texto ao lado, sem peso e sublinhado. */
const QUIET = {
  ...cssVars({ "--btn-ink": "var(--c-ink-3)" }),
  fontWeight: 400,
  textDecoration: "underline",
} as const;

/**
 * "Denunciar", um botão discreto no rodapé que abre um diálogo com o motivo e, se a pessoa quiser,
 * detalhes. Só leva o `slug`: a página já é pública, e o servidor decide o que fazer com a denúncia.
 */
export function ReportLink({ slug, labels }: { slug: string; labels: ReportLabels }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function close() {
    setOpen(false);
    // Uma denúncia enviada não deixa o formulário preenchido para a próxima.
    if (status === "done") {
      setReason("");
      setDetails("");
      setStatus("idle");
    }
    setError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reason === "" || status === "sending") return;
    setStatus("sending");
    setError(null);
    let failure = 0;
    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, reason, details: details.trim() || undefined }),
      });
      if (response.status === 201) {
        setStatus("done");
        return;
      }
      failure = response.status;
    } catch {
      // sem rede: `0`, a mensagem genérica
    }
    setStatus("idle");
    setError(labels.errors[reportFailure(failure)]);
  }

  return (
    <>
      <button
        className="btn btn--ghost btn--sm"
        type="button"
        style={QUIET}
        onClick={() => setOpen(true)}
      >
        {labels.open}
      </button>
      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby={`report-${slug}-title`}
        onClose={close}
      >
        <form className="stack" style={stackGap(3)} onSubmit={(event) => void submit(event)}>
          <h2 className="section-title" id={`report-${slug}-title`}>
            {labels.title}
          </h2>
          {status === "done" ? (
            <>
              <p role="status">{labels.done}</p>
              <div className="cluster">
                <button className="btn btn--primary" type="button" onClick={close}>
                  {labels.close}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-s muted">{labels.lead}</p>
              <div className="field">
                <label className="field__label" htmlFor={`report-${slug}-reason`}>
                  {labels.reason}
                </label>
                <select
                  className="select"
                  id={`report-${slug}-reason`}
                  required
                  value={reason}
                  onChange={(event) => setReason(event.target.value as ReportReason | "")}
                >
                  <option value="" disabled>
                    {labels.reasonPlaceholder}
                  </option>
                  {labels.reasons.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <div className="field__row">
                  <label className="field__label" htmlFor={`report-${slug}-details`}>
                    {labels.details}
                  </label>
                  <span className="text-xs subtle">
                    {labels.count
                      .replace("{n}", String(details.length))
                      .replace("{max}", String(MAX_REPORT_DETAILS))}
                  </span>
                </div>
                <textarea
                  className="textarea"
                  id={`report-${slug}-details`}
                  rows={4}
                  maxLength={MAX_REPORT_DETAILS}
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                />
              </div>
              {error ? (
                <p className="field-result" data-state="error" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="cluster">
                <button
                  className="btn"
                  type="button"
                  onClick={close}
                  disabled={status === "sending"}
                >
                  {labels.cancel}
                </button>
                <BusyButton
                  className="btn btn--primary"
                  type="submit"
                  disabled={reason === ""}
                  busy={status === "sending"}
                  busyLabel={labels.sending}
                >
                  {labels.send}
                </BusyButton>
              </div>
            </>
          )}
        </form>
      </dialog>
    </>
  );
}
