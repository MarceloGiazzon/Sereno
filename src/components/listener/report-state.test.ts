import { describe, expect, it } from "vitest";
import { REPORT_REASONS } from "@/core/limits";
import { createT } from "@/i18n";
import { reportFailure, reportLabels } from "./report-state";

const t = createT("pt-BR");

describe("reportLabels", () => {
  const labels = reportLabels(t);

  it("os motivos são os do servidor, na mesma ordem, cada um com o seu texto", () => {
    expect(labels.reasons.map((r) => r.value)).toEqual([...REPORT_REASONS]);
    expect(labels.reasons.map((r) => r.label)).toEqual([
      "Direitos autorais",
      "Conteúdo ofensivo ou perigoso",
      "Spam ou golpe",
      "Outro motivo",
    ]);
  });

  it("o botão do rodapé usa a chave que já existia (listener.report)", () => {
    expect(labels.open).toBe("Denunciar");
    expect(labels.open).toBe(t("listener.report"));
  });

  it("nenhum texto fica vazio nem como a chave crua", () => {
    const texts = [
      labels.open,
      labels.title,
      labels.lead,
      labels.reason,
      labels.reasonPlaceholder,
      labels.details,
      labels.count,
      labels.send,
      labels.sending,
      labels.cancel,
      labels.close,
      labels.done,
      ...Object.values(labels.errors),
      ...labels.reasons.map((r) => r.label),
    ];
    for (const text of texts) {
      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/^(report|listener)\./);
    }
  });

  it("o contador guarda os dois espaços reservados, para o componente preencher", () => {
    expect(labels.count).toContain("{n}");
    expect(labels.count).toContain("{max}");
  });
});

describe("reportFailure", () => {
  it("429 é o limite, 410 é playlist removida, o resto é genérico (inclusive a falha de rede, 0)", () => {
    expect(reportFailure(429)).toBe("limit");
    expect(reportFailure(410)).toBe("gone");
    for (const status of [0, 400, 403, 404, 500, 502, 200]) {
      expect(reportFailure(status), String(status)).toBe("generic");
    }
  });
});
