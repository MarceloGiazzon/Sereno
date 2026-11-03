import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import { CreateButton, type CreateLabels } from "./CreateButton";

// O roteador do app só existe dentro do Next. O que o botão faz ao clicar (pedido, erro, redirecionamento)
// está em `create-draft.test.ts` e foi visto no navegador.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

const t = createT("pt-BR");
const labels: CreateLabels = {
  start: t("nova.start"),
  starting: t("nova.starting"),
  invite: t("nova.invite"),
  inviteHint: t("nova.inviteHint"),
  import: t("nova.import"),
  importHint: t("nova.importHint"),
  importing: t("nova.importing"),
  fieldsLead: t("nova.errorFields"),
  errors: {
    invite: t("nova.errorInvite"),
    limit: t("nova.errorLimit"),
    failed: t("nova.error"),
    unreadable: t("nova.errorFile"),
    tooBig: t("nova.errorTooBig"),
  },
};
const render = (inviteRequired: boolean) =>
  renderToStaticMarkup(createElement(CreateButton, { inviteRequired, labels }));

describe("CreateButton", () => {
  it("sem convite: o botão de começar e o de importar, sem campo de código", () => {
    const html = render(false);
    expect(html).toContain(
      '<button class="btn btn--primary btn--block" type="submit">Começar</button>',
    );
    expect(html).not.toContain('id="invite-code"');
    expect(html).not.toContain('role="alert"');
  });

  it("a dica de importar avisa que os bilhetes ganham um sorteio novo (T101)", () => {
    const html = render(false);
    expect(html).toMatch(/<p class="field__hint" id="import-hint">[^<]*sorteio novo[^<]*<\/p>/);
    expect(html).toContain("não divulgue a cópia para quem já viu a original se revelando");
  });

  it("importar (T73): um input de arquivo só de JSON, escondido atrás de um rótulo com cara de botão", () => {
    const html = render(false);
    const input = /<input[^>]*id="import-file"[^>]*>/.exec(html)?.[0] ?? "";
    expect(input).toContain('type="file"');
    expect(input).toContain('accept=".json,application/json"');
    expect(input).toContain('class="visually-hidden file-pick"');
    expect(input).toContain('aria-describedby="import-hint"');
    expect(html).toContain(
      '<label class="btn btn--block" for="import-file">Importar um arquivo</label>',
    );
    expect(html).toContain('id="import-hint"');
    // O input vem antes do rótulo: o anel de foco do teclado aparece no rótulo (`.file-pick:focus-visible + label`).
    expect(html.indexOf('id="import-file"')).toBeLessThan(html.indexOf('for="import-file"'));
  });

  it("com convite, o código vale também para importar: um campo só", () => {
    const html = render(true);
    expect(html.match(/id="invite-code"/g)).toHaveLength(1);
    expect(html).toContain('id="import-file"');
  });

  it("com convite: o campo é pedido, com rótulo, dica e sem correção automática", () => {
    const html = render(true);
    expect(html).toContain(
      '<label class="field__label" for="invite-code">Código de convite</label>',
    );
    expect(html).toContain('id="invite-code"');
    expect(html).toContain("required");
    // O React escreve esses atributos em camelCase; o HTML não diferencia maiúsculas.
    expect(html).toMatch(/autocomplete="off"/i);
    expect(html).toMatch(/autocapitalize="none"/i);
    expect(html).toMatch(/spellcheck="false"/i);
    expect(html).toContain('aria-describedby="invite-hint"');
    expect(html).toContain('id="invite-hint"');
    expect(html).toContain("Começar");
  });

  it("o campo de convite começa vazio e é texto comum (não é senha de ninguém)", () => {
    const html = render(true);
    expect(html).toContain('type="text"');
    expect(html).toContain('value=""');
  });
});
