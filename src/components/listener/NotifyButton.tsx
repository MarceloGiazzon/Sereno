"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { detectOS } from "@/core/links";
import { Icon } from "../icons/Icon";
import { InstallHint } from "./InstallHint";
import { BusyButton } from "../shared/BusyButton";
import { readStored, subscribeNever, subscribeStored, writeStored } from "../shared/browser";
import {
  notifySupport,
  pushKey,
  urlBase64ToUint8Array,
  usedByOtherPlaylist,
  type NotifyLabels,
  type NotifySupport,
} from "./notify-state";

const readSupport = (): NotifySupport =>
  notifySupport({
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
    os: detectOS(navigator.userAgent, navigator.maxTouchPoints, navigator.platform),
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  });

const JSON_HEADERS = { "Content-Type": "application/json" };

/** Outra playlist deste aparelho usa o mesmo endereço? Sem `localStorage`, supõe que não. */
function sharedWithOtherPlaylist(endpoint: string, slug: string): boolean {
  try {
    return usedByOtherPlaylist(localStorage, endpoint, slug);
  } catch {
    return false;
  }
}

/** A assinatura de push deste aparelho, se houver (sem registrar nada). */
async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/**
 * Avisos de liberação por push. A permissão só é pedida no clique. No servidor e em navegador sem
 * push não aparece (a hidratação decide); no iPhone fora do app instalado mostra a dica.
 */
export function NotifyButton({ slug, labels }: { slug: string; labels: NotifyLabels }) {
  const support = useSyncExternalStore(subscribeNever, readSupport, () => "unsupported" as const);
  // O endereço da assinatura que ESTA playlist usa neste aparelho; vazio se não há.
  const stored = useSyncExternalStore(
    subscribeStored,
    () => readStored(pushKey(slug)) ?? "",
    () => "",
  );
  // O que está esperando o servidor: ligar ou desligar (permissão, service worker, assinatura e POST
  // podem levar segundos).
  const [busy, setBusy] = useState<"on" | "off" | null>(null);
  const [problem, setProblem] = useState<"denied" | "error" | null>(null);

  // Quem revogou a permissão ou limpou os dados do site ficaria com "Avisos ativados" para sempre.
  useEffect(() => {
    if (support !== "supported" || !stored) return;
    let cancelled = false;
    currentSubscription()
      .then((subscription) => {
        if (cancelled) return;
        if (Notification.permission !== "granted" || subscription?.endpoint !== stored) {
          writeStored(pushKey(slug), "");
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [support, stored, slug]);

  async function subscribeDevice(registration: ServiceWorkerRegistration, publicKey: string) {
    const options = {
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    };
    try {
      return await registration.pushManager.subscribe(options);
    } catch (err) {
      // Uma assinatura antiga, de outra chave do servidor, impede a nova: apaga e tenta uma vez.
      if (!(err instanceof DOMException) || err.name !== "InvalidStateError") throw err;
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      return registration.pushManager.subscribe(options);
    }
  }

  async function turnOn() {
    setBusy("on");
    setProblem(null);
    try {
      // Primeiro, ainda dentro do toque: o navegador só abre o pedido de permissão com ele.
      if ((await Notification.requestPermission()) !== "granted") {
        setProblem("denied");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const keyResponse = await fetch("/api/push/key");
      if (!keyResponse.ok) throw new Error("chave");
      const { publicKey } = (await keyResponse.json()) as { publicKey: string };

      const subscription = await subscribeDevice(registration, publicKey);
      const saved = await fetch(`/api/p/${encodeURIComponent(slug)}/push`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!saved.ok) {
        // O servidor não guardou: não deixa o aparelho assinado sem receber nada (a menos que outra
        // playlist já use esta assinatura, que continua valendo para ela).
        if (!sharedWithOtherPlaylist(subscription.endpoint, slug)) {
          await subscription.unsubscribe().catch(() => {});
        }
        throw new Error("assinatura");
      }
      writeStored(pushKey(slug), subscription.endpoint);
    } catch {
      setProblem("error");
    } finally {
      setBusy(null);
    }
  }

  async function turnOff() {
    setBusy("off");
    setProblem(null);
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        const removed = await fetch(`/api/p/${encodeURIComponent(slug)}/push`, {
          method: "DELETE",
          headers: JSON_HEADERS,
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        if (!removed.ok) throw new Error("cancelamento");
        // O aparelho tem uma assinatura só, e as outras playlists dele continuam usando-a.
        if (!sharedWithOtherPlaylist(subscription.endpoint, slug)) await subscription.unsubscribe();
      }
      writeStored(pushKey(slug), "");
    } catch {
      setProblem("error");
    } finally {
      setBusy(null);
    }
  }

  if (support === "unsupported") return null;
  if (support === "needs-install") {
    return <InstallHint labels={labels.install} line={labels.ios} />;
  }

  const on = stored !== "";
  return (
    <>
      <BusyButton
        className="btn btn--sm"
        type="button"
        onClick={on ? turnOff : turnOn}
        busy={busy !== null}
        busyLabel={busy === "off" ? labels.turningOff : labels.turningOn}
      >
        <Icon name="bell" />
        {on ? labels.off : labels.notify}
      </BusyButton>
      {on && problem === null ? (
        <span className="text-xs subtle" role="status">
          {labels.on}
        </span>
      ) : null}
      {problem !== null ? (
        <p className="text-s muted" role="alert" style={{ flexBasis: "100%" }}>
          {problem === "denied" ? labels.denied : labels.error}
        </p>
      ) : null}
    </>
  );
}
