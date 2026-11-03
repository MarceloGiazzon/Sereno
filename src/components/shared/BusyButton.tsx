import type { ButtonHTMLAttributes } from "react";

/**
 * Botão que, enquanto espera o servidor, troca o rótulo por `busyLabel` e fica `aria-disabled` com
 * `aria-busy`, para o leitor de tela. **Não** usa `disabled`: um botão desabilitado perde o foco, que
 * cai no `<body>` (o leitor de tela se perde e o teclado do celular fecha); o clique ocupado é que
 * é ignorado (T103, R-24). O `disabled` da prop continua `disabled` de verdade. Não serve para botão
 * só com ícone. O `...rest` vem primeiro para manter a ordem dos atributos que os testes de HTML
 * exato conferem.
 */
export function BusyButton({
  busy,
  busyLabel,
  children,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { busy: boolean; busyLabel: string }) {
  return (
    <button
      {...rest}
      onClick={(event) => {
        // Também cobre o Enter num campo do formulário, que "clica" no botão de enviar.
        if (busy) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
    >
      {busy ? busyLabel : children}
    </button>
  );
}
