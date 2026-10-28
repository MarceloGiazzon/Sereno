"use client";

import { useSyncExternalStore } from "react";
import { isInAppBrowser } from "@/core/links";
import { Icon } from "../icons/Icon";
import { subscribeNever } from "../shared/browser";

const readInApp = () => isInAppBrowser(navigator.userAgent);

/**
 * Aviso para quem abriu o link dentro do navegador de outro app (Instagram, Facebook…): lá os
 * botões de abrir não chegam ao app certo. No servidor não aparece; a hidratação decide.
 */
export function InAppNotice({ text }: { text: string }) {
  const inApp = useSyncExternalStore(subscribeNever, readInApp, () => false);
  if (!inApp) return null;
  return (
    <div className="callout callout--warn" role="note">
      <Icon name="info" />
      <span>{text}</span>
    </div>
  );
}
