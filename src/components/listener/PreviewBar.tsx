"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons/Icon";

export interface PreviewLabels {
  title: string;
  hint: string;
  slider: string;
  /** Tem `{n}` e `{total}`. */
  day: string;
  prev: string;
  next: string;
  back: string;
}

/** Espera depois do último movimento do controle antes de pedir a página nova ao servidor. */
const SETTLE_MS = 250;

/**
 * A barra da prévia do criador: o controle deslizante de "dia 1 … dia N", os botões de dia anterior e
 * seguinte e a volta ao editor. Mudar o dia só troca o `?dia=` da mesma página (o servidor monta a
 * página daquele dia); nada aqui conhece faixa, título ou bilhete.
 */
export function PreviewBar({
  token,
  day,
  days,
  labels,
}: {
  token: string;
  day: number;
  days: number;
  labels: PreviewLabels;
}) {
  const router = useRouter();
  const [value, setValue] = useState(day);
  const timer = useRef<number | undefined>(undefined);
  const base = `/e/${encodeURIComponent(token)}/previa`;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function go(next: number, immediately = false) {
    const clamped = Math.min(Math.max(next, 1), days);
    setValue(clamped);
    window.clearTimeout(timer.current);
    const navigate = () => router.replace(`${base}?dia=${clamped}`, { scroll: false });
    if (immediately) navigate();
    else timer.current = window.setTimeout(navigate, SETTLE_MS);
  }

  const text = labels.day.replace("{n}", String(value)).replace("{total}", String(days));
  return (
    <div className="action-bar" role="region" aria-label={labels.title}>
      <div className="stack" style={{ ["--stack-gap" as string]: "var(--space-2)" }}>
        <p className="text-xs subtle center">{labels.hint.replace("{n}", String(value))}</p>
        <div className="cluster" style={{ maxWidth: "var(--content-max)", marginInline: "auto" }}>
          <button
            className="icon-btn"
            type="button"
            aria-label={labels.prev}
            disabled={value <= 1}
            onClick={() => go(value - 1, true)}
          >
            <span style={{ display: "inline-flex", transform: "rotate(90deg)" }}>
              <Icon name="chevron" />
            </span>
          </button>
          <label className="visually-hidden" htmlFor="preview-day">
            {labels.slider}
          </label>
          <input
            id="preview-day"
            type="range"
            min={1}
            max={days}
            step={1}
            value={value}
            aria-valuetext={text}
            style={{ flex: 1, minWidth: 0, accentColor: "var(--c-accent)" }}
            onChange={(event) => go(Number(event.target.value))}
          />
          <button
            className="icon-btn"
            type="button"
            aria-label={labels.next}
            disabled={value >= days}
            onClick={() => go(value + 1, true)}
          >
            <span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}>
              <Icon name="chevron" />
            </span>
          </button>
        </div>
        <div className="cluster" style={{ justifyContent: "space-between" }}>
          <strong aria-live="polite">{text}</strong>
          <a className="btn btn--sm" href={`/e/${encodeURIComponent(token)}`}>
            {labels.back}
          </a>
        </div>
      </div>
    </div>
  );
}
