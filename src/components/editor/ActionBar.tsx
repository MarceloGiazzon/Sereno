"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { publishBlocker } from "./editor-state";
import { errorMessage } from "./errors";
import { firstReleaseText } from "./labels";
import { BusyButton } from "../shared/BusyButton";

/**
 * A barra fixa do rodapé. Antes de publicar: "Pré-visualizar" e "Publicar", que pede confirmação
 * mostrando quando a primeira música chega. Depois (com a playlist no ar, que o cabeçalho e o painel de compartilhar já dizem): "Pré-visualizar" e o atalho para a playlist.
 * Pausada (M9, D7): "Pré-visualizar" e "Publicar de novo", sem confirmação (é voltar ao que já estava no ar).
 */
export function ActionBar() {
  const { t, state, queue, api, format } = useEditor();
  const router = useRouter();
  const { playlist } = state.view;
  const published = playlist.status === "published";
  const paused = playlist.status === "paused";
  const blocker = publishBlocker(state.view);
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
    queue.flush(); // o texto que a pessoa acabou de digitar entra antes da data que a confirmação mostra
    setOpen(true);
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    await queue.drain();
    if (queue.getSnapshot().pending.size > 0) {
      setError(t("editor.publishUnsaved"));
      setBusy(false);
      return;
    }
    const result = await queue.exec(() => api.publish());
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result, t));
      return;
    }
    setOpen(false);
    // O painel de compartilhar nasce com a `view` nova; leva a pessoa até ele.
    setTimeout(() => {
      const heading = document.getElementById("share-title");
      heading?.focus();
      heading?.scrollIntoView({ block: "start" });
    }, 0);
  }

  /** Pausada: volta ao ar no mesmo endereço, sem pedir confirmação. */
  async function republish() {
    if (busy) return;
    setBusy(true);
    setError(null);
    await queue.drain();
    const result = await queue.exec(() => api.publish());
    setBusy(false);
    if (!result.ok) setError(errorMessage(result, t));
  }

  /**
   * Manda o que está esperando antes de sair (a prévia lê do servidor, e o aviso de "alteração não
   * salva" não deve aparecer). O caminho sai do endereço atual, `/e/<token>`: o token não entra no HTML.
   */
  async function openPreview() {
    await queue.drain();
    router.push(`${window.location.pathname.replace(/\/$/, "")}/previa`);
  }

  const hint =
    published || paused
      ? null
      : blocker === "title"
        ? t("editor.needTitle")
        : blocker === "tracks"
          ? t("editor.needTracks")
          : null;

  return (
    <>
      <section className="action-bar" aria-label={t("editor.actions")}>
        {hint ? (
          <p
            className="text-xs subtle center"
            id="publish-hint"
            style={{ marginBottom: "var(--space-2)" }}
          >
            {hint}
          </p>
        ) : null}
        {paused && error ? (
          <p
            className="field-result center"
            data-state="error"
            role="alert"
            style={{ marginBottom: "var(--space-2)" }}
          >
            {error}
          </p>
        ) : null}
        <div className="action-bar__inner">
          <button className="btn" type="button" onClick={() => void openPreview()}>
            {t("editor.preview")}
          </button>
          {paused ? (
            <BusyButton
              className="btn btn--primary"
              type="button"
              busy={busy}
              busyLabel={t("editor.republishing")}
              onClick={() => void republish()}
            >
              {t("editor.republish")}
            </BusyButton>
          ) : published && playlist.publicUrl ? (
            <a
              className="btn btn--primary"
              href={playlist.publicUrl}
              target="_blank"
              rel="noreferrer"
            >
              {t("editor.openPublic")}
            </a>
          ) : (
            <button
              className="btn btn--primary"
              type="button"
              disabled={blocker !== null}
              aria-describedby={hint ? "publish-hint" : undefined}
              onClick={ask}
            >
              {t("editor.publish")}
            </button>
          )}
        </div>
      </section>

      {published || paused ? null : (
        <dialog
          ref={dialog}
          className="dialog"
          aria-labelledby="publish-title"
          // Esc ou o "voltar" do Android no meio do envio fecharia o diálogo e o erro iria para um
          // diálogo fechado (T103). Se o navegador fechar mesmo assim, o diálogo volta.
          onCancel={(event) => {
            if (busy) event.preventDefault();
          }}
          onClose={() => {
            if (busy) dialog.current?.showModal();
            else setOpen(false);
          }}
        >
          <div className="stack" style={stackGap(3)}>
            <h2 className="section-title" id="publish-title">
              {t("editor.publishTitle", { title: playlist.title.trim() })}
            </h2>
            <p>{firstReleaseText(state.view, format, t)}</p>
            <p className="text-s muted">{t("editor.publishBody")}</p>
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
                busyLabel={t("editor.publishing")}
              >
                {t("editor.publish")}
              </BusyButton>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
