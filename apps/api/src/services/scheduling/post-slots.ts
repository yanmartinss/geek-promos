/**
 * Horários de postagem dos canais com agenda (Channel.postSlots, "HH:MM" no horário de Brasília).
 * Funções puras: quem chama passa o "agora".
 */

export const SCHEDULE_TIME_ZONE = "America/Sao_Paulo";

/**
 * Até quantos minutos depois do horário ainda vale postar: cobre tick do cron perdido, bot
 * reiniciando e fila vazia no minuto exato (a oferta pode chegar na rodada seguinte).
 */
export const SLOT_GRACE_MINUTES = 20;

/**
 * Horários de pico no X no Brasil: manhã (trajeto), almoço e principalmente a noite (18h–23h).
 * 15 horários = o dailyLimit de 15 dos canais do X.
 */
export const PEAK_SLOTS = [
  "07:30", "08:30", "10:00", "11:30", "12:15", "13:00", "14:30", "17:00",
  "18:00", "19:00", "20:00", "20:45", "21:30", "22:15", "23:00",
];

/**
 * Faixas de pico ("HH:MM"–"HH:MM") onde dá para recuperar posts atrasados (bot desligado de manhã,
 * fila vazia num horário…): manhã, almoço e noite.
 */
export const PEAK_WINDOWS: [string, string][] = [
  ["07:00", "09:30"],
  ["11:30", "14:00"],
  ["17:30", "23:30"],
];

/** Intervalo mínimo entre dois posts de recuperação. */
export const CATCH_UP_GAP_MINUTES = 15;

/** "HH:MM" → minutos desde meia-noite; null se inválido. */
export function parseSlot(slot: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(slot.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function formatSlot(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

/** Os horários de pico deslocados em `offsetMinutes` — cada página do X posta num minuto diferente. */
export function peakSlots(offsetMinutes = 0): string[] {
  return PEAK_SLOTS.map((slot) => formatSlot(parseSlot(slot)! + offsetMinutes));
}

/** Minutos desde a meia-noite de `now` no fuso da agenda. */
export function localMinutes(now: Date, timeZone = SCHEDULE_TIME_ZONE): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/**
 * O horário que está valendo agora: o mais recente que já passou há no máximo `grace` minutos.
 * Devolve o instante exato dele (para checar se já saiu post desde então), ou null.
 */
export function dueSlot(slots: string[], now: Date, grace = SLOT_GRACE_MINUTES): Date | null {
  const current = localMinutes(now);
  let best: number | null = null;
  for (const slot of slots) {
    const minutes = parseSlot(slot);
    if (minutes === null || minutes > current || current - minutes > grace) continue;
    if (best === null || minutes > best) best = minutes;
  }
  if (best === null) return null;

  const slotTime = new Date(now);
  slotTime.setSeconds(0, 0);
  return new Date(slotTime.getTime() - (current - best) * 60_000);
}

/** Próximo horário depois de `now` ("HH:MM"), para logs e painel; null sem horários. */
export function nextSlot(slots: string[], now: Date): string | null {
  const current = localMinutes(now);
  const sorted = slots.map(parseSlot).filter((m): m is number => m !== null).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  return formatSlot(sorted.find((m) => m > current) ?? sorted[0]!);
}

/** Meia-noite de hoje (fuso da agenda) — início da contagem dos posts do dia. */
export function startOfLocalDay(now: Date): Date {
  const start = new Date(now);
  start.setSeconds(0, 0);
  return new Date(start.getTime() - localMinutes(now) * 60_000);
}

export function inPeakWindow(now: Date, windows = PEAK_WINDOWS): boolean {
  const current = localMinutes(now);
  return windows.some(([from, to]) => current >= parseSlot(from)! && current <= parseSlot(to)!);
}

export type PostDecision = "slot" | "catch-up" | null;

/**
 * Se o canal deve postar agora. A meta é um post por horário no dia: quantos horários já passaram
 * hoje menos quantos posts já saíram hoje = posts devidos. Com algo devido, posta no horário (até
 * SLOT_GRACE_MINUTES depois) ou, fora dele, recupera nas faixas de pico com CATCH_UP_GAP_MINUTES de
 * intervalo — o dia nunca passa do número de horários.
 */
export function postDecision(input: {
  slots: string[];
  now: Date;
  postsToday: number;
  lastPostAt: Date | null;
}): PostDecision {
  const { slots, now, postsToday, lastPostAt } = input;
  const current = localMinutes(now);
  const passed = slots.map(parseSlot).filter((m): m is number => m !== null && m <= current).length;
  if (passed - postsToday <= 0) return null;

  const slot = dueSlot(slots, now);
  if (slot && (!lastPostAt || lastPostAt < slot)) return "slot";

  const gapOk = !lastPostAt || now.getTime() - lastPostAt.getTime() >= CATCH_UP_GAP_MINUTES * 60_000;
  return gapOk && inPeakWindow(now) ? "catch-up" : null;
}
