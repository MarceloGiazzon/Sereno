"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "../icons/Icon";
import { subscribeNever } from "../shared/browser";

/**
 * "Enviar": o menu de compartilhar do aparelho, onde existe (`navigator.share`). Serve ao “Enviar para mim” do link de
 * edição e ao “Enviar” de cada convite. No servidor, e onde o aparelho não compartilha, não aparece.
 */
export function SendToMe({ url, label }: { url: string; label: string }) {
  const canShare = useSyncExternalStore(
    subscribeNever,
    () => typeof navigator.share === "function",
    () => false,
  );
  if (!canShare) return null;
  return (
    <button
      className="btn btn--sm"
      type="button"
      onClick={() => {
        // Fechar o menu sem enviar rejeita a promessa: não é erro.
        navigator.share({ url }).catch(() => {});
      }}
    >
      <Icon name="send" />
      <span>{label}</span>
    </button>
  );
}
