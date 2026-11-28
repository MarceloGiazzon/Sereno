import { THEMES } from "@/core/themes";
import type { MessageKey } from "@/i18n";

/** Os textos que a página do servidor repassa ao editor (só as chaves de que ele precisa). */
export type Messages = Partial<Record<MessageKey, string>>;
export type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/**
 * As chaves que o editor usa: tudo de `editor.*`, a marca do cabeçalho, os rótulos de "Copiar" e as
 * unidades da antecedência do bilhete (`formatLead`) e os nomes dos temas (`ThemePicker`). Um
 * texto novo fora destas famílias precisa entrar aqui, senão o editor o mostra como a chave crua (o
 * teste `messages.test.ts` confere todos os `t("…")` dos componentes).
 */
export const EDITOR_MESSAGE_KEYS: readonly MessageKey[] = [
  "app.brand",
  "auth.account",
  "auth.signIn",
  "duration.hours",
  "duration.minutes",
  "duration.seconds",
  "open.copied",
  "open.copyFailed",
  // O código da instância ao duplicar depois das playlists grátis (T144): o mesmo texto de `/nova`.
  "nova.invite",
  "nova.inviteHint",
  "nova.errorInvite",
  ...THEMES.map((id) => `theme.${id}` as const),
];
export const isEditorMessage = (key: string): boolean =>
  key.startsWith("editor.") || (EDITOR_MESSAGE_KEYS as readonly string[]).includes(key);

/** `{nome}` vira o valor de `vars.nome` (mesma regra de `interpolate`, em `src/i18n`; este arquivo vai para o navegador). */
function fill(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : placeholder,
  );
}

/** Chave ausente aparece como a própria chave: erro visível, que não derruba a tela. */
export function makeT(messages: Messages): T {
  return (key, vars) => fill(messages[key] ?? key, vars);
}

/** O subconjunto do dicionário que o editor usa. Roda no servidor, na página. */
export function pickEditorMessages(dictionary: Record<string, string>): Messages {
  return Object.fromEntries(
    Object.entries(dictionary).filter(([key]) => isEditorMessage(key)),
  ) as Messages;
}
