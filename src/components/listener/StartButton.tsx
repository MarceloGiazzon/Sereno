"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BusyButton } from "../shared/BusyButton";

/**
 * Modo presente: cria o ouvinte (`POST /start` grava o cookie) e recarrega a página, que passa a
 * receber o calendário a partir de agora. Recebe os textos já traduzidos.
 */
export function StartButton({
  slug,
  labels,
}: {
  slug: string;
  labels: { start: string; starting: string; error: string };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  async function start() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/p/${encodeURIComponent(slug)}/start`, { method: "POST" });
      if (!response.ok) {
        setFailed(true);
        return;
      }
      startRefresh(() => router.refresh());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <BusyButton
        className="btn btn--primary btn--block"
        type="button"
        onClick={start}
        busy={busy || refreshing}
        busyLabel={labels.starting}
      >
        {labels.start}
      </BusyButton>
      {failed ? (
        <p className="text-s muted" role="alert">
          {labels.error}
        </p>
      ) : null}
    </>
  );
}
