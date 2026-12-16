import type { Niche } from "../../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { compileTitleFilter, stripAccents, type KeywordSearch } from "../scraping/shared.js";
import { CATCH_ALL_SKIPS, CATCH_ALL_SLUG } from "./catalog.js";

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
        titleFilter = compileTitleFilter(niche.titleFilter);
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
 * Nichos cujo titleFilter casa com o título (sem acento). Toda oferta passa por aqui, além do nicho
 * da fonte/busca que a achou — assim o nicho "geral" (filtro ".") recebe tudo. Nicho sem
 * titleFilter não entra: senão receberia toda oferta de toda fonte.
 */
export function classifyNiches(title: string, niches: Pick<Niche, "slug" | "titleFilter">[]): string[] {
  const plainTitle = stripAccents(title);
  return niches
    .filter((niche) => {
      if (!niche.titleFilter) return false;
      try {
        return compileTitleFilter(niche.titleFilter).test(plainTitle);
      } catch {
        return false;
      }
    })
    .map((niche) => niche.slug);
}

/**
 * Nichos da oferta. Achada por um nicho (busca do geek, página "Livros" do Promobit): fica nele,
 * mais o "geral" se ativo (exceto o que o geek acha: livro tem canal próprio) — reclassificar
 * pelo título erraria ("Jogos Vorazes" não é games).
 * Achada por fonte sem nicho (Pechinchou): classificada pelo título em todos os nichos ativos.
 */
export function withTitleNiches(foundBy: string[], title: string, niches: Pick<Niche, "slug" | "titleFilter">[]): string[] {
  if (foundBy.length === 0) {
    const classified = classifyNiches(title, niches);
    // Livro que o filtro do geek reconheceu não vai para o geral, mesmo sem "livro" no título
    return classified.some((slug) => CATCH_ALL_SKIPS.includes(slug))
      ? classified.filter((slug) => slug !== CATCH_ALL_SLUG)
      : classified;
  }
  const skipsCatchAll = foundBy.some((slug) => CATCH_ALL_SKIPS.includes(slug));
  const catchAll = !skipsCatchAll && niches.some((niche) => niche.slug === CATCH_ALL_SLUG) ? [CATCH_ALL_SLUG] : [];
  return [...new Set([...foundBy, ...catchAll])];
}

/** Carrega os nichos ativos e já devolve as buscas — usado pelo job e pelos scripts manuais. */
export async function loadKeywordSearches(): Promise<KeywordSearch[]> {
  return buildKeywordSearches(await loadActiveNiches());
}
