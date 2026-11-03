"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { dropIndex, moveTrackTo, trackErrors, trackScope } from "./editor-state";
import { TrackEditor } from "./TrackEditor";
import { TrackRow } from "./TrackRow";
import { useReorder } from "./useReorder";
import { fieldKey } from "./save-queue";

/** Perto da borda da tela (px) a página rola sozinha, e a velocidade máxima (px por quadro). */
const EDGE = 72;
const SCROLL_MAX = 16;

type Drag = {
  id: string;
  pointerId: number;
  /** Onde o ponteiro estava, e quanto a página já tinha rolado, quando o arrasto começou. */
  startY: number;
  startScroll: number;
  /** Onde o ponteiro está agora (na tela). */
  y: number;
  /** Para onde a faixa vai se soltar agora. */
  to: number;
};

/**
 * As faixas, com reordenar arrastando a alça. Usa pointer events (o drag and drop do HTML não funciona
 * no toque), então vale para o mouse e para o dedo. A faixa acompanha o ponteiro, uma linha mostra onde
 * ela cai, e só ao soltar a ordem é mandada. Os botões ↑ e ↓ da faixa aberta continuam.
 */
export function TrackList() {
  const { t, state } = useEditor();
  const reorder = useReorder();
  const [drag, setDrag] = useState<Drag | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { tracks } = state.view;

  /** Para onde cairia a faixa `id` com o ponteiro em `y`, olhando o meio das outras. */
  const targetOf = (id: string, y: number): number => {
    const cards = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-track-id]") ?? [],
    );
    const middles = cards
      .filter((card) => card.dataset.trackId !== id)
      .map((card) => {
        const box = card.getBoundingClientRect();
        return box.top + box.height / 2;
      });
    return dropIndex(middles, y);
  };

  const scrollBy = useRef(0);
  const dragging = drag !== null;
  const dragId = drag?.id;
  // Com o dedo parado perto da borda a página segue rolando, e o lugar de soltar acompanha.
  useEffect(() => {
    if (!dragging || !dragId) return;
    let frame = 0;
    const tick = () => {
      if (scrollBy.current !== 0) {
        window.scrollBy(0, scrollBy.current);
        setDrag((d) => (d ? { ...d, to: targetOf(d.id, d.y) } : d));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      scrollBy.current = 0;
    };
    // `targetOf` só lê o DOM e a ref: recriar o laço a cada render atrasaria o quadro.
  }, [dragging, dragId]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (drag || (event.pointerType === "mouse" && event.button !== 0)) return;
    const target = event.target as Element;
    const handle = target.closest<HTMLElement>("[data-drag-handle]");
    const id = handle?.closest<HTMLElement>("[data-track-id]")?.dataset.trackId;
    if (!handle || !id) return;
    handle.setPointerCapture(event.pointerId);
    setDrag({
      id,
      pointerId: event.pointerId,
      startY: event.clientY,
      startScroll: window.scrollY,
      y: event.clientY,
      to: tracks.findIndex((t) => t.id === id),
    });
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const y = event.clientY;
    const edge =
      y < EDGE
        ? (y - EDGE) / EDGE
        : y > window.innerHeight - EDGE
          ? (y - (window.innerHeight - EDGE)) / EDGE
          : 0;
    scrollBy.current = Math.round(Math.max(-1, Math.min(1, edge)) * SCROLL_MAX);
    setDrag({ ...drag, y, to: targetOf(drag.id, y) });
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>, drop: boolean) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    setDrag(null);
    if (drop) void reorder(drag.id, drag.to);
  }

  const from = drag ? tracks.findIndex((t) => t.id === drag.id) : -1;
  // Com uma travada no caminho a faixa para antes dela: a linha mostra onde ela cai de fato.
  const landed = drag ? moveTrackTo(tracks, drag.id, drag.to) : null;
  const dropAt = drag && landed ? landed.findIndex((t) => t.id === drag.id) : -1;
  // As faixas recolhidas com erro de salvar (T102) ou de mover: a aberta mostra os dela nos campos.
  const failed = tracks.flatMap((track) => {
    if (track.id === state.openTrackId) return [];
    const messages = [
      ...trackErrors(state, track.id),
      state.errors[fieldKey(trackScope(track.id), "move")],
    ].filter((message): message is string => Boolean(message));
    return messages.length ? [{ track, message: messages[0]! }] : [];
  });

  return (
    <div
      ref={listRef}
      className="stack track-list"
      style={stackGap(3)}
      data-dragging={dragging ? "" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => onPointerEnd(e, true)}
      onPointerCancel={(e) => onPointerEnd(e, false)}
      onLostPointerCapture={(e) => onPointerEnd(e, false)}
    >
      {tracks.map((track, i) => {
        const isDragged = drag?.id === track.id;
        const offset = drag ? drag.y - drag.startY + (window.scrollY - drag.startScroll) : 0;
        return (
          <div
            key={track.id}
            className="track-slot"
            data-track-id={track.id}
            data-dragged={isDragged ? "" : undefined}
            data-drop={!isDragged && i === dropAt ? (dropAt > from ? "below" : "above") : undefined}
            style={isDragged ? { transform: `translateY(${offset}px)` } : undefined}
          >
            {track.id === state.openTrackId ? (
              <TrackEditor track={track} />
            ) : (
              <TrackRow track={track} />
            )}
          </div>
        );
      })}
      {failed.map(({ track, message }) => (
        <p key={track.id} className="field-result" data-state="error" role="alert">
          {t("editor.trackError", { n: track.position, message })}
        </p>
      ))}
    </div>
  );
}
