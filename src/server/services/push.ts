import webpush from "web-push";
import { releasedCount, timeline } from "../../core/calendar";
import { db, type Db } from "../db/client";
import { env } from "../env";
import * as playlistsRepo from "../repos/playlists";
import * as pushRepo from "../repos/push";
import * as settingsRepo from "../repos/settings";
import * as tracksRepo from "../repos/tracks";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "../../i18n";
import type { PushSubscriptionInput } from "../security/push-endpoint";
import { calendarConfigOf, releaseSlots } from "../views/listener";
import { ANONYMOUS, listenerAccess, type ListenerWho } from "./access";
import { findListener, loadPlaylist, type Forbidden } from "./listener";

// Avisos de liberação (push). O que sai para o aparelho é só "faixa N de <título da playlist>":
// nunca nada da faixa (07-seguranca-anti-spoiler.md, item 11).

// --- Chaves VAPID ---

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

function readVapid(value: unknown): VapidKeys | null {
  if (typeof value !== "object" || value === null) return null;
  const { publicKey, privateKey } = value as Record<string, unknown>;
  return typeof publicKey === "string" && typeof privateKey === "string"
    ? { publicKey, privateKey }
    : null;
}

/**
 * O par VAPID da instância, gerado na primeira vez. Com dois pedidos ao mesmo tempo, o
 * `INSERT … ON CONFLICT DO NOTHING` deixa um par só, e quem perdeu relê e usa o do vencedor.
 */
export async function getVapidKeys(executor: Db = db): Promise<VapidKeys> {
  const stored = readVapid(await settingsRepo.get(executor, "vapid"));
  if (stored) return stored;
  await settingsRepo.insertIfAbsent(executor, "vapid", webpush.generateVAPIDKeys());
  const winner = readVapid(await settingsRepo.get(executor, "vapid"));
  if (!winner) throw new Error("Não foi possível guardar as chaves VAPID.");
  return winner;
}

/**
 * O `subject` do VAPID é o endereço da instância (`PUBLIC_URL`), e o `web-push` só aceita https.
 * Em desenvolvimento (`http://127.0.0.1:3000`) troca o esquema, só para o envio não recusar.
 */
export function vapidSubject(publicUrl: string = env().publicUrl): string {
  return publicUrl.replace(/^http:\/\//, "https://");
}

// --- Assinar e cancelar ---

export type SubscribeResult =
  | { kind: "not-found" }
  | { kind: "gone" }
  | Forbidden
  | { kind: "needs-start" }
  | { kind: "subscribed" };

/**
 * Guarda a assinatura do aparelho e associa o ouvinte (o do cookie, ou o do convite; modo presente) e o convite que deu a
 * vez a quem assina, para revogá-lo ou reabri-lo apagar o aviso (R26-9). Começa a contar
 * dos avisos a partir das faixas que já chegaram: o passado não gera aviso. No modo presente, sem
 * ouvinte não há calendário para avisar: é `needs-start`. O mesmo aparelho pode assinar várias
 * playlists, e `locale` (a língua da interface agora) é a do aviso.
 */
export async function subscribe(
  slug: string,
  input: PushSubscriptionInput,
  now: Date,
  listenerToken?: string | null,
  locale: Locale = DEFAULT_LOCALE,
  who: ListenerWho = ANONYMOUS,
): Promise<SubscribeResult> {
  const loaded = await loadPlaylist(slug, who);
  if (!("playlist" in loaded)) return loaded;
  const { playlist, invite } = loaded;

  const listener = await findListener(playlist, listenerToken, invite);
  if (playlist.calendarMode === "per_listener" && !listener) return { kind: "needs-start" };

  const trackCount = await tracksRepo.countByPlaylist(db, playlist.id);
  // O epílogo que já chegou também é passado (T77): assinar depois dele não gera aviso.
  const released = releasedCount(
    timeline(
      calendarConfigOf(playlist),
      releaseSlots(playlist, trackCount),
      now,
      listener?.startedAt,
    ),
  );
  await pushRepo.upsert(db, {
    playlistId: playlist.id,
    listenerId: listener?.id ?? null,
    inviteId: invite?.id ?? null,
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    locale,
    lastNotifiedPosition: released,
  });
  return { kind: "subscribed" };
}

/** A língua guardada na assinatura; um valor que já não é de uma língua oferecida cai no padrão. */
export function localeOf(stored: string): Locale {
  return (LOCALES as readonly string[]).includes(stored) ? (stored as Locale) : DEFAULT_LOCALE;
}

/**
 * Idempotente: cancelar o que não existe também dá certo. Vale para playlist removida e para a pausada (quem assinou
 * pode cancelar). Numa playlist só para convidados, quem não tem acesso recebe `forbidden`, como em todo o resto.
 */
export async function unsubscribe(
  slug: string,
  endpoint: string,
  who: ListenerWho = ANONYMOUS,
): Promise<{ kind: "not-found" } | Forbidden | { kind: "ok" }> {
  const playlist = await playlistsRepo.findBySlug(db, slug);
  if (!playlist || playlist.status === "draft") return { kind: "not-found" };
  const access = await listenerAccess(db, playlist, who);
  if (!access.ok) return { kind: "forbidden" };
  await pushRepo.removeByEndpoint(db, playlist.id, endpoint);
  return { kind: "ok" };
}

// --- Envio ---

export interface PushPayload {
  title: string;
  body: string;
  /** Endereço absoluto da playlist. */
  url: string;
  /** O slug: o aviso de hoje troca o de ontem na bandeja. */
  tag: string;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** `gone`: o serviço de push disse que a assinatura não existe mais (404 ou 410). */
export type SendResult = "sent" | "gone" | "failed";
export type PushSender = (target: PushTarget, payload: PushPayload) => Promise<SendResult>;

/** Um dia: depois disso a música seguinte já chegou e o aviso perdeu o sentido. */
const TTL_SECONDS = 24 * 60 * 60;
const SEND_TIMEOUT_MS = 10_000;

/** O remetente de verdade, com as chaves VAPID da instância. Os testes passam um falso. */
export async function createWebPushSender(): Promise<PushSender> {
  const { publicKey, privateKey } = await getVapidKeys();
  const vapidDetails = { subject: vapidSubject(), publicKey, privateKey };
  return async (target, payload) => {
    try {
      await webpush.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(payload),
        { vapidDetails, TTL: TTL_SECONDS, timeout: SEND_TIMEOUT_MS, urgency: "normal" },
      );
      return "sent";
    } catch (err) {
      const status = (err as { statusCode?: unknown }).statusCode;
      return status === 404 || status === 410 ? "gone" : "failed";
    }
  };
}
