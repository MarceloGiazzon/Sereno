import { z } from "zod";

// O que o servidor aceita de um aparelho que quer receber avisos. Fica fora de `services/push.ts`
// para poder ser testado sem banco.

/**
 * Os serviços de push dos navegadores: FCM (Chrome, Edge, Brave, Opera, Samsung), Mozilla, Apple e
 * Windows (WNS). O `endpoint` vem do navegador de quem visita a página e o servidor faz um POST
 * nele; sem esta lista, qualquer um aponta o servidor para um endereço interno (SSRF).
 */
const PUSH_HOSTS = new Set(["fcm.googleapis.com", "push.services.mozilla.com"]);
const PUSH_HOST_SUFFIXES = [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];

/**
 * Forma de tudo o que um serviço de push devolve: `https://host/caminho?consulta`, sem usuário,
 * porta, barra invertida nem `@`. O `web-push` lê o endereço com o `url.parse` antigo, que pode
 * ver outro host que o `new URL` no mesmo texto; com esta forma os dois leem igual.
 */
const ENDPOINT_SHAPE = /^https:\/\/[a-z0-9.-]+(\/[A-Za-z0-9\-._~%/:?=&+]*)?$/;
const MAX_ENDPOINT = 2048;

export function isPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > MAX_ENDPOINT || !ENDPOINT_SHAPE.test(endpoint)) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  // Só o que já vem normalizado (o navegador manda o `href`): `/../` e afins são suspeitos.
  // Usuário, senha e porta nem chegam aqui: a forma acima não aceita `@` nem `:`.
  if (url.href !== endpoint) return false;
  const host = url.hostname;
  return PUSH_HOSTS.has(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

const base64urlBytes = (bytes: number) => (value: string) =>
  /^[A-Za-z0-9_-]+$/.test(value) && Buffer.from(value, "base64url").length === bytes;

/** `PushSubscription.toJSON()`: `p256dh` é um ponto P-256 sem compressão (65 bytes) e `auth`, 16. */
export const pushSubscriptionBody = z.object({
  endpoint: z.string().refine(isPushEndpoint, "endereço de push inválido"),
  expirationTime: z.number().nullable().optional(),
  keys: z.strictObject({
    p256dh: z.string().refine(base64urlBytes(65), "chave inválida"),
    auth: z.string().refine(base64urlBytes(16), "chave inválida"),
  }),
});

export const pushUnsubscribeBody = z.strictObject({
  endpoint: z.string().min(1).max(MAX_ENDPOINT),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionBody>;
