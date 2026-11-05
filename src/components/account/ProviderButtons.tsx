import { stackGap } from "../shared/css";

export type ProviderButtonsProps = {
  providers: ("google" | "facebook")[];
  /** Para onde seguir depois de entrar: já passou por `safeNextPath`. */
  next: string;
  labels: { google: string; facebook: string };
};

/**
 * “Continuar com Google” e “Continuar com Facebook” (12 · 8.4): links comuns para `/api/auth/<provedor>/start`, que
 * leva ao provedor. São `<a>` e não `Link`: é uma navegação de verdade para fora da página, sem pré-carregar a rota.
 */
export function ProviderButtons({ providers, next, labels }: ProviderButtonsProps) {
  if (providers.length === 0) return null;
  return (
    <div className="stack" style={stackGap(2)}>
      {providers.map((provider) => (
        <a
          key={provider}
          className="btn btn--block"
          href={`/api/auth/${provider}/start?mode=login&next=${encodeURIComponent(next)}`}
        >
          {labels[provider]}
        </a>
      ))}
    </div>
  );
}
