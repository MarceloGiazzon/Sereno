"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RevealPayload } from "@/core/reveal";
import { cssVars } from "../shared/css";
import { chunkTokens, groupsFit } from "./scramble-layout";
import { retryWait, unitRandom, waitUntil } from "./scramble-timing";

/** O que `GET /api/p/:slug/tracks/:position/note` devolve (05-api.md). */
type NoteResponse =
  | { phase: "locked"; revealStartAt: string }
  | { phase: "revealing"; reveal: RevealPayload | null }
  | { phase: "released" };

const WORD_TRANSITION =
  "transform var(--reveal-duration) var(--ease-reveal), color var(--dur) var(--ease)";

/**
 * O bilhete em revelação: as palavras se arrumam sozinhas até a hora de a música chegar.
 *
 * Quem calcula o estado é o servidor. Aqui só se busca o próximo estado quando ele muda
 * (`nextChangeAt`), se anima a troca de lugar (FLIP) e, na liberação, se pede à página que
 * se recarregue com a faixa inteira. `srTemplate` é o texto para leitores de tela com `{pct}`
 * (uma função não atravessa de servidor para cliente).
 */
export function ScrambleNote({
  slug,
  position,
  initial,
  serverNow,
  srTemplate,
}: {
  slug: string;
  position: number;
  initial: RevealPayload;
  /** A hora do servidor quando a página foi montada: o relógio do aparelho pode estar errado. */
  serverNow: string;
  srTemplate: string;
}) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const container = useRef<HTMLParagraphElement>(null);
  const rects = useRef(new Map<string, DOMRect>());

  // Depois de `router.refresh()` a página manda um estado novo: ele vale mais que o guardado.
  if (initial !== seen) {
    setSeen(initial);
    setState(initial);
  }

  // FLIP: `fetchNext` guardou onde cada palavra estava; agora que o React reordenou, cada uma
  // parte da posição antiga e desliza até a nova.
  useLayoutEffect(() => {
    const el = container.current;
    const before = rects.current;
    if (!el || before.size === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      before.clear();
      return;
    }

    const words = Array.from(el.querySelectorAll<HTMLElement>("[data-id]"));
    // Um deslize ainda em curso falsearia a medida: mede-se a posição de layout, sem transform.
    for (const node of words) {
      node.style.transition = "none";
      node.style.transform = "";
    }
    const moves: { node: HTMLElement; dx: number; dy: number }[] = [];
    for (const node of words) {
      const old = before.get(node.dataset.id ?? "");
      if (!old) continue;
      const now = node.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (dx || dy) moves.push({ node, dx, dy });
    }
    before.clear();

    const moved = new Set(moves.map((move) => move.node));
    for (const node of words) if (!moved.has(node)) node.style.transition = "";
    for (const { node, dx, dy } of moves) node.style.transform = `translate(${dx}px, ${dy}px)`;
    if (moves.length === 0) return;

    void el.offsetWidth; // fixa a posição de partida antes de ligar a transição
    for (const { node } of moves) {
      node.style.transition = WORD_TRANSITION;
      node.style.transform = "";
    }
  }, [state]);

  useEffect(() => {
    let timer: number | undefined;
    let stopped = false;
    let inFlight = false;
    let failures = 0;
    // Diferença entre o relógio do servidor e o do aparelho, medida uma vez.
    const offset = Date.parse(serverNow) - Date.now();

    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(() => void fetchNext(), ms);
    };

    async function fetchNext() {
      if (stopped || inFlight) return;
      inFlight = true;
      window.clearTimeout(timer);
      try {
        const response = await fetch(`/api/p/${encodeURIComponent(slug)}/tracks/${position}/note`, {
          cache: "no-store",
        });
        if (stopped) return;
        // A playlist sumiu ou foi removida: não há mais o que buscar.
        if (response.status === 404 || response.status === 410) return;
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as NoteResponse;
        if (stopped) return;
        failures = 0;

        if (data.phase !== "revealing" || !data.reveal) {
          // Liberada, ou o criador mudou o calendário ou o bilhete: a página sabe o que mostrar.
          router.refresh();
          return;
        }

        rects.current.clear();
        container.current?.querySelectorAll<HTMLElement>("[data-id]").forEach((node) => {
          rects.current.set(node.dataset.id ?? "", node.getBoundingClientRect());
        });
        setState(data.reveal);
        if (data.reveal.nextChangeAt) {
          schedule(waitUntil(data.reveal.nextChangeAt, Date.now() + offset, unitRandom()));
        }
      } catch {
        failures += 1;
        schedule(retryWait(failures, unitRandom()));
      } finally {
        inFlight = false;
      }
    }

    if (initial.nextChangeAt) {
      schedule(waitUntil(initial.nextChangeAt, Date.now() + offset, unitRandom()));
    }
    // Abas em segundo plano seguram os temporizadores: ao voltar, busca na hora.
    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchNext();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [slug, position, serverNow, initial, router]);

  const percent = Math.round(state.progress * 100);
  const chunks = chunkTokens(state.tokens, state.groups);
  const grouped = groupsFit(state.tokens.length, state.groups);
  // O atraso do desvio anda de ficha em ficha, na ordem em que aparecem.
  const place = new Map(state.tokens.map((token, i) => [token.id, i]));
  const piece = (token: RevealPayload["tokens"][number]) => (
    <span
      key={token.id}
      data-id={token.id}
      className={`scramble__word${token.settled ? " is-settled" : ""}`}
      style={cssVars({ "--drift-delay": `${-(((place.get(token.id) ?? 0) * 7) % 60) / 10}s` })}
    >
      <span>{token.t}</span>
    </span>
  );
  return (
    <>
      <p
        ref={container}
        className={`scramble${state.settled === state.total ? " is-complete" : ""}`}
        aria-hidden="true"
      >
        {chunks.map((chunk, c) =>
          grouped ? (
            <span key={c} className="scramble__letters">
              {chunk.map(piece)}
            </span>
          ) : (
            chunk.map(piece)
          ),
        )}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {srTemplate.replace("{pct}", String(percent))}
      </p>
      <div className="meter" style={cssVars({ "--value": `${percent}%` })}>
        <div className="meter__bar"></div>
      </div>
    </>
  );
}
