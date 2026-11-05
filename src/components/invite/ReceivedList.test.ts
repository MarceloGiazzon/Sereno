import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { receivedLabels } from "../account/labels";
import { ReceivedList, type ReceivedRow } from "./ReceivedList";

const t = createT("pt-BR");
const row = (over: Partial<ReceivedRow> = {}): ReceivedRow => ({
  slug: "dezembro-k7qx9m2p",
  title: "Dezembro",
  from: "Beto",
  paused: false,
  ...over,
});
const render = (rows: ReceivedRow[], showFrom = true, labels = receivedLabels(t)) =>
  renderToStaticMarkup(createElement(ReceivedList, { rows, labels, showFrom }));

describe("ReceivedList", () => {
  it("o título, de quem veio e “Abrir” na playlist, com nome para o leitor de tela", () => {
    const html = render([row()]);
    expect(html).toContain("<strong>Dezembro</strong>");
    expect(html).toContain("de Beto");
    expect(html).toContain('href="/p/dezembro-k7qx9m2p"');
    expect(html).toContain('aria-label="Abrir “Dezembro”"');
    expect(html).not.toContain("Pausada");
  });

  it("sem nome de quem criou: “de alguém”; o nome é texto e nunca um padrão de substituição", () => {
    expect(render([row({ from: null })])).toContain("de alguém");
    const html = render([row({ from: "$& $1 <b>x</b>" })]);
    expect(html).toContain("de $&amp; $1 &lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("{name}");
    expect(html).not.toContain("<b>");
  });

  it("o aparelho não sabe de quem veio: sem “de quem” em nenhuma linha", () => {
    const html = render([row({ from: null }), row({ slug: "b-bbbb2222", from: "Beto" })], false);
    expect(html).not.toContain("de alguém");
    expect(html).not.toContain("de Beto");
  });

  it("pausada ganha o selo de aviso; as outras não", () => {
    const html = render([row({ paused: true }), row({ slug: "b-bbbb2222", paused: false })]);
    expect(html.match(/<span class="badge badge--warn">Pausada<\/span>/g)).toHaveLength(1);
  });

  it("sem título usa o texto padrão, também no nome do link", () => {
    const html = render([row({ title: "" })]);
    expect(html).toContain("<strong>Sem título</strong>");
    expect(html).toContain('aria-label="Abrir “Sem título”"');
  });

  it("o título é texto: marcação e padrão de substituição não passam", () => {
    const html = render([row({ title: '<img src=x onerror=alert(1)> $& "' })]);
    expect(html).not.toContain("<img");
    expect(html).toContain("Abrir “&lt;img src=x onerror=alert(1)&gt; $&amp; &quot;”");
    expect(html).not.toContain("{title}");
  });

  it("uma linha por playlist, na ordem recebida", () => {
    const html = render([
      row({ title: "Primeira" }),
      row({ slug: "b-bbbb2222", title: "Segunda" }),
    ]);
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html.indexOf("Primeira")).toBeLessThan(html.indexOf("Segunda"));
  });

  it("nas três línguas", () => {
    expect(render([row({ paused: true })], true, receivedLabels(createT("es")))).toContain(
      "de Beto",
    );
    expect(render([row({ from: null })], true, receivedLabels(createT("en")))).toContain(
      "from someone",
    );
  });
});
