import type { Niche } from "../../../generated/prisma/client.js";
import { config } from "../../config.js";
import { prisma } from "../../lib/prisma.js";
import { toAffiliateLink } from "../affiliate/index.js";
import { classifyNiches } from "../niches/niche-repository.js";
import type { ScrapedOffer } from "../scraping/shared.js";
import { collectSource, findProductImage, SourceError } from "./collectors.js";
import { normalizeOffer } from "./normalize-offer.js";

/** Item já processado (aceito ou descartado) não é reprocessado por 12h — cada um pode custar vários acessos. */
const SEEN_TTL_MS = 12 * 60 * 60 * 1000;
const seen = new Map<string, number>();

function isSeen(sourceKey: string): boolean {
  const expiresAt = seen.get(sourceKey);
  if (expiresAt === undefined) return false;
  if (expiresAt < Date.now()) {
    seen.delete(sourceKey);
    return false;
  }
  return true;
}

function markSeen(sourceKey: string): void {
  seen.set(sourceKey, Date.now() + SEEN_TTL_MS);
}

function summarizeReasons(reasons: string[]): string {
  const counts = new Map<string, number>();
  for (const reason of reasons) {
    // "Desconto 12% (mínimo 20%)" e "Desconto 5% (...)" contam juntos
    const key = reason.replace(/\d+%/g, "N%").replace(/\(.*\)$/, "").trim();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => `${count}× ${reason}`)
    .join(", ");
}

/**
 * Lê as fontes ativas (Promobit, Pechinchou, canais do Telegram), passa cada oferta pelo motor de
 * afiliado e devolve só as que saem com a SUA tag, já com os nichos. Uma fonte com erro não para as outras.
 */
export async function collectFromSources(activeNiches: Niche[]): Promise<ScrapedOffer[]> {
  const sources = await prisma.source.findMany({
    where: { active: true, OR: [{ nicheId: null }, { niche: { active: true } }] },
    include: { niche: true },
    orderBy: { createdAt: "asc" },
  });

  const offers: ScrapedOffer[] = [];
  const minDiscountPercent = config.offer.minDiscountPercent;

  for (const source of sources) {
    try {
      const result = await collectSource(source, { isSeen, minDiscountPercent });
      const rejected: string[] = [];
      let accepted = 0;

      for (const raw of result.offers) {
        const normalized = await normalizeOffer(raw, { toAffiliateLink, findProductImage, minDiscountPercent });
        markSeen(raw.sourceKey);

        if (!normalized.ok) {
          rejected.push(normalized.reason);
          continue;
        }

        const nicheSlugs = source.niche ? [source.niche.slug] : classifyNiches(normalized.offer.title, activeNiches);
        if (nicheSlugs.length === 0) {
          rejected.push("Fora de todos os nichos");
          continue;
        }

        offers.push({ ...normalized.offer, source: `${source.type.toLowerCase()}:${source.name}`, nicheSlugs });
        accepted++;
      }

      await prisma.source.update({
        where: { id: source.id },
        data: { lastRunAt: new Date(), ...(result.lastPostId !== undefined ? { lastPostId: result.lastPostId } : {}) },
      });

      console.log(
        `📥 [${source.name}] ${result.offers.length} nova(s), ${accepted} aceita(s)` +
          (rejected.length ? ` — descartadas: ${summarizeReasons(rejected)}` : "") +
          (result.warning ? ` ⚠️  ${result.warning}` : ""),
      );
    } catch (error) {
      const message = error instanceof SourceError ? error.message : error;
      console.error(`❌ [${source.name}] Falha ao ler a fonte:`, message);
    }
  }

  return offers;
}
