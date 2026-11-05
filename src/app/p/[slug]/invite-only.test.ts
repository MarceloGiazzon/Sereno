import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { inviteOnlyActions } from "./invite-only";

const t = createT("pt-BR");

describe("inviteOnlyActions", () => {
  it("quem não entrou e a instância tem como entrar: “Entrar”, que volta à página", () => {
    expect(
      inviteOnlyActions(t, "lista-aaaa1111", { account: null, authEnabled: true }, null),
    ).toEqual([{ label: "Entrar", href: "/entrar?next=%2Fp%2Flista-aaaa1111" }]);
  });

  it("sem como entrar na instância, ou já com conta: nenhum botão de entrar", () => {
    expect(inviteOnlyActions(t, "x-aaaa1111", { account: null, authEnabled: false }, null)).toEqual(
      [],
    );
    expect(inviteOnlyActions(t, "x-aaaa1111", {}, null)).toEqual([]);
    expect(
      inviteOnlyActions(
        t,
        "x-aaaa1111",
        { account: { displayName: "Ana" }, authEnabled: true },
        null,
      ),
    ).toEqual([]);
  });

  it("o dono ganha “Pré-visualizar”, depois de “Entrar” se for o caso", () => {
    const preview = "/e/3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f/previa";
    expect(
      inviteOnlyActions(
        t,
        "x-aaaa1111",
        { account: { displayName: "Ana" }, authEnabled: true },
        preview,
      ),
    ).toEqual([{ label: "Pré-visualizar", href: preview }]);
    expect(
      inviteOnlyActions(t, "x-aaaa1111", { account: null, authEnabled: true }, preview).map(
        (a) => a.label,
      ),
    ).toEqual(["Entrar", "Pré-visualizar"]);
  });

  it("os textos vêm da língua pedida", () => {
    expect(
      inviteOnlyActions(createT("en"), "x-aaaa1111", { account: null, authEnabled: true }, null)[0]!
        .label,
    ).toBe("Sign in");
  });
});
