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
  errors: { invite: t("nova.errorInvite"), limit: t("nova.errorLimit"), failed: t("nova.error") },
};
const render = (inviteRequired: boolean) =>
  renderToStaticMarkup(createElement(CreateButton, { inviteRequired, labels }));

describe("CreateButton", () => {
  it("sem convite: só o botão, sem campo", () => {
    const html = render(false);
    expect(html).toContain(
      '<button class="btn btn--primary btn--block" type="submit">Começar</button>',
    );
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<label");
    expect(html).not.toContain('role="alert"');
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
