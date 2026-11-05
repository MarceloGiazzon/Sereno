"use client";

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import type { EditorView } from "@/server/views/editor";
import { AppHeader, type HeaderAccount } from "../layout/AppHeader";
import { Audience } from "./Audience";
import { AttachToAccount } from "./AttachToAccount";
import { createListenerFormat } from "../listener/format";
import { subscribeNever } from "../shared/browser";
import { stackGap } from "../shared/css";
import { Icon } from "../icons/Icon";
import { ActionBar } from "./ActionBar";
import { AddTrack } from "./AddTrack";
import { DeletePlaylist } from "./DeletePlaylist";
import { UnpublishPlaylist } from "./UnpublishPlaylist";
import { EditorSection } from "./EditorSection";
import { EpilogueField } from "./EpilogueField";
import { EditorContext, type Bound, type EditorContextValue } from "./EditorContext";
import {
  initialState,
  isNewDraft,
  isSendable,
  PLAYLIST,
  mineEntryOf,
  reducer,
  serverValue,
  valueOf,
} from "./editor-state";
import { editorStatusLine, tracksSummary } from "./labels";
import { makeT, type Messages } from "./messages";
import { PlaylistForm } from "./PlaylistForm";
import { rememberPlaylist } from "./myPlaylistsStore";
import { fieldKey } from "./save-queue";
import { PlaylistFile } from "./PlaylistFile";
import { Replies } from "./Replies";
import { SharePanel } from "./SharePanel";
import { ThemePicker } from "./ThemePicker";
import { TrackList } from "./TrackList";
import { useSaveQueue } from "./useSaveQueue";

// Só `isSendable`/`serverValue`/`valueOf` decidem o que a tela mostra e manda; o componente só liga as peças.
const EPOCH = "1970-01-01T00:00:00.000Z"; // `createListenerFormat` pede um "agora" que o editor não usa

/**
 * A tela do criador (06, "Tela do criador"). Recebe a `EditorView` do servidor e a mantém: o que a pessoa
 * digita aparece na hora, a fila de salvamento manda um pedido por vez, e a resposta do servidor volta a
 * ser a fonte da verdade quando a fila esvazia.
 */
export function Editor({
  initial,
  token,
  editUrl,
  messages,
  locale,
  account,
  authEnabled,
}: HeaderAccount & {
  initial: EditorView;
  token: string;
  editUrl: string;
  messages: Messages;
  locale: string;
}) {
  const t = useMemo(() => makeT(messages), [messages]);
  const [state, dispatch] = useReducer(reducer, initial, initialState);
  const { queue, snapshot, api } = useSaveQueue(token, dispatch, t);

  const mounted = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const { timezone } = state.view.playlist;
  const format = useMemo(
    () => (mounted ? createListenerFormat(locale, timezone, EPOCH) : null),
    [mounted, locale, timezone],
  );

  // "Minhas playlists neste aparelho": título, slug e se já foi publicada, só quando algum deles muda.
  const lastMine = useRef("");
  useEffect(() => {
    const entry = mineEntryOf(state.view, token, new Date());
    if (!entry) return;
    const signature = `${entry.title}|${entry.slug}|${entry.published}`;
    if (signature === lastMine.current) return;
    lastMine.current = signature;
    rememberPlaylist(entry);
  }, [state.view, token]);

  const bind = (scope: string, field: string, encode?: (value: string) => unknown): Bound => {
    const key = fieldKey(scope, field);
    return {
      value: valueOf(state, key),
      error: state.errors[key],
      onChange: (value, immediate = false) => {
        dispatch({ type: "edit", key, value });
        // O cliente manda o que mudou: um campo travado dá 409 até com o valor igual ao atual.
        const unchanged =
          value === serverValue(state.view, key) && !queue.getSnapshot().pending.has(key);
        if (unchanged || !isSendable(key, value)) return;
        queue.set(scope, field, encode ? encode(value) : value, { immediate });
      },
      onFocus: () => dispatch({ type: "focus", key }),
      onBlur: () => {
        dispatch({ type: "blur", key });
        queue.flush();
      },
    };
  };

  const { playlist, tracks } = state.view;
  const readOnly = playlist.status === "removed";
  const paused = playlist.status === "paused";
  // No ar ou pausada: já tem endereço, o cabeçalho diz o que ela é e o painel de compartilhar existe.
  const published = playlist.status === "published" || paused;
  const context: EditorContextValue = {
    t,
    token,
    editUrl,
    state,
    dispatch,
    snapshot,
    queue,
    api,
    format,
    readOnly,
    locale,
    bind,
  };

  // O cabeçalho convida a criar só se a página abriu com um rascunho novo: ele não pula enquanto a
  // pessoa digita o primeiro título. Ao publicar, passa a dizer o que a playlist é.
  const [openedNew] = useState(() => isNewDraft(initial));
  const createMode = openedNew && !published;
  // Com o foco no campo Título, o `h1` mantém o último valor: se o título quebrasse em duas linhas, o
  // campo desceria debaixo do dedo.
  const titleFocused = state.focused === fieldKey(PLAYLIST, "title");
  const [shownTitle, setShownTitle] = useState(playlist.title);
  if (!titleFocused && shownTitle !== playlist.title) setShownTitle(playlist.title);

  const saveText =
    snapshot.status === "saving"
      ? t("editor.saving")
      : snapshot.status === "error"
        ? t("editor.error")
        : published
          ? t("editor.savedPublished")
          : t("editor.saved");

  return (
    <EditorContext.Provider value={context}>
      <AppHeader t={t} account={account} authEnabled={authEnabled}>
        <span className="save-state" role="status" data-state={snapshot.status}>
          <span className="save-state__dot" aria-hidden="true"></span>
          {saveText}
        </span>
      </AppHeader>

      <main className="page stack" style={stackGap(6)}>
        <header className="stack" style={stackGap(2)}>
          {createMode ? (
            <>
              <p className="eyebrow">{t("editor.create")}</p>
              <h1 className="display">{t("editor.heading")}</h1>
              <p className="muted">{t("editor.lead")}</p>
            </>
          ) : (
            <>
              <p className="eyebrow">{t("editor.edit")}</p>
              <h1 className="display">{shownTitle.trim() || t("editor.untitledPlaylist")}</h1>
              <p className="muted">{editorStatusLine(state.view, t)}</p>
            </>
          )}
        </header>

        {readOnly ? (
          <div className="callout callout--warn" role="note">
            <Icon name="info" />
            <span>{t("editor.removedNotice")}</span>
          </div>
        ) : null}

        {paused ? (
          <div className="callout callout--warn" role="note">
            <Icon name="info" />
            <span>{t("editor.pausedNotice")}</span>
          </div>
        ) : null}

        {readOnly ? null : <AttachToAccount />}

        <PlaylistForm autoFocusTitle={isNewDraft(initial)} />

        <section aria-labelledby="tracks-title">
          <div className="stack" style={stackGap(3)}>
            <div className="section-head">
              <h2 className="section-title" id="tracks-title">
                {t("editor.tracks")}
              </h2>
              <span className="text-s subtle">{tracksSummary(state.view, format, t)}</span>
            </div>
            {tracks.length === 0 ? <p className="muted text-s">{t("editor.noTracks")}</p> : null}
            <TrackList />
            {/* Depois que o epílogo chegou, uma faixa nova o empurraria para o dia seguinte (R-21). */}
            {readOnly || (playlist.epilogue && !playlist.epilogueEditable) ? null : <AddTrack />}
            {tracks.length > 0 ? <EpilogueField /> : null}
          </div>
        </section>

        {published ? <SharePanel /> : null}

        {readOnly ? null : <Audience />}

        <ThemePicker />

        <Replies />

        <EditorSection id="more" title={t("editor.more")}>
          <PlaylistFile />
          {playlist.status === "published" ? <UnpublishPlaylist /> : null}
          {readOnly ? null : <DeletePlaylist />}
        </EditorSection>
      </main>

      {readOnly ? null : <ActionBar />}
    </EditorContext.Provider>
  );
}
