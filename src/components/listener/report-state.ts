import { REPORT_REASONS, type ReportReason } from "@/core/limits";
import type { TFunction } from "@/i18n";

/** Os textos do diálogo de denúncia (montados no servidor, já no idioma da pessoa). */
export interface ReportLabels {
  open: string;
  title: string;
  lead: string;
  reason: string;
  reasonPlaceholder: string;
  reasons: { value: ReportReason; label: string }[];
  details: string;
  /** Tem `{n}` e `{max}`. */
  count: string;
  send: string;
  sending: string;
  cancel: string;
  close: string;
  done: string;
  errors: { generic: string; limit: string; gone: string };
}

export function reportLabels(t: TFunction): ReportLabels {
  return {
    open: t("listener.report"),
    title: t("report.title"),
    lead: t("report.lead"),
    reason: t("report.reason"),
    reasonPlaceholder: t("report.reasonPlaceholder"),
    reasons: REPORT_REASONS.map((value) => ({ value, label: t(`report.reason.${value}`) })),
    details: t("report.details"),
    count: t("report.count"),
    send: t("report.send"),
    sending: t("report.sending"),
    cancel: t("report.cancel"),
    close: t("report.close"),
    done: t("report.done"),
    errors: {
      generic: t("report.error"),
      limit: t("report.errorLimit"),
      gone: t("report.errorGone"),
    },
  };
}

/** Que mensagem mostrar para a resposta que não foi 201 (`0` é falha de rede). */
export function reportFailure(status: number): keyof ReportLabels["errors"] {
  if (status === 429) return "limit";
  if (status === 410) return "gone";
  return "generic";
}
