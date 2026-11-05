import { describe, expect, it } from "vitest";
import type { EditorInvite } from "@/server/views/editor";
import {
  VISIBLE_INVITES,
  audienceChangeNeedsConfirm,
  audienceConfirmKeys,
  canReopen,
  canRevoke,
  generateIssue,
  hasLink,
  inviteStatusKind,
  openedCount,
  parseCount,
  parseNames,
  planBody,
  planGenerate,
  planSize,
  roomLeft,
  visibleInvites,
} from "./invites";

const invite = (over: Partial<EditorInvite> = {}): EditorInvite => ({
  id: "i1",
  label: "Ana",
  url: "https://x/c/abc",
  status: "pending",
  claimedAt: null,
  claimedBy: null,
  ...over,
});

describe("parseNames", () => {
  it("um nome por linha, aparado, sem as linhas em branco, na ordem escrita", () => {
    expect(parseNames("  Ana \n\n Bia\n   \nCris  ")).toEqual(["Ana", "Bia", "Cris"]);
  });

  it("aceita os três fins de linha", () => {
    expect(parseNames("a\r\nb\rc\nd")).toEqual(["a", "b", "c", "d"]);
  });

  it("vazio e só espaços não dão nome nenhum", () => {
    expect(parseNames("")).toEqual([]);
    expect(parseNames("  \n \t \n")).toEqual([]);
  });

  it("não corta nome longo nem repetido (quem decide é o servidor e a pessoa)", () => {
    expect(parseNames("x".repeat(80))).toEqual(["x".repeat(80)]);
    expect(parseNames("Ana\nAna")).toEqual(["Ana", "Ana"]);
  });
});

describe("planGenerate", () => {
  it("com nomes, um por nome; o campo de quantidade é ignorado", () => {
    expect(planGenerate("Ana\nBia", 7)).toEqual({ kind: "names", labels: ["Ana", "Bia"] });
  });

  it("sem nomes, só a quantidade", () => {
    expect(planGenerate("  \n", 3)).toEqual({ kind: "count", count: 3 });
  });

  it("o tamanho e o corpo do pedido seguem o plano", () => {
    const names = planGenerate("Ana\nBia", 7);
    const count = planGenerate("", 4);
    expect(planSize(names)).toBe(2);
    expect(planSize(count)).toBe(4);
    expect(planBody(names)).toEqual({ labels: ["Ana", "Bia"] });
    expect(planBody(count)).toEqual({ count: 4 });
  });
});

describe("generateIssue", () => {
  const names = (n: number) =>
    planGenerate(Array.from({ length: n }, (_, i) => `n${i}`).join("\n"), 1);

  it("até 50 nomes ou 50 sem nome passam; 51 não", () => {
    expect(generateIssue(names(50), 0)).toBeNull();
    expect(generateIssue(names(51), 0)).toBe("too-many-names");
    expect(generateIssue({ kind: "count", count: 50 }, 0)).toBeNull();
    expect(generateIssue({ kind: "count", count: 51 }, 0)).toBe("bad-count");
  });

  it("a quantidade tem de ser um inteiro de 1 a 50", () => {
    for (const count of [0, -1, 1.5, NaN, 51]) {
      expect(generateIssue({ kind: "count", count }, 0), String(count)).toBe("bad-count");
    }
    expect(generateIssue({ kind: "count", count: 1 }, 0)).toBeNull();
  });

  it("o teto de 200 conta todos os convites da playlist", () => {
    expect(generateIssue({ kind: "count", count: 50 }, 150)).toBeNull();
    expect(generateIssue({ kind: "count", count: 50 }, 151)).toBe("over-limit");
    expect(generateIssue({ kind: "count", count: 1 }, 200)).toBe("over-limit");
    expect(generateIssue(names(3), 198)).toBe("over-limit");
    expect(generateIssue(names(3), 197)).toBeNull();
  });

  it("quantos cabem ainda", () => {
    expect(roomLeft(0)).toBe(200);
    expect(roomLeft(150)).toBe(50);
    expect(roomLeft(200)).toBe(0);
    expect(roomLeft(250)).toBe(0);
  });
});

describe("parseCount", () => {
  it("um inteiro vira o número; o resto vira 0 (que o plano recusa)", () => {
    expect(parseCount("3")).toBe(3);
    expect(parseCount(" 12 ")).toBe(12);
    for (const value of ["", "abc", "1.5", "1e2x", "NaN"]) expect(parseCount(value), value).toBe(0);
  });
});

describe("visibleInvites", () => {
  const many = Array.from({ length: 25 }, (_, i) => invite({ id: `i${i}` }));

  it("mostra os 20 primeiros; com “Mostrar todos”, todos", () => {
    expect(VISIBLE_INVITES).toBe(20);
    expect(visibleInvites(many, false).map((i) => i.id)).toEqual(
      many.slice(0, 20).map((i) => i.id),
    );
    expect(visibleInvites(many, true)).toHaveLength(25);
  });

  it("com 20 ou menos, todos (nada a mostrar)", () => {
    expect(visibleInvites(many.slice(0, 20), false)).toHaveLength(20);
    expect(visibleInvites(many.slice(0, 3), false)).toHaveLength(3);
  });
});

describe("estado de cada convite", () => {
  it("pendente e revogado", () => {
    expect(inviteStatusKind(invite(), true)).toBe("pending");
    expect(inviteStatusKind(invite({ status: "revoked" }), true)).toBe("revoked");
  });

  it("aberto por uma conta com nome: “por <nome> em <dia>”", () => {
    const item = invite({
      status: "claimed",
      claimedAt: "2026-12-03T14:20:00.000Z",
      claimedBy: { kind: "account", displayName: "Ana Souza" },
    });
    expect(inviteStatusKind(item, true)).toBe("opened-by");
  });

  it("aberto por um aparelho, ou por uma conta sem nome: “em <dia> às <hora>”", () => {
    const device = invite({
      status: "claimed",
      claimedAt: "2026-12-03T14:20:00.000Z",
      claimedBy: { kind: "device" },
    });
    expect(inviteStatusKind(device, true)).toBe("opened-at");
    expect(
      inviteStatusKind({ ...device, claimedBy: { kind: "account", displayName: "" } }, true),
    ).toBe("opened-at");
  });

  it("sem o formato de data (antes de hidratar) ou sem data: só “aberto”", () => {
    const item = invite({
      status: "claimed",
      claimedAt: "2026-12-03T14:20:00.000Z",
      claimedBy: { kind: "device" },
    });
    expect(inviteStatusKind(item, false)).toBe("opened");
    expect(inviteStatusKind({ ...item, claimedAt: null }, true)).toBe("opened");
  });

  it("revogado depois de aberto continua revogado", () => {
    expect(
      inviteStatusKind(
        invite({
          status: "revoked",
          claimedAt: "2026-12-03T14:20:00.000Z",
          claimedBy: { kind: "device" },
        }),
        true,
      ),
    ).toBe("revoked");
  });
});

describe("o que cada convite oferece", () => {
  it("pendente: copiar, enviar e revogar; aberto: também reabrir; revogado: nada", () => {
    const pending = invite();
    const claimed = invite({ status: "claimed" });
    const revoked = invite({ status: "revoked" });
    expect([hasLink(pending), canRevoke(pending), canReopen(pending)]).toEqual([true, true, false]);
    expect([hasLink(claimed), canRevoke(claimed), canReopen(claimed)]).toEqual([true, true, true]);
    expect([hasLink(revoked), canRevoke(revoked), canReopen(revoked)]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("conta os abertos (revogado não conta)", () => {
    expect(
      openedCount([
        invite({ status: "claimed" }),
        invite({ status: "claimed" }),
        invite({ status: "pending" }),
        invite({ status: "revoked" }),
      ]),
    ).toBe(2);
    expect(openedCount([])).toBe(0);
  });
});

describe("mudar a audiência", () => {
  it("no ar (publicada ou pausada) pede confirmação; rascunho e removida não", () => {
    expect(audienceChangeNeedsConfirm("published")).toBe(true);
    expect(audienceChangeNeedsConfirm("paused")).toBe(true);
    expect(audienceChangeNeedsConfirm("draft")).toBe(false);
    expect(audienceChangeNeedsConfirm("removed")).toBe(false);
  });

  it("cada direção tem o seu texto e o seu botão", () => {
    expect(audienceConfirmKeys("invite")).toEqual({
      text: "editor.audienceToInviteConfirm",
      action: "editor.audienceToInviteAction",
    });
    expect(audienceConfirmKeys("link")).toEqual({
      text: "editor.audienceToLinkConfirm",
      action: "editor.audienceToLinkAction",
    });
  });
});
