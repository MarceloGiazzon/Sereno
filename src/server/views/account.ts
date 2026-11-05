import type { AuthIdentity, Playlist, User } from "../db/schema";

// O que a tela Conta recebe (12 · seção 9.2). Montado campo a campo: **nunca** o objeto `User` inteiro (o hash da
// senha, a trava de login e os ids ficam no servidor).

export type AccountLocale = "pt-BR" | "es" | "en";

export type AccountView = {
  displayName: string;
  email: string | null;
  emailVerified: boolean;
  locale: AccountLocale;
  hasPassword: boolean;
  identities: Array<{ provider: "google" | "facebook"; email: string | null }>;
  /** Para a tela saber quais botões “Ligar” mostrar (as formas de entrar que a instância tem). */
  available: { password: boolean; google: boolean; facebook: boolean };
  /** Quantas playlists esta conta criou: a pergunta de “apagar a conta” diz o número (R26-6). */
  ownedPlaylists: number;
};

/**
 * Uma playlist da conta na lista “Minhas playlists” (12 · seção 9.2). O editor abre em `/e/<id>`. Só o que a lista
 * mostra: nada do conteúdo (faixas, bilhetes) nem o hash do token de edição. `slug` é um acréscimo ao plano: a página
 * inicial o usa para não repetir em “Neste aparelho” o que a conta já tem.
 */
export type OwnedItem = {
  id: string;
  slug: string;
  /** Vazio num rascunho sem título. */
  title: string;
  status: Playlist["status"];
  audience: Playlist["audience"];
  /** Só publicada ou pausada tem endereço público. */
  publicUrl: string | null;
  trackCount: number;
  updatedAt: string;
};

export function toOwnedItem(input: {
  playlist: Playlist;
  trackCount: number;
  baseUrl: string;
}): OwnedItem {
  const { playlist } = input;
  const hasPage = playlist.status === "published" || playlist.status === "paused";
  return {
    id: playlist.id,
    slug: playlist.slug,
    title: playlist.title,
    status: playlist.status,
    audience: playlist.audience,
    publicUrl: hasPage ? `${input.baseUrl}/p/${playlist.slug}` : null,
    trackCount: input.trackCount,
    updatedAt: playlist.updatedAt.toISOString(),
  };
}

/**
 * Uma playlist que a conta recebeu por convite, na lista “Recebidas” (12 · seção 9.2). **Nada das faixas**: só o que
 * identifica a playlist e quando o convite foi aberto. `creatorName` é o nome que quem criou deu a si mesmo.
 */
export type ReceivedItem = {
  slug: string;
  title: string;
  creatorName: string | null;
  status: "published" | "paused";
  claimedAt: string;
};

export function toReceivedItem(input: {
  playlist: Pick<Playlist, "slug" | "title" | "creatorName" | "status">;
  claimedAt: Date;
}): ReceivedItem {
  const { playlist } = input;
  return {
    slug: playlist.slug,
    title: playlist.title,
    creatorName: playlist.creatorName,
    // Só playlists no ar entram na lista (o repositório filtra); o rascunho e a removida nunca chegam aqui.
    status: playlist.status === "paused" ? "paused" : "published",
    claimedAt: input.claimedAt.toISOString(),
  };
}

const LOCALES: readonly string[] = ["pt-BR", "es", "en"];

export function toAccountView(input: {
  user: User;
  identities: readonly AuthIdentity[];
  available: AccountView["available"];
  ownedPlaylists: number;
}): AccountView {
  const { user } = input;
  return {
    displayName: user.displayName,
    email: user.email,
    emailVerified: user.emailVerifiedAt !== null,
    locale: LOCALES.includes(user.locale) ? (user.locale as AccountLocale) : "pt-BR",
    hasPassword: user.passwordHash !== null,
    identities: input.identities.map((identity) => ({
      provider: identity.provider,
      email: identity.email,
    })),
    // Só as três formas de entrar (a função `authMethods` também devolve `any`, que a tela não usa).
    available: {
      password: input.available.password,
      google: input.available.google,
      facebook: input.available.facebook,
    },
    ownedPlaylists: input.ownedPlaylists,
  };
}
