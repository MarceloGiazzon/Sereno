"use client";

import { useState } from "react";
import type { EditorReply, EditorView } from "@/server/views/editor";
import { BusyButton } from "../shared/BusyButton";
import { stackGap } from "../shared/css";
import { EditorSection } from "./EditorSection";
import { useEditor } from "./EditorContext";
import { errorMessage } from "./errors";

/** As respostas agrupadas por faixa, na ordem das faixas; dentro de cada uma, a mais nova primeiro. */
export function groupReplies(view: EditorView) {
  const groups = new Map<string, EditorReply[]>();
  for (const reply of view.replies.items) {
    groups.set(reply.trackId, [...(groups.get(reply.trackId) ?? []), reply]);
  }
  return view.tracks
    .filter((track) => groups.has(track.id))
    .map((track) => ({ track, replies: groups.get(track.id)! }));
}

/**
 * "Respostas ao bilhete" (T78): a chave de ligar (vem desligada) e o que quem ouve escreveu, por
 * faixa, com "Apagar" em cada uma e "Apagar todas". O texto é só texto: o React escapa o que vier.
 * Na playlist removida pela moderação a chave não muda, mas as respostas ainda se apagam.
 */
export function Replies() {
  const { t, state, queue, api, readOnly, format } = useEditor();
  const { playlist, replies } = state.view;
  // O que está indo ao servidor: o id da resposta, "all" (apagar todas) ou "toggle" (a chave).
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(id: string, action: () => ReturnType<typeof api.get>) {
    setBusy(id);
    setError(null);
    await queue.drain(); // a resposta do servidor substitui a view: o que estava indo entra antes
    const result = await queue.exec(action);
    setBusy(null);
    if (!result.ok) setError(errorMessage(result, t));
    return result.ok;
  }

  const toggle = (enabled: boolean) => {
    if (enabled === playlist.repliesEnabled) return;
    void run("toggle", () => api.patchPlaylist({ repliesEnabled: enabled }));
  };

  const when = (iso: string) => (format ? `${format.date(iso)}, ${format.time(iso)}` : "");
  const groups = groupReplies(state.view);

  return (
    <EditorSection
      id="replies"
      title={t("editor.repliesSection")}
      summary={[
        t(playlist.repliesEnabled ? "editor.repliesOn" : "editor.repliesOff"),
        ...(replies.total > 0 ? [t("editor.repliesCount", { n: replies.total })] : []),
      ].join(" · ")}
    >
      {replies.total > 0 ? (
        <p className="text-s subtle">{t("editor.repliesCount", { n: replies.total })}</p>
      ) : null}
      <p className="muted text-s">{t("editor.repliesLead")}</p>

      <div className="segmented" role="radiogroup" aria-labelledby="replies-title">
        <input
          type="radio"
          name="replies-enabled"
          id="replies-off"
          checked={!playlist.repliesEnabled}
          disabled={readOnly || busy !== null}
          onChange={() => toggle(false)}
        />
        <label htmlFor="replies-off">
          {t("editor.repliesOff")}
          <small>{t("editor.repliesOffHint")}</small>
        </label>
        <input
          type="radio"
          name="replies-enabled"
          id="replies-on"
          checked={playlist.repliesEnabled}
          disabled={readOnly || busy !== null}
          onChange={() => toggle(true)}
        />
        <label htmlFor="replies-on">
          {t("editor.repliesOn")}
          <small>{t("editor.repliesOnHint")}</small>
        </label>
      </div>
      {playlist.repliesBlocked ? (
        <p className="field__hint" role="note">
          {t("editor.repliesBlocked")}
        </p>
      ) : null}

      {replies.total === 0 ? (
        <p className="muted text-s">{t("editor.repliesNone")}</p>
      ) : (
        <>
          {replies.total > replies.items.length ? (
            <p className="text-xs subtle">
              {t("editor.repliesShown", { n: replies.items.length })}
            </p>
          ) : null}
          {groups.map(({ track, replies: items }) => (
            <div key={track.id} className="stack" style={stackGap(2)}>
              <h3 className="field__label">
                {t("editor.repliesTrack", { n: track.position, title: track.title })}
              </h3>
              <ul className="stack" style={{ ...stackGap(2), listStyle: "none", padding: 0 }}>
                {items.map((reply) => (
                  <li key={reply.id} className="stack" style={stackGap(1)}>
                    <blockquote className="note" style={{ whiteSpace: "pre-wrap" }}>
                      {reply.body}
                    </blockquote>
                    <div className="cluster">
                      <span className="text-xs subtle">{when(reply.createdAt)}</span>
                      <BusyButton
                        className="btn btn--ghost btn--sm"
                        type="button"
                        disabled={busy !== null && busy !== reply.id}
                        busy={busy === reply.id}
                        busyLabel={t("editor.deleting")}
                        aria-label={t("editor.replyDeleteLabel", { when: when(reply.createdAt) })}
                        onClick={() => void run(reply.id, () => api.deleteReply(reply.id))}
                      >
                        {t("editor.replyDelete")}
                      </BusyButton>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {confirmAll ? (
            <div className="stack" style={stackGap(2)} role="group">
              <p className="text-s">{t("editor.repliesDeleteAllConfirm", { n: replies.total })}</p>
              <div className="cluster">
                <button
                  className="btn btn--sm"
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setConfirmAll(false)}
                >
                  {t("editor.repliesCancel")}
                </button>
                <BusyButton
                  className="btn btn--danger btn--sm"
                  type="button"
                  disabled={busy !== null && busy !== "all"}
                  busy={busy === "all"}
                  busyLabel={t("editor.deleting")}
                  onClick={() =>
                    void run("all", () => api.deleteAllReplies()).then((ok) => {
                      if (ok) setConfirmAll(false);
                    })
                  }
                >
                  {t("editor.repliesConfirm")}
                </BusyButton>
              </div>
            </div>
          ) : (
            <div className="cluster">
              <button
                className="btn btn--danger btn--sm"
                type="button"
                disabled={busy !== null}
                onClick={() => setConfirmAll(true)}
              >
                {t("editor.repliesDeleteAll")}
              </button>
            </div>
          )}
        </>
      )}
      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}
    </EditorSection>
  );
}
