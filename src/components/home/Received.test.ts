import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { receivedLabels } from "../account/labels";
import type { ReceivedEntry } from "../invite/receivedStore";
import { Received, ReceivedSection, type HomeReceivedLabels } from "./Received";

const t = createT("pt-BR");
const labels: HomeReceivedLabels = {
  ...receivedLabels(t),
  title: t("home.received"),
  hint: t("home.receivedHint"),
};
const entry = (over: Partial<ReceivedEntry> = {}): ReceivedEntry => ({
  slug: "dezembro-k7qx9m2p",
  title: "Dezembro",
  claimToken: "k7Qx9mPz2LwRa1B2c3D4e5F6",
  claimedAt: "2026-12-01T12:00:00.000Z",
  ...over,
});
const render = (entries: ReceivedEntry[]) =>
  renderToStaticMarkup(createElement(ReceivedSection, { entries, labels }));

describe("ReceivedSection (T130)", () => {
  it("sem convites a seção não existe", () => {
    expect(render([])).toBe("");
  });

  it("o título, uma linha por convite com “Abrir” na playlist, e a dica; o token nunca vai para a tela", () => {
    const html = render([entry(), entry({ slug: "outra-aaaa1111", title: "Outra" })]);
    expect(html).toContain(
      '<h2 class="section-title" id="received-title">Recebidas neste aparelho</h2>',
    );
    expect(html).toContain('aria-labelledby="received-title"');
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).toContain('href="/p/dezembro-k7qx9m2p"');
    expect(html).toContain('aria-label="Abrir “Dezembro”"');
    expect(html).toContain("Esta lista fica só neste aparelho.");
    expect(html).not.toContain("k7Qx9mPz2LwRa1B2c3D4e5F6");
    // O aparelho só guarda o convite aberto: não sabe se a playlist foi pausada depois.
    expect(html).not.toContain("Pausada");
  });

  it("a lista do aparelho não sabe de quem veio: não diz “de alguém” em cada linha", () => {
    expect(render([entry()])).not.toContain("de alguém");
  });

  it("sem título usa o texto padrão; o título é texto, nunca marcação", () => {
    expect(render([entry({ title: "" })])).toContain("<strong>Sem título</strong>");
    const html = render([entry({ title: "<img src=x onerror=alert(1)>" })]);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("no servidor a lista do aparelho ainda não existe: renderiza vazia, e a hidratação preenche", () => {
    expect(renderToStaticMarkup(createElement(Received, { labels }))).toBe("");
  });
});
