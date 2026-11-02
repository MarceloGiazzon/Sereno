import type { TFunction } from "@/i18n";

/** Os textos do formulário de resposta ao bilhete (montados no servidor, já no idioma da pessoa). */
export interface ReplyLabels {
  open: string;
  label: string;
  lead: string;
  /** Tem `{n}` e `{max}`. */
  count: string;
  send: string;
  sending: string;
  cancel: string;
  done: string;
  again: string;
  errors: { generic: string; limit: string; closed: string; gone: string };
}

export function replyLabels(t: TFunction): ReplyLabels {
  return {
    open: t("reply.open"),
    label: t("reply.label"),
    lead: t("reply.lead"),
    count: t("reply.count"),
    send: t("reply.send"),
    sending: t("reply.sending"),
    cancel: t("reply.cancel"),
    done: t("reply.done"),
    again: t("reply.again"),
    errors: {
      generic: t("reply.error"),
      limit: t("reply.errorLimit"),
      closed: t("reply.errorClosed"),
      gone: t("reply.errorGone"),
    },
  };
}

/**
 * Que mensagem mostrar para a resposta que não foi 201 (`0` é falha de rede). O 404 é o servidor
 * dizendo que esta faixa não aceita resposta agora (as respostas foram desligadas depois que a
 * página abriu, por exemplo): ele não diz mais do que isso, e a tela também não.
 */
export function replyFailure(status: number): keyof ReplyLabels["errors"] {
  if (status === 429) return "limit";
  if (status === 404) return "closed";
  if (status === 410) return "gone";
  return "generic";
}

/** O endereço da resposta à faixa `position`. */
export const replyUrl = (slug: string, position: number) =>
  `/api/p/${encodeURIComponent(slug)}/tracks/${position}/reply`;
