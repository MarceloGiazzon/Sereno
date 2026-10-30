import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { reportLabels } from "./report-state";
import { ReportLink } from "./ReportLink";

// O que o servidor entrega no HTML antes de qualquer clique: o botão e o diálogo, ainda fechado. O que
// o diálogo faz ao enviar (e o limite de 429) foi visto no navegador.
const html = renderToStaticMarkup(
  createElement(ReportLink, { slug: "lista-k7qx9m2p", labels: reportLabels(createT("pt-BR")) }),
);

describe("ReportLink (HTML do servidor)", () => {
  it("o botão 'Denunciar' vem antes e abre o diálogo sem enviar formulário nenhum", () => {
    expect(html.startsWith("<button")).toBe(true);
    expect(html).toMatch(/^<button[^>]*type="button"[^>]*>Denunciar<\/button>/);
  });

  it("o diálogo nasce fechado e tem nome acessível", () => {
    expect(html).toMatch(
      /<dialog[^>]*class="dialog"[^>]*aria-labelledby="report-lista-k7qx9m2p-title"/,
    );
    expect(html).not.toMatch(/<dialog[^>]*\sopen/);
    expect(html).toContain('id="report-lista-k7qx9m2p-title"');
    expect(html).toContain("Denunciar esta playlist");
  });

  it("o motivo é obrigatório, começa sem escolha e lista os quatro", () => {
    const select = /<select[^>]*>([\s\S]*?)<\/select>/.exec(html);
    expect(select?.[0]).toMatch(/required=""/);
    const options = [
      ...(select?.[1] ?? "").matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g),
    ];
    expect(options.map((m) => m[1])).toEqual(["", "copyright", "offensive", "spam", "other"]);
    expect(options[0]?.[2]).toBe("Escolha um motivo");
    expect(options[0]?.[0]).toContain('disabled=""');
  });

  it("os detalhes cabem em 500 caracteres e o contador começa em zero", () => {
    expect(html).toMatch(/<textarea[^>]*maxLength="500"/);
    expect(html).toContain("0 / 500");
  });

  it("'Enviar denúncia' começa desabilitado (sem motivo) e sem aviso de erro na tela", () => {
    expect(html).toMatch(
      /<button[^>]*class="btn btn--primary"[^>]*type="submit"[^>]*disabled=""|<button[^>]*disabled=""[^>]*type="submit"/,
    );
    expect(html).toContain("Enviar denúncia");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('role="status"');
  });

  it("não leva nada da playlist além do slug nos identificadores", () => {
    expect(html.replaceAll("lista-k7qx9m2p", "")).not.toContain("k7qx9m2p");
  });
});
