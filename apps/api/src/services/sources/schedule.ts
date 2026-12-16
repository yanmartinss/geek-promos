import type { SourceType } from "../../../generated/prisma/client.js";

/** Cada página do Promobit/Pechinchou é lida no máximo a cada 30 min… */
export const WEB_SOURCE_INTERVAL_MS = 30 * 60 * 1000;
/** …e no máximo 5 por rodada (as mais atrasadas primeiro), para o Promobit não bloquear. */
export const WEB_SOURCES_PER_ROUND = 5;

/**
 * Escolhe as fontes desta rodada. Canais do Telegram (um acesso só, com cursor) rodam sempre;
 * páginas de site revezam: as nunca lidas primeiro, depois as lidas há mais tempo.
 */
export function pickSourcesForRound<T extends { type: SourceType; lastRunAt: Date | null }>(sources: T[], now: Date): T[] {
  const due = sources
    .filter((source) => source.type !== "TELEGRAM")
    .filter((source) => !source.lastRunAt || now.getTime() - source.lastRunAt.getTime() >= WEB_SOURCE_INTERVAL_MS)
    .sort((a, b) => (a.lastRunAt?.getTime() ?? 0) - (b.lastRunAt?.getTime() ?? 0))
    .slice(0, WEB_SOURCES_PER_ROUND);

  return sources.filter((source) => source.type === "TELEGRAM" || due.includes(source));
}
