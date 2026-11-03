"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BusyButton } from "../shared/BusyButton";

export type AdminActionName = "remove" | "restore" | "resolve-report";

export interface AdminButtonLabels {
  working: string;
  error: string;
  auth: string;
}

/**
 * Um botão da moderação: manda a ação para `POST /api/admin/playlists/:id` com o token no
 * `Authorization` e, se deu certo, pede à página que releia os dados. O token é o mesmo que a pessoa
 * já digitou na URL desta página.
 */
export function AdminButton({
  token,
  playlistId,
  action,
  reportId,
  label,
  labels,
  primary,
}: {
  token: string;
  playlistId: string;
  action: AdminActionName;
  /** Só na ação `resolve-report`. */
  reportId?: string;
  label: string;
  labels: AdminButtonLabels;
  /** Destaca a ação principal da playlist (remover). */
  primary?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // O botão só volta quando a lista já foi atualizada: senão dá para remover ou restaurar duas vezes.
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/playlists/${encodeURIComponent(playlistId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(reportId ? { action, reportId } : { action }),
      });
      if (response.ok) {
        startRefresh(() => router.refresh());
        return;
      }
      setError(response.status === 401 ? labels.auth : labels.error);
    } catch {
      setError(labels.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="stack" style={{ ["--stack-gap" as string]: "var(--space-1)" }}>
      <BusyButton
        className={`btn btn--sm${primary ? " btn--primary" : ""}`}
        type="button"
        busy={busy || refreshing}
        busyLabel={labels.working}
        onClick={() => void run()}
      >
        {label}
      </BusyButton>
      {error ? (
        <span className="field-result" data-state="error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
