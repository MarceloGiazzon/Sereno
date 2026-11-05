import type { AuthIdentity, User } from "../db/schema";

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
