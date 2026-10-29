import { NETWORK } from "./api";
import type { Failure } from "./save-queue";
import type { T } from "./messages";

/** Falha que não é culpa do pedido (rede, 5xx, resposta que não é do app): vale tentar de novo. */
const isOutage = (failure: Failure) =>
  failure.code === NETWORK ||
  failure.status === 0 ||
  failure.status >= 500 ||
  failure.code === "INTERNAL";

/**
 * O texto para mostrar ao lado do campo ou da ação que o servidor recusou. As mensagens dele
 * (409 LOCKED, 422 do link, 400 de validação...) já dizem o motivo; as de infraestrutura não.
 */
export function errorMessage(failure: Failure, t: T): string {
  if (failure.status === 429 || failure.code === "RATE_LIMITED") return t("editor.errorLimit");
  // 502 daqui não é uma queda do app: é o YouTube ou o Spotify que não responderam, ou o vídeo que não existe.
  // A mensagem diz o que fazer ("tente de novo", "cole o link da faixa").
  if (failure.code === "LINK_UNREACHABLE" && failure.message !== "") return failure.message;
  if (isOutage(failure) || failure.message === "") return t("editor.error");
  return failure.message;
}

/** Depois destas recusas a tela pode estar desatualizada (faixa que travou, playlist removida): busca de novo. */
export const shouldRefresh = (failure: Failure): boolean =>
  failure.code === "LOCKED" || failure.code === "GONE" || failure.code === "NOT_FOUND";
