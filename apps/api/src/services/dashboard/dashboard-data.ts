import { prisma } from "../../lib/prisma.js";
import { nextSlot } from "../scheduling/post-slots.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const CRON_INTERVAL_MIN = 10;
/** Envios por página na lista "Enviados". */
export const SENDS_PAGE_SIZE = 20;

/** Página pedida na query (`?pagina=`): inteiro ≥ 1; qualquer outra coisa vira 1. */
export function parsePage(raw: unknown): number {
  const page = typeof raw === "string" ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(page) && page >= 1 ? page : 1;
}

/** Próximo horário múltiplo de 10 min (o cron roda em *\/10). */
export function nextCronTick(now: Date): Date {
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setMinutes(Math.floor(now.getMinutes() / CRON_INTERVAL_MIN) * CRON_INTERVAL_MIN + CRON_INTERVAL_MIN);
  return next;
}

export interface DashboardData {
  now: string;
  running: boolean;
  nextRunAt: string;
  lastRun: { startedAt: string; finishedAt: string | null; offers: number; sent: number; idle: Record<string, number> } | null;
  channels: {
    id: string;
    name: string;
    platform: string;
    target: string;
    active: boolean;
    niches: string[];
    minScore: number;
    dailyLimit: number | null;
    sentLast24h: number;
    failuresLast24h: number;
    lastSentAt: string | null;
    /** Só canais com agenda: ofertas esperando e o próximo horário ("HH:MM", Brasília). */
    queued: number | null;
    nextSlot: string | null;
  }[];
  sends: {
    sentAt: string;
    channelId: string | null;
    channelName: string;
    platform: string;
    title: string;
    price: string;
    originalPrice: string;
    discount: number;
    score: number;
    store: string;
    imageUrl: string | null;
    url: string;
  }[];
  sendsPage: { page: number; pageSize: number; total: number; pages: number };
  failures: { createdAt: string; channelId: string | null; channelName: string; title: string | null; error: string }[];
}

/** Tudo que o painel mostra, numa consulta só. `channelId` filtra envios e falhas; `page` pagina os envios. */
export async function loadDashboard(options: {
  running: boolean;
  channelId?: string | undefined;
  page?: number | undefined;
}): Promise<DashboardData> {
  const now = new Date();
  const since = new Date(now.getTime() - DAY_MS);
  const byChannel = options.channelId ? { channelId: options.channelId } : {};
  const totalSends = await prisma.sentOffer.count({ where: byChannel });
  const pages = Math.max(1, Math.ceil(totalSends / SENDS_PAGE_SIZE));
  const page = Math.min(options.page ?? 1, pages);

  const [lastRun, channels, sentCounts, failureCounts, lastSent, sends, failures, queued] = await Promise.all([
    prisma.jobRun.findFirst({ orderBy: { startedAt: "desc" } }),
    prisma.channel.findMany({ orderBy: { createdAt: "asc" }, include: { niches: { select: { slug: true } } } }),
    prisma.sentOffer.groupBy({ by: ["channelId"], where: { sentAt: { gte: since } }, _count: { _all: true } }),
    prisma.dispatchFailure.groupBy({ by: ["channelId"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.sentOffer.groupBy({ by: ["channelId"], _max: { sentAt: true } }),
    prisma.sentOffer.findMany({
      where: byChannel,
      orderBy: { sentAt: "desc" },
      skip: (page - 1) * SENDS_PAGE_SIZE,
      take: SENDS_PAGE_SIZE,
      include: { product: true, channel: { select: { name: true } } },
    }),
    prisma.dispatchFailure.findMany({
      where: byChannel,
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { product: { select: { title: true } } },
    }),
    prisma.queuedOffer.groupBy({ by: ["channelId"], _count: { _all: true } }),
  ]);

  const countOf = (rows: { channelId: string | null; _count: { _all: number } }[], id: string) =>
    rows.find((row) => row.channelId === id)?._count._all ?? 0;

  return {
    now: now.toISOString(),
    running: options.running,
    nextRunAt: nextCronTick(now).toISOString(),
    lastRun: lastRun
      ? {
          startedAt: lastRun.startedAt.toISOString(),
          finishedAt: lastRun.finishedAt?.toISOString() ?? null,
          offers: lastRun.offers,
          sent: lastRun.sent,
          idle: (lastRun.idle as Record<string, number> | null) ?? {},
        }
      : null,
    channels: channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      platform: channel.platform,
      target: channel.target,
      active: channel.active,
      niches: channel.niches.map((niche) => niche.slug),
      minScore: channel.minScore,
      dailyLimit: channel.dailyLimit,
      sentLast24h: countOf(sentCounts, channel.id),
      failuresLast24h: countOf(failureCounts, channel.id),
      lastSentAt: lastSent.find((row) => row.channelId === channel.id)?._max.sentAt?.toISOString() ?? null,
      queued: channel.postSlots.length ? (queued.find((row) => row.channelId === channel.id)?._count._all ?? 0) : null,
      nextSlot: nextSlot(channel.postSlots, now),
    })),
    sends: sends.map((send) => ({
      sentAt: send.sentAt.toISOString(),
      channelId: send.channelId,
      channelName: send.channel?.name ?? send.target,
      platform: send.platform,
      title: send.product.title,
      price: send.product.promotionalPrice.toString(),
      originalPrice: send.product.originalPrice.toString(),
      discount: Math.round(Number(send.product.discountPercent)),
      score: send.product.score,
      store: send.product.store,
      imageUrl: /^https:\/\//i.test(send.product.imageUrl ?? "") ? send.product.imageUrl : null,
      url: send.product.affiliateUrl,
    })),
    sendsPage: { page, pageSize: SENDS_PAGE_SIZE, total: totalSends, pages },
    failures: failures.map((failure) => ({
      createdAt: failure.createdAt.toISOString(),
      channelId: failure.channelId,
      channelName: failure.channelName,
      title: failure.product?.title ?? null,
      error: failure.error,
    })),
  };
}
