import { DateTime, IANAZone } from "luxon";

export const DAY_SECONDS = 86_400;

export type CalendarMode = "fixed" | "per_listener";
export type TrackPhase = "locked" | "revealing" | "released";

export interface CalendarConfig {
  startDate: string; // "YYYY-MM-DD"
  releaseTime: string; // "HH:mm"
  timezone: string; // IANA
  mode: CalendarMode;
  dayLengthSeconds: number; // 86400 em produção; menor só com ALLOW_SHORT_DAYS
}

/** Instante da faixa 1. No modo presente, é o início do ouvinte. */
export function firstReleaseAt(cfg: CalendarConfig, listenerStartedAt?: Date): Date {
  if (cfg.mode === "per_listener") {
    if (!listenerStartedAt) throw new Error("per_listener exige listenerStartedAt");
    return listenerStartedAt;
  }
  const dt = DateTime.fromISO(`${cfg.startDate}T${cfg.releaseTime}`, { zone: cfg.timezone });
  if (!dt.isValid) throw new Error(`calendário inválido: ${dt.invalidReason ?? "?"}`);
  return dt.toJSDate();
}

/** Instante de liberação da faixa `position` (1-based). */
export function releaseAt(cfg: CalendarConfig, position: number, listenerStartedAt?: Date): Date {
  if (!Number.isInteger(position) || position < 1) throw new RangeError("position deve ser >= 1");
  if (cfg.mode === "fixed" && cfg.dayLengthSeconds === DAY_SECONDS) {
    // Monta o horário de parede de cada dia a partir da data de início, sem partir do instante da
    // faixa 1: se o dia de início cai na hora que não existe (a lacuna do horário de verão), só aquele
    // dia é empurrado, e os seguintes voltam à hora pedida (M8, T108).
    const first = firstReleaseAt(cfg); // também valida a data, a hora e o fuso
    const [hour = 0, minute = 0] = cfg.releaseTime.split(":").map(Number);
    if (position === 1) return first;
    return DateTime.fromISO(cfg.startDate, { zone: cfg.timezone })
      .plus({ days: position - 1 })
      .set({ hour, minute })
      .toJSDate();
  }
  const first = firstReleaseAt(cfg, listenerStartedAt);
  if (cfg.dayLengthSeconds !== DAY_SECONDS) {
    return new Date(first.getTime() + (position - 1) * cfg.dayLengthSeconds * 1000);
  }
  // Modo presente: soma dias a partir do instante do ouvinte, no fuso da playlist (mantém o horário
  // de parede apesar do horário de verão).
  return DateTime.fromJSDate(first, { zone: cfg.timezone })
    .plus({ days: position - 1 })
    .toJSDate();
}

export function revealWindowMs(cfg: Pick<CalendarConfig, "dayLengthSeconds">): number {
  return Math.min(cfg.dayLengthSeconds, DAY_SECONDS) * 1000;
}

export function revealStartAt(
  cfg: CalendarConfig,
  position: number,
  listenerStartedAt?: Date,
): Date {
  return new Date(releaseAt(cfg, position, listenerStartedAt).getTime() - revealWindowMs(cfg));
}

/** Em que ponto da janela de revelação a prévia do criador para (60%: o bilhete já meio arrumado). */
export const PREVIEW_REVEAL_FRACTION = 0.6;

/**
 * O instante que a prévia mostra para o "dia N": a faixa N está em revelação, 60% da janela adiante,
 * e as anteriores já chegaram. Para o dia 1, nada chegou ainda.
 */
export function previewAt(cfg: CalendarConfig, position: number, listenerStartedAt?: Date): Date {
  const start = revealStartAt(cfg, position, listenerStartedAt);
  return new Date(start.getTime() + revealWindowMs(cfg) * PREVIEW_REVEAL_FRACTION);
}

export function phaseAt(now: Date, revealStart: Date, release: Date): TrackPhase {
  if (now.getTime() >= release.getTime()) return "released";
  if (now.getTime() >= revealStart.getTime()) return "revealing";
  return "locked";
}

export interface TimelineEntry {
  position: number;
  releaseAt: Date;
  revealStartAt: Date;
  phase: TrackPhase;
}

export function timeline(
  cfg: CalendarConfig,
  trackCount: number,
  now: Date,
  listenerStartedAt?: Date,
): TimelineEntry[] {
  return Array.from({ length: trackCount }, (_, i) => {
    const position = i + 1;
    const rel = releaseAt(cfg, position, listenerStartedAt);
    const rev = new Date(rel.getTime() - revealWindowMs(cfg));
    return { position, releaseAt: rel, revealStartAt: rev, phase: phaseAt(now, rev, rel) };
  });
}

/**
 * O primeiro instante depois de `now` em que uma faixa desta linha do tempo é liberada (a faixa que
 * chega exatamente em `now` já está liberada). `null` se não resta nenhuma. É o que diz a um
 * agendador quando acordar para avisar, sem precisar espiar de tempos em tempos.
 */
export function nextReleaseAfter(entries: readonly TimelineEntry[], now: Date): Date | null {
  let next: Date | null = null;
  for (const entry of entries) {
    if (entry.releaseAt.getTime() > now.getTime() && (!next || entry.releaseAt < next)) {
      next = entry.releaseAt;
    }
  }
  return next;
}

/** Última posição liberada (0 se nenhuma). */
export function releasedCount(entries: TimelineEntry[]): number {
  return entries.filter((e) => e.phase === "released").length;
}

/**
 * Modo presente: a posição mais avançada já liberada para algum ouvinte.
 * Usada para travar a edição de faixas que alguém já recebeu.
 */
export function maxReachedPosition(
  cfg: CalendarConfig,
  trackCount: number,
  now: Date,
  listenerStarts: Date[],
): number {
  if (cfg.mode === "fixed") return releasedCount(timeline(cfg, trackCount, now));
  let max = 0;
  for (const start of listenerStarts) {
    max = Math.max(max, releasedCount(timeline(cfg, trackCount, now, start)));
  }
  return max;
}

/**
 * A posição mais avançada cuja revelação já começou para alguém: no calendário fixo, para a
 * playlist; no modo presente, para o ouvinte mais adiantado. Daí em diante o bilhete já foi visto
 * embaralhado e não pode mais mudar (D-021).
 */
export function maxRevealStartedPosition(
  cfg: CalendarConfig,
  trackCount: number,
  now: Date,
  listenerStarts: Date[],
): number {
  const started = (entries: TimelineEntry[]) =>
    entries.filter((entry) => entry.phase !== "locked").length;
  if (cfg.mode === "fixed") return started(timeline(cfg, trackCount, now));
  let max = 0;
  for (const start of listenerStarts) {
    max = Math.max(max, started(timeline(cfg, trackCount, now, start)));
  }
  return max;
}

/**
 * Os campos do calendário podem mudar? (Ver regras em 01-escopo.) No calendário fixo, só enquanto
 * nenhuma revelação começou: o bilhete da faixa 1 começa a se revelar uma janela (24 h, ou o dia curto)
 * antes da liberação, e adiar a data com ela já em revelação destravaria o bilhete (M8, T100, R-24).
 * No modo presente, só enquanto não há ouvinte.
 */
export function calendarEditable(
  status: "draft" | "published" | "paused" | "removed",
  cfg: CalendarConfig,
  trackCount: number,
  now: Date,
  listenerCount: number,
): boolean {
  if (status === "draft") return true;
  // T126: `paused` trava como `published` (D7), porque quem já ouviu viu as faixas. Cai neste caminho.
  if (cfg.mode === "per_listener") return listenerCount === 0;
  return trackCount === 0 || maxRevealStartedPosition(cfg, trackCount, now, []) === 0;
}

/**
 * Dia que existe no calendário (o `date` do Postgres recusa 2026-02-31) e dentro de um intervalo que
 * ele e o Luxon aceitam: o Postgres não tem o ano 0, então `0000-01-01` passava aqui e dava 500 (M8, T106).
 */
export function isRealDate(value: string): boolean {
  const date = DateTime.fromISO(value, { zone: "utc" });
  return date.isValid && date.year >= 2000 && date.year <= 2999;
}

/**
 * Só nomes IANA ("America/Sao_Paulo", "UTC"). O `setZone` do Luxon também aceita
 * "local", "system" e "default" (dependem da máquina) e "UTC+3", que não são IANA.
 */
export function isValidTimezone(tz: string): boolean {
  return /^[A-Za-z]/.test(tz) && IANAZone.isValidZone(tz);
}
