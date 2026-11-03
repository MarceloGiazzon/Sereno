import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { InstallCard, InstallHint } from "./InstallHint";

// No servidor (e na primeira passada do cliente) o aparelho não é de navegador embutido e nada foi
// dispensado: é o cartão que sai. Os outros estados dependem do navegador e ficam com o `installHint`.

const t = createT("pt-BR");
const labels = {
  title: t("listener.install.title"),
  lead: t("listener.install.lead"),
  titleIpad: t("listener.install.titleIpad"),
  leadIpad: t("listener.install.leadIpad"),
  steps: [
    t("listener.install.step1"),
    t("listener.install.step2"),
    t("listener.install.step3", { action: t("listener.notify") }),
  ] as [string, string, string],
  dismiss: t("listener.install.dismiss"),
};
const html = renderToStaticMarkup(
  createElement(InstallHint, { labels, line: t("listener.notifyIos") }),
);

describe("InstallHint", () => {
  it("um aviso com o título, a explicação e os três passos", () => {
    expect(html).toContain('role="note"');
    expect(html).toContain("Receba os avisos no iPhone");
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).toContain("Toque em Compartilhar");
    expect(html).toContain("toque em Avisar quando chegar.");
  });

  it("o ícone de Compartilhar fica só no primeiro passo e é decorativo", () => {
    const items = [...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]!);
    expect(items[0]).toContain('href="#i-share"');
    expect(items[0]).toContain('aria-hidden="true"');
    expect(items[1]).not.toContain("<svg");
    expect(items[2]).not.toContain("<svg");
  });

  it('"Agora não" é um botão que não envia formulário', () => {
    expect(html).toContain(
      '<button class="btn btn--ghost btn--sm" type="button">Agora não</button>',
    );
  });

  it("não leva nada de faixa", () => {
    expect(html).not.toMatch(/SEGREDO|youtube|spotify/i);
  });

  it("no iPad o cartão diz iPad (T104), nas três línguas, e o do iPhone segue dizendo iPhone", () => {
    const card = (ipad: boolean) =>
      renderToStaticMarkup(createElement(InstallCard, { labels, ipad, onDismiss: () => {} }));
    expect(card(true)).toContain("Receba os avisos no iPad");
    expect(card(true)).toContain("No iPad, os avisos só funcionam");
    expect(card(true)).not.toContain("iPhone");
    expect(card(false)).toContain("Receba os avisos no iPhone");
    expect(card(false)).not.toContain("iPad");
    expect(createT("es")("listener.install.titleIpad")).toBe("Recibe los avisos en el iPad");
    expect(createT("en")("listener.install.titleIpad")).toBe("Get reminders on your iPad");
  });
});
