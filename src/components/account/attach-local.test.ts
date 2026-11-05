import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import type { MineEntry } from "../editor/myPlaylistsStore";
import {
  CLAIMS_MARK,
  attachOutcome,
  claimsMark,
  claimsOutcome,
  claimsToSend,
  pendingEntries,
  tokenOf,
  type AttachMessages,
} from "./attach-local";
import { accountLabels } from "./labels";

const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";
const entry = (over: Partial<MineEntry> = {}): MineEntry => ({
  title: "Dezembro",
  slug: "dezembro-k7qx9m2p",
  editUrl: `/e/${TOKEN}`,
  published: true,
  updatedAt: "2026-10-28T12:00:00.000Z",
  ...over,
});

describe("tokenOf", () => {
  it("tira o /e/ do caminho guardado", () => {
    expect(tokenOf(`/e/${TOKEN}`)).toBe(TOKEN);
  });
});

describe("pendingEntries", () => {
  const a = entry({ slug: "a-aaaa1111", editUrl: "/e/AAAAAAAAAAAAAAAAAAAAAAAA" });
  const b = entry({ slug: "b-bbbb2222", editUrl: "/e/BBBBBBBBBBBBBBBBBBBBBBBB" });
  const c = entry({ slug: "c-cccc3333", editUrl: "/e/CCCCCCCCCCCCCCCCCCCCCCCC" });

  it("sem nada na conta nem mandado, todas as do aparelho", () => {
    expect(pendingEntries([a, b, c], [], new Set())).toEqual([a, b, c]);
  });

  it("tira as que a conta já tem, pelo slug", () => {
    expect(pendingEntries([a, b, c], ["b-bbbb2222"], new Set())).toEqual([a, c]);
  });

  it("tira as que já foram mandadas nesta visita, pelo link", () => {
    expect(pendingEntries([a, b, c], [], new Set([a.editUrl, c.editUrl]))).toEqual([b]);
  });

  it("sem slug (ainda não lida pelo editor) fica, mesmo que a conta tenha uma sem slug", () => {
    const fresh = entry({ slug: "", editUrl: "/e/DDDDDDDDDDDDDDDDDDDDDDDD", published: false });
    expect(pendingEntries([fresh], ["", "a-aaaa1111"], new Set())).toEqual([fresh]);
  });

  it("mantém a ordem recebida e não muda a lista original", () => {
    const all = [c, a, b];
    expect(pendingEntries(all, ["a-aaaa1111"], new Set())).toEqual([c, b]);
    expect(all).toEqual([c, a, b]);
  });
});

describe("attachOutcome", () => {
  const messages: AttachMessages = {
    doneOne: "UMA foi.",
    doneMany: "{n} foram.",
    none: "NENHUMA foi.",
    skipped: "As outras ficam.",
  };

  it("nenhuma passou: só a mensagem de nenhuma, mesmo com links mandados", () => {
    expect(attachOutcome(3, 0, messages)).toBe("NENHUMA foi.");
    expect(attachOutcome(0, 0, messages)).toBe("NENHUMA foi.");
  });

  it("todas passaram: uma ou várias, sem o aviso das que ficaram", () => {
    expect(attachOutcome(1, 1, messages)).toBe("UMA foi.");
    expect(attachOutcome(4, 4, messages)).toBe("4 foram.");
  });

  it("só algumas passaram: o total e o aviso das outras", () => {
    expect(attachOutcome(5, 2, messages)).toBe("2 foram. As outras ficam.");
    expect(attachOutcome(2, 1, messages)).toBe("UMA foi. As outras ficam.");
  });

  it("usa os textos de verdade nas três línguas, sem sobrar {n}", () => {
    for (const locale of ["pt-BR", "es", "en"] as const) {
      const { attachLocal } = accountLabels(createT(locale));
      for (const text of [
        attachOutcome(4, 4, attachLocal),
        attachOutcome(4, 2, attachLocal),
        attachOutcome(1, 1, attachLocal),
        attachOutcome(3, 0, attachLocal),
      ]) {
        expect(text).not.toContain("{n}");
        expect(text.length).toBeGreaterThan(10);
      }
    }
  });
});

describe("claimsToSend (os convites do aparelho, uma vez por sessão)", () => {
  const A = "k7Qx9mPz2LwRa1B2c3D4e5F6";
  const B = "AbCdEfGhIjKlMnOpQrStUvWx";
  const received = (items: Array<{ slug: string; claimToken: string; claimedAt?: string }>) =>
    JSON.stringify(items.map((i) => ({ title: "T", claimedAt: "2026-12-01T12:00:00.000Z", ...i })));

  it("nada guardado, ou lista vazia, ou só lixo: nada a mandar", () => {
    expect(claimsToSend(null, null)).toBeNull();
    expect(claimsToSend("", null)).toBeNull();
    expect(claimsToSend("[]", null)).toBeNull();
    expect(claimsToSend(received([{ slug: "a-aaaa1111", claimToken: "curto" }]), null)).toBeNull();
  });

  it("sem marca: manda os tokens, na ordem da lista (a mais recente primeiro)", () => {
    const raw = received([
      { slug: "a-aaaa1111", claimToken: A, claimedAt: "2026-12-01T00:00:00.000Z" },
      { slug: "b-bbbb2222", claimToken: B, claimedAt: "2026-12-02T00:00:00.000Z" },
    ]);
    expect(claimsToSend(raw, null)).toEqual([B, A]);
  });

  it("com a marca da mesma lista: já foi nesta sessão, não manda de novo", () => {
    const raw = received([{ slug: "a-aaaa1111", claimToken: A }]);
    expect(claimsToSend(raw, claimsMark([A]))).toBeNull();
  });

  it("um convite novo na lista (marca diferente): manda de novo", () => {
    const raw = received([
      { slug: "a-aaaa1111", claimToken: A, claimedAt: "2026-12-01T00:00:00.000Z" },
      { slug: "b-bbbb2222", claimToken: B, claimedAt: "2026-12-02T00:00:00.000Z" },
    ]);
    expect(claimsToSend(raw, claimsMark([A]))).toEqual([B, A]);
  });

  it("o armazém guarda no máximo 100, bem abaixo dos 200 que a rota aceita", () => {
    const many = Array.from({ length: 150 }, (_, i) => ({
      slug: `lista-${i}-aaaa1111`,
      claimToken: String(i).padStart(24, "a"),
    }));
    expect(claimsToSend(received(many), null)).toHaveLength(100); // o armazém guarda no máximo 100
  });

  it("a marca é a lista dos tokens, e a chave é a de sempre", () => {
    expect(claimsMark([A, B])).toBe(`${A},${B}`);
    expect(claimsMark([])).toBe("");
    expect(CLAIMS_MARK).toBe("sereno-claims-sent");
  });
});

describe("claimsOutcome", () => {
  const messages = { one: "UM convite foi.", many: "{n} convites foram." };

  it("nada a dizer se nenhum passou", () => {
    expect(claimsOutcome(0, messages)).toBeNull();
    expect(claimsOutcome(-1, messages)).toBeNull();
  });

  it("um ou vários", () => {
    expect(claimsOutcome(1, messages)).toBe("UM convite foi.");
    expect(claimsOutcome(3, messages)).toBe("3 convites foram.");
  });
});
