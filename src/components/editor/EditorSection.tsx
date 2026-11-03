"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "../icons/Icon";

/**
 * Uma seção do editor que abre e fecha (T91), no padrão acordeão da WAI-ARIA: o título é um `h2` com
 * um botão dentro (`aria-expanded`, `aria-controls`). Fechada, mostra só o `summary`, ligado ao botão
 * por `aria-describedby`. O corpo fica **sempre montado** e só ganha `hidden`: o estado do que está
 * dentro (as respostas, o diálogo de apagar) não se perde ao fechar. Sem classe com `display` no
 * corpo, que anularia o `hidden`. `forceOpen` mantém aberta uma seção com erro, mesmo se a pessoa a
 * tinha fechado; `defaultOpen` só vale na primeira visita à tela.
 */
export function EditorSection({
  id,
  title,
  summary,
  defaultOpen = false,
  forceOpen = false,
  children,
}: {
  id: string;
  title: string;
  summary?: ReactNode;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const shown = open || forceOpen;

  return (
    <section className="card stack" aria-labelledby={`${id}-title`}>
      <h2 className="section-title" id={`${id}-title`}>
        <button
          className="section-toggle"
          type="button"
          aria-expanded={shown}
          aria-controls={`${id}-body`}
          aria-describedby={!shown && summary ? `${id}-summary` : undefined}
          onClick={() => setOpen(!shown)}
        >
          <span>{title}</span>
          <Icon name="chevron" className={shown ? "icon--flip" : undefined} />
        </button>
      </h2>
      {!shown && summary ? (
        <p className="text-s muted" id={`${id}-summary`}>
          {summary}
        </p>
      ) : null}
      <div className="stack" id={`${id}-body`} hidden={!shown}>
        {children}
      </div>
    </section>
  );
}
