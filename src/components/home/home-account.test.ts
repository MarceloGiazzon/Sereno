import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import type { OwnedItem } from "@/server/views/account";
import { HOME_OWNED, buildHomeAccount } from "./home-account";

const t = createT("pt-BR");
const owned = (n: number): OwnedItem => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  slug: `conta-${n}-aaaa1111`,
  title: `Da conta ${n}`,
  status: "published",
  audience: "link",
  publicUrl: null,
  trackCount: n,
  updatedAt: "2026-12-01T12:00:00.000Z",
});
const list = (n: number) => Array.from({ length: n }, (_, i) => owned(i + 1));

describe("buildHomeAccount", () => {
  it("sem playlists na conta: null", () => {
    expect(buildHomeAccount([], t)).toBeNull();
  });

  it("mostra as 5 mais recentes (as primeiras da lista) e conta o total", () => {
    expect(HOME_OWNED).toBe(5);
    const account = buildHomeAccount(list(8), t)!;
    expect(account.items.map((i) => i.title)).toEqual([
      "Da conta 1",
      "Da conta 2",
      "Da conta 3",
      "Da conta 4",
      "Da conta 5",
    ]);
    expect(account.total).toBe(8);
  });

  it("os slugs são os de todas, mesmo das que a página não mostra", () => {
    const account = buildHomeAccount(list(8), t)!;
    expect(account.slugs).toEqual(list(8).map((i) => i.slug));
    expect(account.slugs).toContain("conta-8-aaaa1111");
  });

  it("com 5 ou menos, mostra todas e total igual", () => {
    for (const n of [1, 4, 5]) {
      const account = buildHomeAccount(list(n), t)!;
      expect(account.items).toHaveLength(n);
      expect(account.total).toBe(n);
    }
  });

  it("os textos vêm do dicionário, na língua pedida", () => {
    expect(buildHomeAccount(list(1), t)!.labels).toMatchObject({
      title: "Minhas playlists",
      seeAll: "Ver todas",
      thisDevice: "Neste aparelho",
      edit: "Editar",
    });
    expect(buildHomeAccount(list(1), createT("en"))!.labels).toMatchObject({
      title: "My playlists",
      thisDevice: "On this device",
    });
  });
});
