"use client";

import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";

export interface LocaleOption {
  /** Tag de idioma (`pt-BR`): vai no `lang` do botão e no cookie. */
  locale: string;
  /** O nome da língua na própria língua, que não passa por `t()`: quem a procura a reconhece assim. */
  name: string;
}

const ONE_YEAR = 60 * 60 * 24 * 365;

function saveLocale(cookieName: string, locale: string) {
  document.cookie = `${cookieName}=${encodeURIComponent(locale)}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}

/**
 * Troca a língua da interface: grava o cookie `sereno_locale` e pede ao servidor que redesenhe a
 * página (nada de recarregar, o que apagaria o que a pessoa digitou no editor). Recebe o nome do
 * cookie e as opções por props para não puxar os dicionários inteiros para o navegador.
 */
export function LocaleSwitcher({
  label,
  cookieName,
  current,
  options,
}: {
  label: string;
  cookieName: string;
  current: string;
  options: readonly LocaleOption[];
}) {
  const router = useRouter();

  const choose = (locale: string) => {
    if (locale === current) return;
    saveLocale(cookieName, locale);
    router.refresh();
  };

  return (
    <div
      className="cluster"
      role="group"
      aria-label={label}
      style={{ "--cluster-gap": "var(--space-1)" } as CSSProperties}
    >
      {options.map(({ locale, name }) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          className={locale === current ? "btn btn--sm" : "btn btn--ghost btn--sm"}
          aria-pressed={locale === current}
          onClick={() => choose(locale)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
