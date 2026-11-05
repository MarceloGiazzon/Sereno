// Limites de conteúdo (01-escopo-e-decisoes.md). Use estas constantes tanto nos esquemas Zod
// quanto nos `maxLength` da interface, para o servidor e a tela nunca divergirem.

/** Título da playlist: 1 a 80 (vazio só em rascunho). */
export const MAX_PLAYLIST_TITLE = 80;
/** Descrição da playlist: 0 a 300. */
export const MAX_DESCRIPTION = 300;
/** Nome de quem cria: 0 a 40. */
export const MAX_CREATOR_NAME = 40;
/** Faixas por playlist: 1 a 60. */
export const MAX_TRACKS = 60;
/** Bilhete: 0 a 600. */
export const MAX_NOTE = 600;
/** Epílogo, o bilhete sem música do dia N+1 (T76): 0 a 600. */
export const MAX_EPILOGUE = 600;
/** Título da faixa: 0 a 120. */
export const MAX_TRACK_TITLE = 120;
/** Artista da faixa: 0 a 120. */
export const MAX_TRACK_ARTIST = 120;
/** Letra, tradução ou cifra: 0 a 10.000 cada. */
export const MAX_TRACK_TEXT = 10_000;
/** URL colada: até 500. */
export const MAX_URL = 500;
/** Detalhes de uma denúncia: 0 a 500. */
export const MAX_REPORT_DETAILS = 500;

/** "Para quem" de um convite (M9): 0 a 60, depois de aparado. */
export const MAX_INVITE_LABEL = 60;
/** Convites por playlist, de qualquer estado (R26-8). */
export const MAX_INVITES = 200;
/** Convites gerados de uma vez (R26-8). */
export const MAX_INVITES_PER_REQUEST = 50;

/** Resposta de quem ouve a um bilhete (T78): 1 a 600, o mesmo tamanho do bilhete. */
export const MAX_REPLY = 600;

/** Motivos de denúncia. São os valores do enum `report_reason` do banco (um teste confere). */
export const REPORT_REASONS = ["copyright", "offensive", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/**
 * O Postgres não guarda o caractere nulo (U+0000) em texto: o INSERT falha com o erro 22021 e
 * a pessoa veria um erro interno. Todo texto digitado passa por aqui antes de ir ao banco.
 */
export const containsNul = (value: string) => value.includes(String.fromCharCode(0));
