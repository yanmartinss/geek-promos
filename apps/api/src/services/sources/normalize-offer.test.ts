import { describe, expect, it, vi } from "vitest";

import type { AffiliateLinkResult } from "../affiliate/index.js";
import { normalizeOffer, type NormalizeDeps } from "./normalize-offer.js";
import type { RawOffer } from "./types.js";

const OK_LINK: AffiliateLinkResult = {
  ok: true,
  store: "AMAZON",
  externalId: "B0C1D2E3F4",
  productUrl: "https://www.amazon.com.br/dp/B0C1D2E3F4",
  affiliateUrl: "https://www.amazon.com.br/dp/B0C1D2E3F4?tag=meutag-20",
};

function raw(overrides: Partial<RawOffer> = {}): RawOffer {
  return {
    sourceKey: "promobit:1",
    title: "Box Senhor dos Anéis",
    urls: ["https://amzn.to/x"],
    price: 100,
    oldPrice: 200,
    coupon: null,
    imageUrl: "https://img/foto.jpg",
    ...overrides,
  };
}

function deps(overrides: Partial<NormalizeDeps> = {}): NormalizeDeps {
  return {
    toAffiliateLink: vi.fn(async () => OK_LINK),
    findProductImage: vi.fn(async () => null),
    minDiscountPercent: 20,
    ...overrides,
  };
}

describe("normalizeOffer", () => {
  it("builds the offer with our affiliate link and the store's product id", async () => {
    const result = await normalizeOffer(raw({ coupon: "TOLKIEN10" }), deps());
    expect(result).toEqual({
      ok: true,
      offer: {
        externalId: "B0C1D2E3F4",
        store: "AMAZON",
        title: "Box Senhor dos Anéis",
        originalPrice: 200,
        promotionalPrice: 100,
        discountPercent: 50,
        imageUrl: "https://img/foto.jpg",
        affiliateUrl: "https://www.amazon.com.br/dp/B0C1D2E3F4?tag=meutag-20",
        coupon: "TOLKIEN10",
      },
    });
  });

  it("rejects a low discount before touching the network", async () => {
    const d = deps();
    const result = await normalizeOffer(raw({ oldPrice: null }), d);
    expect(result).toEqual({ ok: false, reason: "Desconto 0% (mínimo 20%)" });
    expect(d.toAffiliateLink).not.toHaveBeenCalled();
  });

  it("rejects an offer without price", async () => {
    expect(await normalizeOffer(raw({ price: 0 }), deps())).toEqual({ ok: false, reason: "Sem preço" });
  });

  it("tries the next link when the first does not reach a store, and reports the last reason", async () => {
    const toAffiliateLink = vi
      .fn<NormalizeDeps["toAffiliateLink"]>()
      .mockResolvedValueOnce({ ok: false, reason: "Sem link oficial de loja (x)" })
      .mockResolvedValueOnce(OK_LINK);
    const ok = await normalizeOffer(raw({ urls: ["https://bit.ly/a", "https://amzn.to/b"] }), deps({ toAffiliateLink }));
    expect(ok.ok).toBe(true);

    const fail = await normalizeOffer(
      raw({ urls: ["https://bit.ly/a"] }),
      deps({ toAffiliateLink: vi.fn(async () => ({ ok: false as const, reason: "Link final sem a sua tag" })) }),
    );
    expect(fail).toEqual({ ok: false, reason: "Link final sem a sua tag" });
  });

  it("prefers the product page photo over the fallback (channel art)", async () => {
    const result = await normalizeOffer(
      raw({ imageUrl: null, fallbackImageUrl: "https://cdn/arte-do-canal.jpg" }),
      deps({ findProductImage: vi.fn(async () => "https://m.media-amazon.com/produto.jpg") }),
    );
    expect(result.ok && result.offer.imageUrl).toBe("https://m.media-amazon.com/produto.jpg");
  });

  it("uses the fallback photo when the product page has none, and rejects with no photo at all", async () => {
    const withFallback = await normalizeOffer(raw({ imageUrl: null, fallbackImageUrl: "https://cdn/post.jpg" }), deps());
    expect(withFallback.ok && withFallback.offer.imageUrl).toBe("https://cdn/post.jpg");

    expect(await normalizeOffer(raw({ imageUrl: null }), deps())).toEqual({ ok: false, reason: "Sem imagem do produto" });
  });
});
