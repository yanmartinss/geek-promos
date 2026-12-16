/**
 * `pnpm db:seed` (ou `npx prisma db seed`) — idempotente: cria o que falta e nunca sobrescreve
 * nichos/canais já existentes, então edições feitas direto no banco são preservadas.
 */
import type { Platform, SourceType } from "../../generated/prisma/client.js";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { CATCH_ALL_FILTER, CATCH_ALL_SLUG, NICHE_CATALOG, wordsToTitleFilter } from "../services/niches/catalog.js";

interface NicheSeed {
  slug: string;
  name: string;
  keywords: string[];
  titleFilter: string | null;
  active: boolean;
}

const NICHES: NicheSeed[] = [
  {
    slug: "geek",
    name: "Livros & Geek",
    keywords: config.seedDefaults.keywords,
    titleFilter: config.seedDefaults.titleFilter,
    active: true,
  },
  // "Ofertas do dia": casa com qualquer título, de qualquer fonte.
  {
    slug: CATCH_ALL_SLUG,
    name: "Geral (todas as ofertas)",
    keywords: [],
    titleFilter: CATCH_ALL_FILTER,
    active: true,
  },
  // Catálogo de nichos: ativos, mas sem canal só guardam as ofertas (histórico de preço) e as
  // páginas deles no Promobit ficam paradas. Para "ligar" um nicho, crie o canal:
  // pnpm channels add --platform TELEGRAM --target <chat_id> --niche pet --bot-token <token>
  // Poucas palavras-chave (só tech/celulares): cada busca alonga a rodada e o ML bloqueia buscas demais.
  ...NICHE_CATALOG.map((niche) => ({
    slug: niche.slug,
    name: niche.name,
    keywords: niche.keywords ?? [],
    titleFilter: wordsToTitleFilter(niche.words, niche.exclude),
    active: true,
  })),
];

interface SourceSeed {
  name: string;
  type: SourceType;
  url: string;
  /** null = sem nicho fixo: cada oferta é classificada pelo titleFilter dos nichos ativos. */
  nicheSlug: string | null;
}

const promobit = (slug: string) => `https://www.promobit.com.br/promocoes/${slug}/`;

/**
 * Fontes externas. Uma fonte ligada a um nicho desativado fica parada até o nicho ser ativado.
 * Canais do Telegram: qualquer canal público de ofertas (t.me/<nome>) — adicione os seus com
 * INSERT INTO sources (id, name, type, url, "nicheId") ou estendendo esta lista.
 */
const SOURCES: SourceSeed[] = [
  { name: "Promobit · Livros e eReaders", type: "PROMOBIT", url: promobit("livros-ebooks-e-ereaders"), nicheSlug: "geek" },
  { name: "Promobit · Brinquedos e Hobbies", type: "PROMOBIT", url: promobit("brinquedos-e-hobbies"), nicheSlug: null },
  { name: "Pechinchou · Ofertas do Dia", type: "PECHINCHOU", url: "https://www.pechinchou.com.br/", nicheSlug: null },
  { name: "Telegram · Ofertas de Computador", type: "TELEGRAM", url: "promobit", nicheSlug: "tech" },
  // Páginas do Promobit de cada nicho do catálogo (só rodam quando o nicho tem canal)
  ...NICHE_CATALOG.flatMap((niche) =>
    niche.promobit.map((page) => ({
      name: `Promobit · ${page.name}`,
      type: "PROMOBIT" as const,
      url: promobit(page.slug),
      nicheSlug: niche.slug,
    })),
  ),
];

async function seedSources(): Promise<void> {
  for (const source of SOURCES) {
    const existing = await prisma.source.findUnique({ where: { type_url: { type: source.type, url: source.url } } });
    if (existing) {
      console.log(`• Fonte "${source.name}" já existe — mantida como está.`);
      continue;
    }
    await prisma.source.create({
      data: {
        name: source.name,
        type: source.type,
        url: source.url,
        ...(source.nicheSlug ? { niche: { connect: { slug: source.nicheSlug } } } : {}),
      },
    });
    console.log(`✅ Fonte "${source.name}" criada${source.nicheSlug ? ` no nicho "${source.nicheSlug}"` : " (sem nicho fixo)"}.`);
  }
}

async function seedNiches(): Promise<void> {
  for (const niche of NICHES) {
    const existing = await prisma.niche.findUnique({ where: { slug: niche.slug } });
    if (existing) {
      console.log(`• Nicho "${niche.slug}" já existe — mantido como está.`);
      continue;
    }
    await prisma.niche.create({ data: niche });
    console.log(`✅ Nicho "${niche.slug}" criado (${niche.active ? "ativo" : "desativado"}).`);
  }
}

async function seedChannel(platform: Platform, target: string | null, name: string, nicheSlug: string): Promise<void> {
  if (!target) {
    console.log(`• Sem destino de ${platform} no .env — canal não criado.`);
    return;
  }

  let channel = await prisma.channel.findUnique({ where: { platform_target: { platform, target } } });
  if (channel) {
    console.log(`• Canal ${platform} ${target} já existe — mantido como está.`);
  } else {
    channel = await prisma.channel.create({
      data: { name, platform, target, niches: { connect: { slug: nicheSlug } } },
    });
    console.log(`✅ Canal "${name}" (${platform} ${target}) criado no nicho "${nicheSlug}".`);
  }

  // Liga o histórico de envios de antes da tabela de canais, pra dedup continuar valendo.
  const { count } = await prisma.sentOffer.updateMany({
    where: { channelId: null, platform, target },
    data: { channelId: channel.id },
  });
  if (count > 0) console.log(`   ↳ ${count} envio(s) antigo(s) associado(s) ao canal.`);
}

async function main(): Promise<void> {
  await seedNiches();
  await seedSources();
  await seedChannel("TELEGRAM", config.seedDefaults.telegramChatId, "Telegram principal", "geek");
  await seedChannel("WHATSAPP", config.seedDefaults.whatsappId, "WhatsApp principal", "geek");
}

main()
  .catch((err: unknown) => {
    console.error("❌ Falha no seed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
