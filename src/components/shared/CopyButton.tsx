"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons/Icon";
import { copyText } from "./browser";

const FLASH_MS = 1600;

/** Copia `text` e confirma no próprio botão por um instante. Recebe os rótulos já traduzidos. */
export function CopyButton({
  text,
  labels,
  className = "btn btn--block",
}: {
  text: string;
  labels: { copy: string; copied: string; failed: string };
  className?: string;
}) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(text);
    setResult(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResult(null), FLASH_MS);
  }

  const label =
    result === "copied" ? labels.copied : result === "failed" ? labels.failed : labels.copy;
  // A região de status fica fora do botão: o que está dentro dele faz parte do nome do botão
  // (seria lido duas vezes) e leitores de tela não anunciam mudanças ali.
  return (
    <>
      <button className={className} type="button" onClick={() => void copy()}>
        <Icon name={result === "copied" ? "check" : "copy"} />
        <span>{label}</span>
      </button>
      <span className="visually-hidden" role="status">
        {result === null ? "" : label}
      </span>
    </>
  );
}
