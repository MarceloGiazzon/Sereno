"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isInAppBrowser } from "@/core/links";
import { Icon } from "../icons/Icon";
import { readStored, subscribeNever, subscribeStored, writeStored } from "../shared/browser";
import { INSTALL_HINT_KEY, installHint, type InstallLabels } from "./notify-state";

const readInApp = () => isInAppBrowser(navigator.userAgent);

/**
 * No iPhone os avisos só funcionam com o Sereno na tela de início (T84). Um cartão com o passo a
 * passo, que se dispensa uma vez por aparelho; depois fica só a linha curta. Dentro do navegador de
 * outro app nada aparece: o `InAppNotice` já orienta. Só monta depois da hidratação (o `NotifyButton`
 * devolve `null` no servidor). Sem `localStorage` o cartão volta a cada visita, mas dispensar vale
 * até sair da página.
 */
export function InstallHint({ labels, line }: { labels: InstallLabels; line: string }) {
  const inApp = useSyncExternalStore(subscribeNever, readInApp, () => false);
  const stored = useSyncExternalStore(
    subscribeStored,
    () => readStored(INSTALL_HINT_KEY) === "1",
    () => false,
  );
  const [dismissedNow, setDismissedNow] = useState(false);
  const lineRef = useRef<HTMLSpanElement>(null);

  const mode = installHint({ support: "needs-install", inApp, dismissed: stored || dismissedNow });

  // Quem tocou em "Agora não" perde o botão sob o dedo: o foco vai para a linha que o substitui.
  useEffect(() => {
    if (dismissedNow) lineRef.current?.focus();
  }, [dismissedNow]);

  if (mode === "none") return null;
  if (mode === "line") {
    return (
      <span className="text-xs subtle" ref={lineRef} tabIndex={-1}>
        {line}
      </span>
    );
  }
  return (
    <div className="callout" role="note" style={{ flexBasis: "100%" }}>
      <Icon name="info" />
      <div className="stack" style={{ ["--stack-gap" as string]: "var(--space-2)" }}>
        <strong>{labels.title}</strong>
        <p>{labels.lead}</p>
        <ol className="steps">
          {labels.steps.map((step, i) => (
            <li key={i}>
              {i === 0 ? <Icon name="share" /> : null}
              {step}
            </li>
          ))}
        </ol>
        <div>
          <button
            className="btn btn--ghost btn--sm"
            type="button"
            onClick={() => {
              writeStored(INSTALL_HINT_KEY, "1");
              setDismissedNow(true);
            }}
          >
            {labels.dismiss}
          </button>
        </div>
      </div>
    </div>
  );
}
