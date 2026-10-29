import type { ClientOS } from "@/core/links";

/** Onde fica guardado, neste aparelho, o endereço da assinatura que esta playlist usa. */
export const pushKey = (slug: string): string => `sereno-push-${slug}`;

/**
 * `supported`: dá para pedir a permissão e assinar. `needs-install`: iPhone e iPad só têm push na
 * página adicionada à tela de início. `unsupported`: o botão nem aparece.
 */
export type NotifySupport = "supported" | "needs-install" | "unsupported";

export interface NotifyEnvironment {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  os: ClientOS;
  /** A página roda como app instalado (`display-mode: standalone` ou `navigator.standalone`). */
  standalone: boolean;
}

export function notifySupport(env: NotifyEnvironment): NotifySupport {
  // No Safari do iPhone, fora do app instalado, não há `PushManager`: o que ajuda é a dica.
  if (env.os === "ios" && !env.standalone) return "needs-install";
  return env.hasServiceWorker && env.hasPushManager && env.hasNotification
    ? "supported"
    : "unsupported";
}

/**
 * A chave pública do VAPID (base64url) como o `pushManager.subscribe` a quer. O buffer é criado à
 * parte para o tipo ser `ArrayBuffer`, que é o que o TypeScript exige de um `BufferSource`.
 */
export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export interface NotifyLabels {
  notify: string;
  on: string;
  off: string;
  denied: string;
  error: string;
  ios: string;
}
