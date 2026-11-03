"use client";

import type { EditorTrack } from "@/server/views/editor";
import { CoverImage, coverFallback } from "../listener/CoverImage";
import { Icon } from "../icons/Icon";
import { DragHandle } from "./DragHandle";
import { useEditor } from "./EditorContext";
import { trackErrors } from "./editor-state";
import { platformLabel } from "./labels";

/** A faixa recolhida: dia, título, de onde vem e se já tem bilhete. Tocar abre o editor dela. */
export function TrackRow({ track }: { track: EditorTrack }) {
  const { t, state, dispatch, readOnly } = useEditor();
  const { fallbackText, colors } = coverFallback(track.title, track.artist);
  const noNote = track.note.trim() === "";
  // Uma gravação que falhou depois de a pessoa abrir outra faixa: sem isto a recolhida some sem aviso.
  const notSaved = trackErrors(state, track.id).length > 0;
  // Só vale para a que ainda pode mudar: depois da liberação a checagem para e o link não se troca mais.
  const linkBroken = track.linkStatus === "broken" && track.editable && !readOnly;
  const meta = [track.artist.trim(), platformLabel(track, t), noNote ? null : t("editor.noteReady")]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="card track-editor track-editor--collapsed">
      <div className="track-editor__head">
        <DragHandle track={track} />
        <button
          className="track-editor__open"
          type="button"
          aria-expanded={false}
          onClick={() => dispatch({ type: "open", id: track.id })}
        >
          <CoverImage
            className="day__thumb"
            url={track.coverUrl}
            fallbackText={fallbackText}
            colors={colors}
          />
          <span className="track-editor__summary">
            <span className="day__title">
              {t("editor.dayTitle", {
                n: track.position,
                title: track.title.trim() || t("editor.untitledTrack"),
              })}
            </span>
            <span className="day__meta">{meta}</span>
          </span>
          {notSaved ? (
            <span className="badge badge--warn">{t("editor.trackNotSaved")}</span>
          ) : !track.editable && !readOnly ? (
            <span className="badge">{t("editor.released")}</span>
          ) : linkBroken ? (
            <span className="badge badge--warn">{t("editor.linkBroken")}</span>
          ) : noNote && !readOnly ? (
            <span className="badge badge--warn">{t("editor.noNote")}</span>
          ) : null}
          <Icon name="chevron" />
          <span className="visually-hidden">
            {t(track.editable ? "editor.openTrack" : "editor.viewTrack", { n: track.position })}
            {notSaved ? `. ${t("editor.trackNotSaved")}` : ""}
          </span>
        </button>
      </div>
    </article>
  );
}
