"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "../icons/Icon";
import { THEME_STORAGE_KEY } from "./theme";

type Theme = "auto" | "light" | "dark";
const ORDER: readonly Theme[] = ["auto", "light", "dark"];

// A fonte do tema é o atributo `data-theme` do <html> (o CSS lê dele), que o script do layout
// ajusta antes da hidratação. No servidor o tema é sempre "auto", e a hidratação corrige o rótulo.
function readTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return value === "light" || value === "dark" ? value : "auto";
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Alterna automático → claro → escuro e guarda a escolha neste aparelho. Recebe os rótulos já traduzidos. */
export function ThemeToggle({ labels }: { labels: Record<Theme, string> }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "auto" as const);

  const next = () => {
    const target = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length] ?? "auto";
    const root = document.documentElement;
    if (target === "auto") delete root.dataset.theme;
    else root.dataset.theme = target;
    try {
      if (target === "auto") localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, target);
    } catch {
      // Armazenamento bloqueado (aba anônima, por exemplo): o tema vale só nesta visita.
    }
  };

  return (
    <button
      className="btn btn--ghost btn--sm"
      type="button"
      data-theme-toggle=""
      title={labels[theme]}
      onClick={next}
    >
      <Icon name="contrast" />
      <span className="app-footer__theme-label">{labels[theme]}</span>
    </button>
  );
}
