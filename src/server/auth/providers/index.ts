import { env } from "../../env";
import type { Provider, ProviderId } from "../oauth";
import { facebookProvider } from "./facebook";
import { fakeProvider } from "./fake";
import { googleProvider } from "./google";

export const isProviderId = (value: string): value is ProviderId =>
  value === "google" || value === "facebook";

/**
 * O provedor de verdade, ou o falso (dev e teste), ou `null` se a instância não o tem configurado: aí a rota
 * responde 404, como se não existisse. O falso vale mais que as chaves de verdade, para nenhum teste sair da máquina.
 */
export function providerFor(id: string): Provider | null {
  if (!isProviderId(id)) return null;
  const e = env();
  if (e.fakeOauth) return fakeProvider(id);
  if (id === "google" && e.AUTH_GOOGLE_ID && e.AUTH_GOOGLE_SECRET) return googleProvider();
  if (id === "facebook" && e.AUTH_FACEBOOK_ID && e.AUTH_FACEBOOK_SECRET) return facebookProvider();
  return null;
}
