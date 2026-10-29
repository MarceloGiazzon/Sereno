"use client";

import { useRef, useState } from "react";
import type { EditorTrack } from "@/server/views/editor";
import { CoverImage, coverFallback } from "../listener/CoverImage";
import { useEditor } from "./EditorContext";
import { trackScope, valueOf } from "./editor-state";
import { recognizeLink, textToKeep, type Platform } from "./link-input";
import { fieldKey } from "./save-queue";

/** Quanto esperar, depois de um link válido colado ou digitado, antes de mandar. */
const SUBMIT_DELAY_MS = 600;

/**
 * Um dos links da faixa. Com link: a prévia, "Trocar" e (havendo o outro link) "Remover". Sem link (a
 * outra plataforma, opcional): o campo para colar. O reconhecimento é local, sem rede; o servidor busca o
 * título e o artista ao salvar.
 */
export function LinkSlot({ track, platform }: { track: EditorTrack; platform: Platform }) {
  const { t, state, dispatch, queue, snapshot, readOnly } = useEditor();
  const scope = trackScope(track.id);
  const field = platform === "youtube" ? "youtubeUrl" : "spotifyUrl";
  const key = fieldKey(scope, field);
  const link = platform === "youtube" ? track.youtube : track.spotify;
  const other = platform === "youtube" ? track.spotify : track.youtube;
  const editable = track.editable && !readOnly;

  const [mode, setMode] = useState({ open: false, text: "", submitted: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pending = snapshot.pending.has(key);
  const error = state.errors[key];
  // Depois de mandar, o campo fecha quando o servidor aceita; se recusar, fica aberto com o erro.
  const finished = mode.submitted && !pending && !error;
  const showInput = editable && (!link || (mode.open && !finished));
  if (!link && !editable) return null;

  const recognized = recognizeLink(mode.text, platform);
  const recognition: { text: string; state: "ok" | "error" | "" } = pending
    ? { text: t("editor.linkFetching"), state: "ok" }
    : { text: recognized.key ? t(recognized.key) : "", state: recognized.state };

  function submit(text: string) {
    const url = text.trim();
    if (recognizeLink(url, platform).state !== "ok") return;
    dispatch({ type: "clearError", key });
    // Uma faixa que já tem título e artista os mantém ao ganhar o outro link. Trocar o link, ao contrário, busca de novo.
    const keep = link
      ? null
      : textToKeep(
          valueOf(state, fieldKey(scope, "title")),
          valueOf(state, fieldKey(scope, "artist")),
        );
    if (keep) {
      queue.set(scope, "title", keep.title);
      queue.set(scope, "artist", keep.artist);
    }
    queue.set(scope, field, url, { immediate: true });
    setMode((m) => ({ ...m, submitted: true }));
  }

  function onChange(text: string) {
    if (timer.current) clearTimeout(timer.current);
    dispatch({ type: "clearError", key });
    setMode((m) => ({ ...m, text, submitted: false }));
    timer.current =
      recognizeLink(text, platform).state === "ok"
        ? setTimeout(() => submit(text), SUBMIT_DELAY_MS)
        : null;
  }

  const inputId = `t-${track.id}-${field}`;
  const label = link
    ? t("editor.linkNewLabel")
    : platform === "youtube"
      ? t("editor.linkLabel.youtube")
      : t("editor.linkLabel.spotify");

  if (showInput) {
    return (
      <div className="field">
        <label className="field__label" htmlFor={inputId}>
          {label}
          {link ? null : <small> {t("editor.optional")}</small>}
        </label>
        <div className="copy-field">
          <input
            className="input input--mono"
            id={inputId}
            type="url"
            inputMode="url"
            autoComplete="off"
            value={mode.text}
            disabled={pending}
            placeholder={
              platform === "spotify"
                ? "https://open.spotify.com/track/…"
                : "https://www.youtube.com/watch?v=…"
            }
            aria-describedby={`${inputId}-result`}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (timer.current) clearTimeout(timer.current);
              submit(mode.text);
            }}
            onBlur={() => {
              if (timer.current) clearTimeout(timer.current);
              if (recognized.state === "ok" && !mode.submitted) submit(mode.text);
            }}
          />
          {link ? (
            <button
              className="btn btn--ghost"
              type="button"
              onClick={() => setMode({ open: false, text: "", submitted: false })}
            >
              {t("editor.cancel")}
            </button>
          ) : null}
        </div>
        <p
          className="field-result"
          id={`${inputId}-result`}
          aria-live="polite"
          data-state={recognition.state}
        >
          {recognition.text}
        </p>
        {error ? (
          <p className="field-result" data-state="error" role="alert">
            {error}
          </p>
        ) : null}
        <p className="field__hint">{link ? t("editor.linkChangeHint") : t("editor.linkAltHint")}</p>
      </div>
    );
  }

  if (!link) return null;
  const { fallbackText, colors } = coverFallback(track.title, track.artist);
  const badge =
    platform === "spotify"
      ? t("editor.platform.spotify")
      : track.youtube?.music
        ? t("editor.platform.ytMusic")
        : t("editor.platform.youtube");
  return (
    <div className="stack" style={{ ["--stack-gap" as string]: "var(--space-1)" }}>
      <div className="link-preview">
        <CoverImage url={track.coverUrl} fallbackText={fallbackText} colors={colors} />
        <div style={{ minWidth: 0 }}>
          <span className="badge badge--accent">{badge}</span>
          <div className="link-preview__url" style={{ marginTop: "var(--space-1)" }}>
            {link.url.replace(/^https?:\/\//, "")}
          </div>
        </div>
        {editable ? (
          <div className="cluster">
            <button
              className="btn btn--ghost btn--sm"
              type="button"
              onClick={() => setMode({ open: true, text: "", submitted: false })}
            >
              {t("editor.linkChange")}
            </button>
            {other ? (
              <button
                className="btn btn--ghost btn--sm"
                type="button"
                disabled={pending}
                onClick={() => {
                  dispatch({ type: "clearError", key });
                  queue.set(scope, field, null, { immediate: true });
                }}
              >
                {t("editor.linkRemove")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
