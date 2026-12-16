import { prisma } from "./lib/prisma.js";
import { dispatchOffer } from "./services/offer-dispatcher.js";

/** `pnpm test-send [--niche <slug>]` — sem --niche, usa todos os nichos ativos (envia para todos os canais deles). */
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

  const product = await prisma.product.create({
    data: {
      externalId,
      store: "MERCADO_LIVRE",
      title: "Livro de Teste - Promoção Mock",
      originalPrice: 499.9,
      promotionalPrice: 299.9,
      discountPercent: 40,
      imageUrl: "https://picsum.photos/seed/geek-promo/800/600",
      affiliateUrl: "https://mercadolivre.com.br/teste-promo",
      coupon: "HOJEVALEAPENA",
      paymentMethod: "no PIX",
      source: "test-send",
      niches: { connect: niches.map(({ id }) => ({ id })) },
    },
    include: { niches: { select: { id: true } } },
  });

  console.log(`Produto mockado criado: ${product.id} (${externalId}) nos nichos: ${niches.map((n) => n.slug).join(", ")}`);

  const sent = await dispatchOffer(product);

  console.log(`${sent} envio(s). Registro mantido no banco para inspeção.`);
}

main()
  .catch((err: unknown) => {
    console.error("Falha no teste de envio:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
