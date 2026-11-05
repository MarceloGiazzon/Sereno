"use client";

import { useEffect, useRef, useState } from "react";
import { BusyButton } from "../shared/BusyButton";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { errorMessage } from "./errors";

/**
 * “Despublicar” (M9, D7), em “Mais opções”, só numa publicada. Despublicar é **pausar**: o mesmo endereço, quem abre o
 * link vê que a playlist está pausada, os avisos param, e dá para publicar de novo. Pede confirmação numa janela da
 * própria página (nada de `confirm()`), como o “Apagar playlist”.
 */
export function UnpublishPlaylist() {
  const { t, state, queue, api } = useEditor();
  const title = state.view.playlist.title.trim();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function ask() {
    setError(null);
    setOpen(true);
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    await queue.drain(); // o que ainda ia para o servidor entra antes da pausa
    const result = await queue.exec(() => api.unpublish());
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result, t));
      return;
    }
    // A `view` nova traz a playlist pausada: este botão some e a barra de baixo passa a oferecer “Publicar de novo”.
    setOpen(false);
  }

  return (
    <section className="stack" style={stackGap(2)} aria-label={t("editor.unpublishSection")}>
      <div>
        <button className="btn btn--sm" type="button" onClick={ask}>
          {t("editor.unpublish")}
        </button>
      </div>
      <p className="text-xs subtle">{t("editor.unpublishHint")}</p>

      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby="unpublish-title"
        onCancel={(event) => {
          if (busy) event.preventDefault(); // Esc no meio do envio (T103)
        }}
        onClose={() => {
          if (busy) dialog.current?.showModal();
          else setOpen(false);
        }}
      >
        <div className="stack" style={stackGap(3)}>
          <h2 className="section-title" id="unpublish-title">
            {t("editor.unpublishTitle", { title })}
          </h2>
          <p className="text-s muted">{t("editor.unpublishBody")}</p>
          {error ? (
            <p className="field-result" data-state="error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="cluster">
            <button
              className="btn"
              type="button"
              onClick={() => {
                if (!busy) setOpen(false);
              }}
              aria-disabled={busy || undefined}
            >
              {t("editor.cancel")}
            </button>
            <BusyButton
              className="btn btn--primary"
              type="button"
              onClick={() => void confirm()}
              busy={busy}
              busyLabel={t("editor.unpublishing")}
            >
              {t("editor.unpublishAction")}
            </BusyButton>
          </div>
        </div>
      </dialog>
    </section>
  );
}
