import { DAY_SECONDS } from "@/core/calendar";
import type { Translate } from "@/i18n";
import type { PublicPlaylist } from "@/server/views/listener";

const DAY_MS = DAY_SECONDS * 1000;

/** Datas e horas da página do ouvinte, sempre no fuso da playlist (06, "i18n"). */
export interface ListenerFormat {
  /** "8:00" */
  time(iso: string): string;
  /** "7 de dez." */
  date(iso: string): string;
  /** "seg., 7 de dez." */
  weekdayDate(iso: string): string;
  /** A data local de `iso` é o dia seguinte à data local de agora (a do servidor). */
  isTomorrow(iso: string): boolean;
  /** Milissegundos de agora (a do servidor) até `iso`; negativo se já passou. */
  msUntil(iso: string): number;
}

/** `2026-12-07` no fuso dado; `en-US` só para ler as partes, a ordem sai de `formatToParts`. */
function localDay(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** `2026-12-31` → `2027-01-01`, pelo calendário (sem depender de fuso nem de horário de verão). */
export function nextDay(ymd: string): string {
  const [y = 0, m = 1, d = 1] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** `nowIso` é o `serverNow` da view: o cliente nunca decide que dia é hoje. */
export function createListenerFormat(
  locale: string,
  timeZone: string,
  nowIso: string,
): ListenerFormat {
  const time = new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" });
  const date = new Intl.DateTimeFormat(locale, { timeZone, day: "numeric", month: "short" });
  const weekdayDate = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const now = new Date(nowIso);
  const tomorrow = nextDay(localDay(now, timeZone));

  return {
    time: (iso) => time.format(new Date(iso)),
    date: (iso) => date.format(new Date(iso)),
    weekdayDate: (iso) => weekdayDate.format(new Date(iso)),
    isTomorrow: (iso) => localDay(new Date(iso), timeZone) === tomorrow,
    msUntil: (iso) => Date.parse(iso) - now.getTime(),
  };
}

/**
 * Rótulo "Hoje" ou "Última faixa" da faixa liberada mais recente (06, "Estados da página").
 * Havendo próxima faixa, ela ainda não chegou e portanto faz menos de um dia que esta chegou.
 * Sem próxima (playlist completa), vale o intervalo entre as duas últimas liberações, ou um dia
 * se só há uma faixa. `releaseAts` são todas as liberações em ordem de posição.
 */
export function isLatestToday(releaseAts: string[], index: number, nowIso: string): boolean {
  if (index + 1 < releaseAts.length) return true;
  const latest = Date.parse(releaseAts[index]!);
  const spacing = index > 0 ? latest - Date.parse(releaseAts[index - 1]!) : DAY_MS;
  return Date.parse(nowIso) - latest < spacing;
}

/**
 * A pessoa já passou da primeira visita? Então a descrição sai do cabeçalho e a faixa do dia sobe
 * (T83). Decidido no servidor com o que a view já tem: no modo presente, o cartão "Começar" já foi
 * a primeira visita; no calendário fixo, duas faixas liberadas bastam. Sem `localStorage`, que faria
 * a página saltar depois de aparecer, e sem cookie novo.
 */
export function introSeen(
  playlist: Pick<PublicPlaylist, "calendarMode" | "releasedCount">,
): boolean {
  return playlist.calendarMode === "per_listener" || playlist.releasedCount >= 2;
}

/**
 * "Amanhã · faixa N" só se faltar menos de 24 h e a data local for o dia seguinte;
 * senão "Próxima · faixa N".
 */
export function isTomorrowLabel(fmt: ListenerFormat, releaseAtIso: string): boolean {
  return fmt.msUntil(releaseAtIso) < DAY_MS && fmt.isTomorrow(releaseAtIso);
}

/** `es` → `ES`, `pt-BR` → `PT`: o código da língua de uma letra, para o rótulo da aba. */
export function langLabel(lang: string): string {
  return (lang.split("-")[0] ?? lang).toUpperCase();
}

/**
 * Com quanta antecedência o bilhete aparece: "24 h" num dia de verdade, "5 min" num dia curto de
 * demonstração. Horas ou minutos só quando são exatos; senão, segundos. Sai do dicionário, e não do
 * `Intl`, porque o editor o mostra antes da hidratação e o texto tem de ser o mesmo no Node e no navegador.
 */
export function formatLead(ms: number, t: Translate): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds > 0 && seconds % 3600 === 0) return t("duration.hours", { n: seconds / 3600 });
  if (seconds > 0 && seconds % 60 === 0) return t("duration.minutes", { n: seconds / 60 });
  return t("duration.seconds", { n: seconds });
}
