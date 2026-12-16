import type { Niche } from "../../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { KeywordSearch } from "../scraping/shared.js";

export async function loadActiveNiches(): Promise<Niche[]> {
  return prisma.niche.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } });
}

type NicheSearchInput = Pick<Niche, "slug" | "keywords" | "titleFilter">;

/**
 * Achata as palavras-chave de todos os nichos numa única lista de buscas. Nicho com regex
 * inválida é ignorado (com aviso) em vez de deixar passar qualquer título.
 */
export function buildKeywordSearches(niches: NicheSearchInput[]): KeywordSearch[] {
  const searches: KeywordSearch[] = [];

  for (const niche of niches) {
    let titleFilter: RegExp | null = null;
    if (niche.titleFilter) {
      try {
        titleFilter = new RegExp(niche.titleFilter, "i");
      } catch (error) {
        console.warn(`⚠️  Nicho "${niche.slug}" com titleFilter inválido, ignorando o nicho:`, error);
        continue;
      }
    }

    for (const keyword of niche.keywords) {
      const trimmed = keyword.trim();
      if (trimmed) searches.push({ keyword: trimmed, nicheSlug: niche.slug, titleFilter });
    }
  }

  return searches;
}

/**
 * Nichos cujo titleFilter casa com o título — para ofertas de fontes sem nicho fixo.
 * Nicho sem titleFilter não entra: senão receberia toda oferta de toda fonte.
 */
export function classifyNiches(title: string, niches: Pick<Niche, "slug" | "titleFilter">[]): string[] {
  return niches
    .filter((niche) => {
      if (!niche.titleFilter) return false;
      try {
        return new RegExp(niche.titleFilter, "i").test(title);
      } catch {
        return false;
      }
    })
    .map((niche) => niche.slug);
}

/** Carrega os nichos ativos e já devolve as buscas — usado pelo job e pelos scripts manuais. */
export async function loadKeywordSearches(): Promise<KeywordSearch[]> {
  return buildKeywordSearches(await loadActiveNiches());
}
