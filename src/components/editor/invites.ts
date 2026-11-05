import { MAX_INVITES, MAX_INVITES_PER_REQUEST } from "@/core/limits";
import type { MessageKey } from "@/i18n";
import type { EditorInvite, EditorView } from "@/server/views/editor";

// A tela de convites do editor (M9, T129; 12 · 8.7), sem React: o que se gera a partir do que a pessoa digitou, o que o
// servidor aceitaria e o que cada convite mostra.

/** A lista mostra os primeiros 20; o resto vem com “Mostrar todos” (12 · T129). */
export const VISIBLE_INVITES = 20;

/** Os nomes do campo “um por linha”: aparados, sem as linhas em branco, na ordem em que foram escritos. */
export function parseNames(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** O que o botão vai pedir: um convite por nome, ou só uma quantidade sem nome (com o campo de nomes vazio). */
export type GeneratePlan = { kind: "names"; labels: string[] } | { kind: "count"; count: number };

export function planGenerate(text: string, count: number): GeneratePlan {
  const labels = parseNames(text);
  return labels.length > 0 ? { kind: "names", labels } : { kind: "count", count };
}

/** Quantos convites o plano geraria. */
export const planSize = (plan: GeneratePlan): number =>
  plan.kind === "names" ? plan.labels.length : plan.count;

/** O corpo de `POST …/invites`. */
export const planBody = (plan: GeneratePlan): { labels: string[] } | { count: number } =>
  plan.kind === "names" ? { labels: plan.labels } : { count: plan.count };

/**
 * Por que o servidor recusaria este pedido (ou `null` se aceita): mais nomes que o limite de um pedido, uma quantidade
 * fora de 1 a 50, ou convites demais na playlist (o teto conta todos, de qualquer estado). A tela desliga o botão e
 * diz o motivo, em vez de mandar e receber 400 ou 409.
 */
export type GenerateIssue = "too-many-names" | "bad-count" | "over-limit";

export function generateIssue(plan: GeneratePlan, existing: number): GenerateIssue | null {
  if (plan.kind === "names" && plan.labels.length > MAX_INVITES_PER_REQUEST)
    return "too-many-names";
  if (
    plan.kind === "count" &&
    (!Number.isInteger(plan.count) || plan.count < 1 || plan.count > MAX_INVITES_PER_REQUEST)
  ) {
    return "bad-count";
  }
  if (existing + planSize(plan) > MAX_INVITES) return "over-limit";
  return null;
}

/** Quantos cabem ainda na playlist. */
export const roomLeft = (existing: number): number => Math.max(0, MAX_INVITES - existing);

/** O campo de quantidade, como texto digitado: um inteiro (o que não é número vira 0, que o plano recusa). */
export function parseCount(value: string): number {
  const n = Number(value.trim());
  return Number.isInteger(n) ? n : 0;
}

/** Os convites que a lista mostra. */
export function visibleInvites(
  items: readonly EditorInvite[],
  showAll: boolean,
): readonly EditorInvite[] {
  return showAll ? items : items.slice(0, VISIBLE_INVITES);
}

/** Quantos convites já foram abertos (revogados depois de abertos não contam: já não valem). */
export const openedCount = (items: readonly EditorInvite[]): number =>
  items.filter((item) => item.status === "claimed").length;

/** O estado de um convite, para escolher o texto. */
export type InviteStatusKind = "pending" | "revoked" | "opened-by" | "opened-at" | "opened";

/**
 * O estado como o criador o lê (R26-7): “Ainda não aberto”, “Aberto em 3/12 às 14:20”, “Aberto por Ana Souza em 3/12”,
 * “Revogado”. `opened` é o aberto sem data conhecida (antes de a tela hidratar, o formato da data ainda não existe).
 */
export function inviteStatusKind(item: EditorInvite, hasFormat: boolean): InviteStatusKind {
  if (item.status === "revoked") return "revoked";
  if (item.status === "pending") return "pending";
  if (!hasFormat || item.claimedAt === null) return "opened";
  return item.claimedBy?.kind === "account" && item.claimedBy.displayName !== ""
    ? "opened-by"
    : "opened-at";
}

/** Revogar vale para um convite que ainda vale (pendente ou aberto). */
export const canRevoke = (item: EditorInvite): boolean => item.status !== "revoked";
/** Reabrir só vale para um convite já aberto (R26-9). */
export const canReopen = (item: EditorInvite): boolean => item.status === "claimed";
/** O link só serve a um convite que vale: o revogado não mostra Copiar nem Enviar. */
export const hasLink = (item: EditorInvite): boolean => item.status !== "revoked";

/**
 * Mudar a audiência de uma playlist **que já está no ar** (publicada ou pausada) tira ou dá acesso a quem já tem o link,
 * então pede confirmação na própria página; num rascunho, vale na hora. Uma removida pela moderação nem mostra a seção.
 */
export const audienceChangeNeedsConfirm = (status: EditorView["playlist"]["status"]): boolean =>
  status === "published" || status === "paused";

/** Os textos da confirmação de passar para `to`: o que acontece e o botão que confirma. */
export function audienceConfirmKeys(to: "link" | "invite"): {
  text: MessageKey;
  action: MessageKey;
} {
  return to === "invite"
    ? { text: "editor.audienceToInviteConfirm", action: "editor.audienceToInviteAction" }
    : { text: "editor.audienceToLinkConfirm", action: "editor.audienceToLinkAction" };
}
