import type { ButtonHTMLAttributes } from "react";

/**
 * Botão que, enquanto espera o servidor, troca o rótulo por `busyLabel` e se desabilita, com
 * `aria-busy` para o leitor de tela. Não serve para botão só com ícone. O `...rest` vem primeiro
 * para manter a ordem dos atributos que os testes de HTML exato conferem.
 */
export function BusyButton({
  busy,
  busyLabel,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { busy: boolean; busyLabel: string }) {
  return (
    <button {...rest} disabled={busy || rest.disabled} aria-busy={busy || undefined}>
      {busy ? busyLabel : children}
    </button>
  );
}
