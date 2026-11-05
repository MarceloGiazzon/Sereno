import type { TFunction } from "@/i18n";
import type { OwnedItem } from "@/server/views/account";
import { ownedLabels } from "../account/labels";
import type { HomeAccount } from "./MyPlaylists";

/** Quantas playlists da conta a página inicial mostra; o resto fica em “Ver todas” (/conta). */
export const HOME_OWNED = 5;

/**
 * O que a página inicial entrega ao navegador de quem entrou: as `HOME_OWNED` mais recentes (a lista já vem da mais
 * nova para a mais velha), quantas são ao todo e os `slug` de **todas**, para o aparelho não repetir o que a conta
 * já tem. Sem playlists na conta, `null`: a página fica como a de quem não entrou.
 */
export function buildHomeAccount(owned: readonly OwnedItem[], t: TFunction): HomeAccount | null {
  if (owned.length === 0) return null;
  return {
    items: owned.slice(0, HOME_OWNED),
    total: owned.length,
    slugs: owned.map((item) => item.slug),
    labels: {
      ...ownedLabels(t),
      title: t("account.mine"),
      seeAll: t("home.seeAll"),
      thisDevice: t("home.thisDevice"),
    },
  };
}
