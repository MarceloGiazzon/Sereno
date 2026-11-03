import type { ClientOS } from "@/core/links";

/** Onde fica guardado, neste aparelho, o endereço da assinatura que esta playlist usa. */
const PUSH_KEY_PREFIX = "sereno-push-";
export const pushKey = (slug: string): string => `${PUSH_KEY_PREFIX}${slug}`;

/** O que o `localStorage` oferece para percorrer as chaves (um objeto igual serve nos testes). */
export interface KeyValueStore {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
}

/**
 * Alguma OUTRA playlist usa este endereço de assinatura neste aparelho? O navegador dá um só
 * endereço por aparelho, e várias playlists podem assiná-lo (D-008): quem desativa uma só pode
 * cancelar a assinatura do navegador se nenhuma outra a usa; senão, derrubaria o aviso das demais.
 */
export function usedByOtherPlaylist(store: KeyValueStore, endpoint: string, slug: string): boolean {
  const own = pushKey(slug);
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key === null || key === own || !key.startsWith(PUSH_KEY_PREFIX)) continue;
    if (store.getItem(key) === endpoint) return true;
  }
  return false;
}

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

/** Onde fica guardado, neste aparelho, que a pessoa dispensou o cartão do iPhone. */
export const INSTALL_HINT_KEY = "sereno-install-hint-dismissed";

/**
 * O que mostrar a quem precisa instalar para receber avisos: o cartão com o passo a passo, só a
 * linha curta (depois de dispensar) ou nada (no navegador de outro app o `InAppNotice` já orienta, e
 * nos outros aparelhos não há o que instalar).
 */
export function installHint(env: {
  support: NotifySupport;
  inApp: boolean;
  dismissed: boolean;
}): "card" | "line" | "none" {
  if (env.support !== "needs-install" || env.inApp) return "none";
  return env.dismissed ? "line" : "card";
}

export interface InstallLabels {
  title: string;
  lead: string;
  /** O mesmo cartão para quem está num iPad (T104). */
  titleIpad: string;
  leadIpad: string;
  steps: [string, string, string];
  dismiss: string;
}

export interface NotifyLabels {
  notify: string;
  on: string;
  off: string;
  turningOn: string;
  turningOff: string;
  denied: string;
  error: string;
  ios: string;
  install: InstallLabels;
}
