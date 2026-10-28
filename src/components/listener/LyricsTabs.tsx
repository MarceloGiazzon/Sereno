"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { stackGap } from "../shared/css";
import { nextTabIndex } from "./tabs-nav";

interface LyricsText {
  lang: string;
  body: string;
}

/**
 * A letra, com a tradução em outra aba. Com um só texto não há o que alternar: mostra o texto
 * com o título. As abas seguem o padrão WAI-ARIA (setas, Home e End).
 */
export function LyricsTabs({
  lyrics,
  translation,
  labels,
}: {
  lyrics: LyricsText | null;
  translation: LyricsText | null;
  /** Já com a língua: "Original · ES", "Tradução · PT". */
  labels: { list: string; original: string; translation: string };
}) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const texts: { label: string; text: LyricsText }[] = [];
  if (lyrics) texts.push({ label: labels.original, text: lyrics });
  if (translation) texts.push({ label: labels.translation, text: translation });
  const only = texts.length === 1 ? texts[0] : undefined;

  if (texts.length === 0) return null;

  if (only) {
    return (
      <div className="stack" style={stackGap(2)}>
        <p className="eyebrow">{only.label}</p>
        <p className="lyrics" lang={only.text.lang}>
          {only.text.body}
        </p>
      </div>
    );
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    const to = nextTabIndex(event.key, index, texts.length, event);
    if (to === null) return;
    event.preventDefault();
    setSelected(to);
    tabRefs.current[to]?.focus();
  }

  return (
    <div className="tabs">
      <div className="tabs__list" role="tablist" aria-label={labels.list}>
        {texts.map(({ label }, i) => (
          <button
            key={i}
            ref={(node) => {
              tabRefs.current[i] = node;
            }}
            className="tabs__tab"
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-controls={`${id}-panel-${i}`}
            aria-selected={selected === i}
            tabIndex={selected === i ? 0 : -1}
            onClick={() => setSelected(i)}
            onKeyDown={(event) => onKeyDown(event, i)}
          >
            {label}
          </button>
        ))}
      </div>
      {texts.map(({ text }, i) => (
        <div
          key={i}
          className="tabs__panel stack"
          style={stackGap(3)}
          id={`${id}-panel-${i}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${i}`}
          hidden={selected !== i}
        >
          <p className="lyrics" lang={text.lang}>
            {text.body}
          </p>
        </div>
      ))}
    </div>
  );
}
