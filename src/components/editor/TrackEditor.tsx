"use client";

import { useState } from "react";
import { revealWindowMs } from "@/core/calendar";
import { MAX_TRACK_ARTIST, MAX_TRACK_TITLE } from "@/core/limits";
import type { EditorTrack } from "@/server/views/editor";
import { Icon } from "../icons/Icon";
import { formatLead } from "../listener/format";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { canMove, noteMode, trackScope } from "./editor-state";
import { errorMessage, shouldRefresh } from "./errors";
import { TextField } from "./fields";
import { releaseLabel } from "./labels";
import { LinkSlot } from "./LinkSlot";
import { LyricsFields } from "./LyricsFields";
import { fieldKey } from "./save-queue";
import { DragHandle } from "./DragHandle";
import { useReorder } from "./useReorder";

/** A faixa aberta: links, título, artista, bilhete, letra e tradução, com as ações de mover e remover. */
export function TrackEditor({ track }: { track: EditorTrack }) {
  const { t, state, dispatch, bind, queue, api, format, readOnly } = useEditor();
  const [confirming, setConfirming] = useState(false);
  const { view } = state;
  const scope = trackScope(track.id);
  const editable = track.editable && !readOnly;
  const movable = track.movable && !readOnly;
  const linkBroken = track.linkStatus === "broken" && editable;
  const moveKey = fieldKey(scope, "move");
  const removeKey = fieldKey(scope, "remove");
  const note = bind(scope, "note");
  const actionError = state.errors[moveKey] ?? state.errors[removeKey];

  async function fail(key: string, failure: Parameters<typeof errorMessage>[0]) {
    dispatch({ type: "rejected", keys: [key], message: errorMessage(failure, t) });
    if (shouldRefresh(failure)) void queue.exec(() => api.get());
  }

  const reorder = useReorder();
  const move = (direction: -1 | 1) =>
    reorder(track.id, view.tracks.findIndex((t) => t.id === track.id) + direction);

  async function remove() {
    setConfirming(false);
    dispatch({ type: "clearError", key: removeKey });
    const result = await queue.exec(() => api.deleteTrack(track.id));
    if (!result.ok) await fail(removeKey, result);
  }

  const date = releaseLabel(track, view.playlist, format);

  return (
    <article className="card track-editor" aria-labelledby={`t-${track.id}-label`}>
      <div className="track-editor__head">
        <DragHandle track={track} />
        <button
          className="track-editor__open"
          type="button"
          aria-expanded
          onClick={() => dispatch({ type: "open", id: null })}
        >
          <span>
            <span
              className="track-editor__day"
              id={`t-${track.id}-label`}
              style={{ display: "block" }}
            >
              {t("editor.day", { n: track.position })}
            </span>
            {date ? (
              <span className="track-editor__date" style={{ display: "block" }}>
                {date}
              </span>
            ) : null}
            {linkBroken ? (
              <span className="badge badge--warn" style={{ marginTop: "var(--space-1)" }}>
                {t("editor.linkBroken")}
              </span>
            ) : null}
          </span>
          <Icon name="chevron" className="icon--flip" />
          <span className="visually-hidden">{t("editor.collapse", { n: track.position })}</span>
        </button>
        {movable ? (
          <div className="track-editor__actions">
            <button
              className="icon-btn"
              type="button"
              aria-label={t("editor.moveUp")}
              disabled={!canMove(view.tracks, track.id, -1)}
              onClick={() => void move(-1)}
            >
              <Icon name="up" />
            </button>
            <button
              className="icon-btn"
              type="button"
              aria-label={t("editor.moveDown")}
              disabled={!canMove(view.tracks, track.id, 1)}
              onClick={() => void move(1)}
            >
              <Icon name="up" className="icon--flip" />
            </button>
            <button
              className="icon-btn"
              type="button"
              aria-label={t("editor.remove")}
              aria-expanded={confirming}
              onClick={() => setConfirming((c) => !c)}
            >
              <Icon name="trash" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="track-editor__body stack" style={stackGap(4)}>
        {confirming ? (
          <div className="callout callout--warn" role="alertdialog" aria-label={t("editor.remove")}>
            <Icon name="info" />
            <span className="stack" style={stackGap(2)}>
              <span>{t("editor.removeConfirm", { n: track.position })}</span>
              <span className="cluster">
                <button className="btn btn--sm" type="button" onClick={() => setConfirming(false)}>
                  {t("editor.cancel")}
                </button>
                <button
                  className="btn btn--sm btn--primary"
                  type="button"
                  onClick={() => void remove()}
                >
                  {t("editor.removeYes")}
                </button>
              </span>
            </span>
          </div>
        ) : null}
        {actionError ? (
          <p className="field-result" data-state="error" role="alert">
            {actionError}
          </p>
        ) : null}
        {!track.editable && !readOnly ? (
          <div className="callout" role="note">
            <Icon name="lock" />
            <span>{t("editor.trackLocked")}</span>
          </div>
        ) : null}
        {editable && !movable ? (
          <div className="callout" role="note">
            <Icon name="lock" />
            <span>{t("editor.revealingLocked")}</span>
          </div>
        ) : null}

        {linkBroken ? (
          <div className="callout callout--warn" role="note">
            <Icon name="info" />
            <span>{t("editor.linkBrokenHelp")}</span>
          </div>
        ) : null}

        <LinkSlot track={track} platform="youtube" />
        <LinkSlot track={track} platform="spotify" />

        <div className="grid-2">
          <TextField
            id={`t-${track.id}-title`}
            label={t("editor.trackTitle")}
            bound={bind(scope, "title")}
            maxLength={MAX_TRACK_TITLE}
            disabled={!editable}
          />
          <TextField
            id={`t-${track.id}-artist`}
            label={t("editor.trackArtist")}
            bound={bind(scope, "artist")}
            maxLength={MAX_TRACK_ARTIST}
            disabled={!editable}
          />
        </div>

        <TextField
          id={`t-${track.id}-note`}
          label={t("editor.note")}
          bound={note}
          multiline
          className="textarea--serif"
          maxLength={view.limits.maxNote}
          disabled={!editable || !track.noteEditable}
          hint={
            editable && !track.noteEditable
              ? t("editor.noteLockedHint")
              : t("editor.noteHint", { lead: formatLead(revealWindowMs(view.playlist), t) })
          }
          counter={
            <span className="text-xs subtle">
              {t("editor.noteCount", { n: note.value.length, max: view.limits.maxNote })}
            </span>
          }
        />
        {editable && noteMode(note.value) === "none" ? (
          <div className="callout callout--warn" role="note">
            <Icon name="info" />
            <span>{t("editor.noteShort")}</span>
          </div>
        ) : null}
        {editable && noteMode(note.value) === "letters" ? (
          <div className="callout" role="note">
            <Icon name="info" />
            <span>{t("editor.noteLetters")}</span>
          </div>
        ) : null}

        <LyricsFields track={track} />
      </div>
    </article>
  );
}
