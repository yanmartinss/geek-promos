import { describe, expect, it } from "vitest";
import type { Offer } from "./types.js";
import { formatSocialText, formatTelegramCaption, formatWhatsAppCaption } from "./format.js";

function makeOffer(overrides: Partial<Offer> = {}): Offer {
  return {
    id: "1",
    externalId: "ext-1",
    store: "MERCADO_LIVRE",
    title: "O Telefone Preto - Joe Hill",
    originalPrice: "89.90" as unknown as Offer["originalPrice"],
    promotionalPrice: "62.93" as unknown as Offer["promotionalPrice"],
    discountPercent: "30" as unknown as Offer["discountPercent"],
    imageUrl: null,
    affiliateUrl: "https://exemplo.com/produto",
    coupon: null,
    paymentMethod: null,
    isInternational: false,
    createdAt: new Date(),
    ...overrides,
  } as Offer;
}

describe("formatTelegramCaption", () => {
  it("starts with the title", () => {
    const caption = formatTelegramCaption(makeOffer());

    const lines = caption.split("\n");
    expect(lines[0]).toBe("O Telefone Preto - Joe Hill");
  });
});

describe("price lines", () => {
  it("shows the original price on a 'De:' line and the promo price with discount on a 'Por:' line", () => {
    const caption = formatTelegramCaption(makeOffer());

    expect(caption).toMatch(/De:\s*R\$\s*89,90/);
    expect(caption).toMatch(/Por:\s*R\$\s*62,93\s*\S+ vista\s*\(30% OFF\)/);
  });

  it("uses the configured payment method instead of the default", () => {
    const caption = formatTelegramCaption(makeOffer({ paymentMethod: "no PIX" }));

    expect(caption).toMatch(/Por:\s*R\$\s*62,93\s*no PIX\s*\(30% OFF\)/);
  });
});

describe("formatWhatsAppCaption", () => {
  it("includes the affiliate link", () => {
    const caption = formatWhatsAppCaption(makeOffer());

    expect(caption).toContain("https://exemplo.com/produto");
  });
});

describe("lowest-price badge", () => {
  it("is absent by default", () => {
    expect(formatTelegramCaption(makeOffer())).not.toContain("Menor preço");
    expect(formatWhatsAppCaption(makeOffer())).not.toContain("Menor preço");
  });

  it("appears before the link when the price is the lowest in 90 days", () => {
    const caption = formatWhatsAppCaption(makeOffer(), { isLowestPrice: true });
    const lines = caption.split("\n");
    const badge = lines.indexOf("🔥 Menor preço dos últimos 90 dias");
    const link = lines.findIndex((line) => line.startsWith("🔗"));
    expect(badge).toBeGreaterThan(0);
    expect(badge).toBeLessThan(link);
  });

  it("also shows in the Telegram caption", () => {
    expect(formatTelegramCaption(makeOffer(), { isLowestPrice: true })).toContain("🔥 Menor preço dos últimos 90 dias");
  });
});

describe("formatSocialText", () => {
  const LINK_ML = "https://www.mercadolivre.com.br/p/MLB123?matt_word=minha_tag&matt_tool=987654";
  const longTitle = "Box Coleção Completa As Crônicas de Gelo e Fogo Edição de Luxo Capa Dura com Mapas Ilustrados ".repeat(3).trim();
  const offer = (overrides: Partial<Offer> = {}) =>
    makeOffer({
      title: longTitle,
      promotionalPrice: "132.92" as unknown as Offer["promotionalPrice"],
      discountPercent: "17" as unknown as Offer["discountPercent"],
      coupon: "LIVRO10",
      affiliateUrl: LINK_ML,
      ...overrides,
    });

  it("X: fits 280 counting the link as 23, with the whole link at the end", () => {
    const text = formatSocialText(offer(), "X")!;
    const withoutLink = [...text.replace(LINK_ML, "")].length;
    expect(withoutLink + 23).toBeLessThanOrEqual(280);
    expect(text.endsWith(LINK_ML)).toBe(true);
    expect(text).toContain("💰 R$ 132,92 (-17%) · cupom LIVRO10");
    expect(text).toContain("…");
  });

  it("Bluesky: fits 300 counting the whole link", () => {
    const text = formatSocialText(offer(), "BLUESKY")!;
    expect([...text].length).toBeLessThanOrEqual(300);
    expect(text.endsWith(LINK_ML)).toBe(true);
  });

  it("does not cut a short title", () => {
    expect(formatSocialText(offer({ title: "Duna - Frank Herbert" }), "X")).toBe(
      `🔥 Duna - Frank Herbert\n💰 R$ 132,92 (-17%) · cupom LIVRO10\n🛒 ${LINK_ML}`,
    );
  });

  it("adds the lowest-price line and still fits", () => {
    const text = formatSocialText(offer(), "X", { isLowestPrice: true })!;
    expect(text).toContain("🔥 Menor preço dos últimos 90 dias");
    expect([...text.replace(LINK_ML, "")].length + 23).toBeLessThanOrEqual(280);
  });

  it("returns null when a huge link leaves no room on networks that count it fully", () => {
    const hugeLink = `https://click1.mercadolivre.com.br/mclics/clicks/external/MLB/count?a=${"x".repeat(400)}`;
    expect(formatSocialText(offer({ affiliateUrl: hugeLink }), "BLUESKY")).toBeNull();
    expect(formatSocialText(offer({ affiliateUrl: hugeLink }), "X")).not.toBeNull();
  });
});
