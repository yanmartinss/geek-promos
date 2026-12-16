import { config } from "./config.js";
import { prisma } from "./lib/prisma.js";
import { applyTags } from "./services/affiliate/tags.js";
import { dispatchOffer } from "./services/offer-dispatcher.js";

/**
 * `pnpm test-send [--niche <slug>] [--lowest]` — sem --niche, usa todos os nichos ativos (envia para
 * todos os canais deles). --lowest simula o selo "menor preço dos últimos 90 dias".
 */
function nicheArg(): string | null {
  const index = process.argv.indexOf("--niche");
  return index >= 0 ? (process.argv[index + 1] ?? null) : null;
}

async function main(): Promise<void> {
  const slug = nicheArg();
  const niches = await prisma.niche.findMany({
    where: slug ? { slug } : { active: true },
    select: { id: true, slug: true },
  });

  if (niches.length === 0) {
    throw new Error(slug ? `Nicho "${slug}" não encontrado` : "Nenhum nicho ativo — rode `pnpm db:seed`");
  }

  const externalId = `TEST-${Date.now()}`;
  const affiliateUrl = applyTags("https://www.mercadolivre.com.br/teste-promo/p/MLB0000000001", config.affiliate)?.url;
  if (!affiliateUrl) throw new Error("MATT_WORD/MATT_TOOL não configurados");

  const product = await prisma.product.create({
    data: {
      externalId,
      store: "MERCADO_LIVRE",
      title: "Livro de Teste - Promoção Mock",
      originalPrice: 499.9,
      promotionalPrice: 299.9,
      discountPercent: 40,
      imageUrl: "https://picsum.photos/seed/geek-promo/800/600",
      affiliateUrl,
      coupon: "HOJEVALEAPENA",
      paymentMethod: "no PIX",
      source: "test-send",
      score: 100,
      niches: { connect: niches.map(({ id }) => ({ id })) },
    },
    include: { niches: { select: { id: true, slug: true } } },
  });

  console.log(`Produto mockado criado: ${product.id} (${externalId}) nos nichos: ${niches.map((n) => n.slug).join(", ")}`);

  const { sent } = await dispatchOffer(product, { isLowestPrice: process.argv.includes("--lowest") });

  console.log(`${sent} envio(s). Registro mantido no banco para inspeção.`);
}

main()
  .catch((err: unknown) => {
    console.error("Falha no teste de envio:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
