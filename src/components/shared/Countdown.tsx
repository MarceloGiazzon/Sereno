"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatCountdown, nextTickDelay, refreshRetryDelay } from "./countdown-format";

const daysLabeler = (template: string) => (days: number) => template.replace("{n}", String(days));

/**
 * A contagem até a próxima faixa. O servidor imprime o valor calculado com a hora dele; no
 * aparelho o relógio de lá só serve para medir o tempo que passa, e a diferença para a hora do
 * servidor é medida uma vez. Ao zerar, pede à página que se recarregue.
 *
 * A diferença é medida quando o componente hidrata, não quando o servidor imprimiu a hora: o
 * número mostrado fica alguns segundos acima do real (o tempo de carregar a página), nunca
 * abaixo. É o preço de não haver salto entre o HTML do servidor e o primeiro número do cliente,
 * e a liberação nunca é antecipada.
 */
export function Countdown({
  targetIso,
  serverNowIso,
  daysTemplate,
  className = "countdown",
  refreshGraceMs = 0,
}: {
  targetIso: string;
  /** A hora do servidor quando a página foi montada. */
  serverNowIso: string;
  /** "{n} dias": a função `t` não atravessa de servidor para cliente. */
  daysTemplate: string;
  className?: string;
  /** Espera depois de zerar antes de pedir a página (o bilhete do cartão pode estar assentando). */
  refreshGraceMs?: number;
}) {
  // Uma página nova (outra faixa, outra hora do servidor) recomeça a contagem do zero.
  return (
    <CountdownTicker
      key={`${targetIso}|${serverNowIso}`}
      targetIso={targetIso}
      serverNowIso={serverNowIso}
      daysTemplate={daysTemplate}
      className={className}
      refreshGraceMs={refreshGraceMs}
    />
  );
}

function CountdownTicker({
  targetIso,
  serverNowIso,
  daysTemplate,
  className,
  refreshGraceMs,
}: {
  targetIso: string;
  serverNowIso: string;
  daysTemplate: string;
  className: string;
  refreshGraceMs: number;
}) {
  const router = useRouter();
  const target = Date.parse(targetIso);
  const [text, setText] = useState(() =>
    formatCountdown(target - Date.parse(serverNowIso), daysLabeler(daysTemplate)),
  );

  useEffect(() => {
    const offset = Date.parse(serverNowIso) - Date.now();
    let timer: number | undefined;
    let retry: number | undefined;
    let atZero = false;
    let attempts = 0;

    // Ao zerar pede a página nova e, se ela não chegar (sem rede, servidor fora), este componente
    // continua aqui e pede de novo, com espera crescente. Quando a página chega, o `key` o desmonta.
    const requestPage = () => {
      window.clearTimeout(retry);
      attempts += 1;
      if (navigator.onLine !== false) router.refresh();
      retry = window.setTimeout(requestPage, refreshRetryDelay(attempts));
    };

    const tick = () => {
      window.clearTimeout(timer);
      const left = target - (Date.now() + offset);
      setText(formatCountdown(left, daysLabeler(daysTemplate)));
      if (!(left > 0)) {
        if (!atZero) {
          atZero = true;
          retry = window.setTimeout(requestPage, refreshGraceMs);
        }
        return;
      }
      timer = window.setTimeout(tick, nextTickDelay(left));
    };

    timer = window.setTimeout(tick, nextTickDelay(target - Date.parse(serverNowIso)));
    // Abas em segundo plano seguram os temporizadores: ao voltar, acerta na hora.
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    // A página restaurada do cache de ida e volta (Safari) não passa por `visibilitychange`.
    const onOnline = () => {
      if (atZero) requestPage();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", tick);
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(retry);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", tick);
      window.removeEventListener("online", onOnline);
    };
  }, [target, serverNowIso, daysTemplate, refreshGraceMs, router]);

  return <p className={className}>{text}</p>;
}
