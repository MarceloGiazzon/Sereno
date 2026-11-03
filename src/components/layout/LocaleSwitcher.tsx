"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Icon } from "../icons/Icon";

export interface LocaleOption {
  /** Tag de idioma (`pt-BR`): vai no `lang` da opção e no cookie. */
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
 * página (nada de recarregar, o que apagaria o que a pessoa digitou no editor). Um `<select>` nativo
 * ocupa uma linha só e abre o seletor do próprio aparelho. É **não controlado** (`defaultValue`): o
 * valor escolhido fica à vista enquanto o `refresh` não chega e o foco não se perde. Recebe o nome do
 * cookie e as opções por props para não puxar os dicionários inteiros para o navegador. Sem
 * JavaScript não troca (como antes).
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
  const [pending, startTransition] = useTransition();

  const choose = (locale: string) => {
    if (locale === current) return;
    saveLocale(cookieName, locale);
    startTransition(() => router.refresh());
  };

  return (
    <label className="app-footer__locale" aria-busy={pending || undefined}>
      <Icon name="globe" />
      <span className="visually-hidden">{label}</span>
      <select
        className="select"
        defaultValue={current}
        onChange={(event) => choose(event.target.value)}
      >
        {options.map(({ locale, name }) => (
          <option key={locale} value={locale} lang={locale}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
