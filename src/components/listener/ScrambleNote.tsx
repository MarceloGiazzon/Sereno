"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RevealPayload } from "@/core/reveal";
import { cssVars } from "../shared/css";
import { chunkTokens, groupsFit } from "./scramble-layout";
import {
  meterTick,
  meterValue,
  RELEASE_HOLD_MS,
  retryWait,
  slideDuration,
  unitRandom,
  waitUntil,
} from "./scramble-timing";

/** O que `GET /api/p/:slug/tracks/:position/note` devolve (05-api.md). */
type NoteResponse =
  | { phase: "locked"; revealStartAt: string }
  | { phase: "revealing"; reveal: RevealPayload | null }
  | { phase: "released"; reveal?: RevealPayload };

const wordTransition = (ms: number) =>
  `transform ${Math.round(ms)}ms var(--ease-reveal), color var(--dur) var(--ease)`;

/**
 * O bilhete em revelação: as palavras se arrumam sozinhas até a hora de a música chegar.
 *
 * Quem calcula o estado é o servidor. Aqui só se busca o próximo estado quando ele muda
 * (`nextChangeAt`), se anima a troca de lugar (FLIP) no ritmo dos passos e, na liberação, se
 * assentam as últimas peças com o bilhete inteiro que o servidor mandou, se segura um instante e
 * se pede à página que se recarregue com a faixa. `srTemplate` é o texto para leitores de tela
 * com `{pct}` (uma função não atravessa de servidor para cliente).
 */
export function ScrambleNote({
  slug,
  position,
  initial,
  serverNow,
  releaseAt,
  srTemplate,
  srComplete,
}: {
  slug: string;
  position: number;
  initial: RevealPayload;
  /** A hora do servidor quando a página foi montada: o relógio do aparelho pode estar errado. */
  serverNow: string;
  /** A hora da liberação desta faixa (pública: a contagem já a mostra). Só move a barra. */
  releaseAt: string;
  srTemplate: string;
  /** O que o leitor de tela anuncia quando o bilhete fica inteiro. */
  srComplete: string;
}) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const container = useRef<HTMLParagraphElement>(null);
  const rects = useRef(new Map<string, DOMRect>());
  const slideMs = useRef(0);

  // Depois de `router.refresh()` a página manda um estado novo: ele vale mais que o guardado.
  if (initial !== seen) {
    setSeen(initial);
    setState(initial);
  }

  // FLIP: `fetchNext` guardou onde cada palavra estava; agora que o React reordenou, cada uma
  // parte da posição antiga e desliza até a nova, em `slideMs` (metade do tempo até o próximo passo).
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
      node.classList.remove("is-moving");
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
    const transition = wordTransition(slideMs.current);
    for (const { node } of moves) {
      // A peça em voo passa por cima das paradas, em vez de se misturar com elas.
      node.classList.add("is-moving");
      node.style.transition = transition;
      node.style.transform = "";
    }
    const landed = window.setTimeout(() => {
      for (const { node } of moves) node.classList.remove("is-moving");
    }, slideMs.current);
    return () => window.clearTimeout(landed);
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

    /** Guarda onde cada palavra está e aplica o estado novo, que desliza em `ms`. */
    const apply = (reveal: RevealPayload, ms: number) => {
      rects.current.clear();
      container.current?.querySelectorAll<HTMLElement>("[data-id]").forEach((node) => {
        rects.current.set(node.dataset.id ?? "", node.getBoundingClientRect());
      });
      slideMs.current = ms;
      setState(reveal);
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
        // A playlist sumiu, foi removida, pausada ou o convite foi revogado (403): não há mais o que buscar.
        if ([403, 404, 410].includes(response.status)) return;
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as NoteResponse;
        if (stopped) return;
        failures = 0;

        if (data.phase === "released" && data.reveal) {
          // A hora chegou (o servidor disse): as últimas peças assentam aqui mesmo, o bilhete
          // inteiro fica à vista um instante e só então a página passa à faixa liberada.
          const ms = slideDuration(null, Date.now() + offset);
          apply(data.reveal, ms);
          timer = window.setTimeout(() => router.refresh(), ms + RELEASE_HOLD_MS);
          return;
        }
        if (data.phase !== "revealing" || !data.reveal) {
          // Liberada sem bilhete a assentar, ou o criador mudou o calendário ou o bilhete: a página sabe o que mostrar.
          router.refresh();
          return;
        }

        const serverNowMs = Date.now() + offset;
        apply(data.reveal, slideDuration(data.reveal.nextChangeAt, serverNowMs));
        if (data.reveal.nextChangeAt) {
          schedule(waitUntil(data.reveal.nextChangeAt, serverNowMs, unitRandom()));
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

  const complete = state.settled === state.total;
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
        className={`scramble${grouped ? " scramble--letters" : ""}${complete ? " is-complete" : ""}`}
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
        {complete ? srComplete : srTemplate.replace("{pct}", String(percent))}
      </p>
      <LiveMeter
        key={serverNow}
        progress={state.progress}
        complete={complete}
        releaseAt={releaseAt}
        serverNow={serverNow}
      />
    </>
  );
}

/**
 * A barra de progresso, que anda com o tempo entre um passo e outro (sem transição longa, que a
 * deixava para trás). O servidor manda o progresso a cada passo; daqui até a liberação a conta é
 * uma reta (`meterValue`). 100% só quando o servidor manda o bilhete completo.
 */
function LiveMeter({
  progress,
  complete,
  releaseAt,
  serverNow,
}: {
  progress: number;
  complete: boolean;
  releaseAt: string;
  serverNow: string;
}) {
  const [value, setValue] = useState(progress);
  const offset = useRef<number | null>(null);

  useEffect(() => {
    if (complete) return;
    offset.current ??= Date.parse(serverNow) - Date.now();
    const skew = offset.current;
    const anchor = Date.now() + skew;
    const release = Date.parse(releaseAt);
    const timer = window.setInterval(
      () => setValue(meterValue(progress, anchor, release, Date.now() + skew)),
      meterTick(anchor, release),
    );
    return () => window.clearInterval(timer);
  }, [progress, complete, releaseAt, serverNow]);

  const shown = complete ? 1 : Math.max(progress, value);
  return (
    <div
      className="meter meter--live"
      style={cssVars({ "--value": `${(shown * 100).toFixed(1)}%` })}
    >
      <div className="meter__bar"></div>
    </div>
  );
}
