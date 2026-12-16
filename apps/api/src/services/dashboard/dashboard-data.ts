import { prisma } from "../../lib/prisma.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const CRON_INTERVAL_MIN = 10;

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
  failures: { createdAt: string; channelId: string | null; channelName: string; title: string | null; error: string }[];
}

/** Tudo que o painel mostra, numa consulta só. `channelId` filtra envios e falhas. */
export async function loadDashboard(options: { running: boolean; channelId?: string | undefined }): Promise<DashboardData> {
  const now = new Date();
  const since = new Date(now.getTime() - DAY_MS);
  const byChannel = options.channelId ? { channelId: options.channelId } : {};

  const [lastRun, channels, sentCounts, failureCounts, lastSent, sends, failures] = await Promise.all([
    prisma.jobRun.findFirst({ orderBy: { startedAt: "desc" } }),
    prisma.channel.findMany({ orderBy: { createdAt: "asc" }, include: { niches: { select: { slug: true } } } }),
    prisma.sentOffer.groupBy({ by: ["channelId"], where: { sentAt: { gte: since } }, _count: { _all: true } }),
    prisma.dispatchFailure.groupBy({ by: ["channelId"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.sentOffer.groupBy({ by: ["channelId"], _max: { sentAt: true } }),
    prisma.sentOffer.findMany({
      where: byChannel,
      orderBy: { sentAt: "desc" },
      take: 80,
      include: { product: true, channel: { select: { name: true } } },
    }),
    prisma.dispatchFailure.findMany({
      where: byChannel,
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { product: { select: { title: true } } },
    }),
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
    failures: failures.map((failure) => ({
      createdAt: failure.createdAt.toISOString(),
      channelId: failure.channelId,
      channelName: failure.channelName,
      title: failure.product?.title ?? null,
      error: failure.error,
    })),
  };
}
