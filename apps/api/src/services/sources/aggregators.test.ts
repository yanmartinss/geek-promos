import { describe, expect, it } from "vitest";

import { parsePechinchouPromos, parsePromobitOffers, parsePromobitRedirect } from "./aggregators.js";

/** Página Next.js mínima no formato real (conferido em 2026-12-15). */
function nextPage(pageProps: unknown): string {
  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script></body></html>`;
}

describe("parsePromobitOffers", () => {
  const offer = {
    offerId: 3330720,
    offerTitle: "Capa Para Kindle Paperwhite 11ª Geração",
    offerPrice: 53.28,
    offerOldPrice: 139.99,
    offerCoupon: null,
    offerPhoto: "/327148747517973814953260389811.jpg",
    storeDomain: "amazon.com.br",
  };

  it("reads offers from serverOffers with absolute photo URLs", () => {
    const [listing] = parsePromobitOffers(nextPage({ serverOffers: { offers: [offer] } }))!;
    expect(listing).toEqual({
      offerId: 3330720,
      sourceKey: "promobit:3330720",
      title: "Capa Para Kindle Paperwhite 11ª Geração",
      price: 53.28,
      oldPrice: 139.99,
      coupon: null,
      imageUrl: "https://i.promobit.com.br/327148747517973814953260389811.jpg",
    });
  });

  it("dedupes featured offers and skips Promobit's own offers", () => {
    const listings = parsePromobitOffers(
      nextPage({
        serverOffers: { offers: [offer, { ...offer, offerId: 2, storeDomain: "promobit.com.br" }] },
        serverFeaturedOffers: [offer],
      }),
    )!;
    expect(listings.map((l) => l.offerId)).toEqual([3330720]);
  });

  it("drops an old price that is not higher than the price", () => {
    const [listing] = parsePromobitOffers(nextPage({ serverOffers: { offers: [{ ...offer, offerOldPrice: 10 }] } }))!;
    expect(listing!.oldPrice).toBeNull();
  });

  it("returns null when the page has no __NEXT_DATA__ (layout changed)", () => {
    expect(parsePromobitOffers("<html>captcha</html>")).toBeNull();
  });
});

describe("parsePromobitRedirect", () => {
  it("reads the JS variable with double quotes (current format)", () => {
    const html = `function a(){ var _ = 3, s = Math.random(), l = "https://www.amazon.com.br/dp/B09H8FCPVZ?tag=promobit-d-20"; }`;
    expect(parsePromobitRedirect(html)).toBe("https://www.amazon.com.br/dp/B09H8FCPVZ?tag=promobit-d-20");
  });

  it("reads the JS variable with single quotes (old format)", () => {
    expect(parsePromobitRedirect(`var l='https://shopee.com.br/x-i.1.2?a=1&amp;b=2';`)).toBe("https://shopee.com.br/x-i.1.2?a=1&b=2");
  });

  it("falls back to the 'clique aqui' link", () => {
    expect(parsePromobitRedirect(`<a href="https://produto.mercadolivre.com.br/MLB-1">clique aqui.</a>`)).toBe(
      "https://produto.mercadolivre.com.br/MLB-1",
    );
  });

  it("returns null without a destination", () => {
    expect(parsePromobitRedirect("<html></html>")).toBeNull();
  });
});

describe("parsePechinchouPromos", () => {
  const promo = {
    id: 160352,
    title: "Casa Suíça Panetones Gotas 400G",
    price: "28.95",
    old_price: "49.90",
    image: "https://assets.pechinchou.com.br/media/img/products/71B3IV52I9L.jpg",
    long_url: "https://www.amazon.com.br/Panetone/dp/B08KL7SR5L?tag=parceiropechi-20",
    short_url: "https://www.amazon.com.br/Panetone/dp/B08KL7SR5L?tag=parceiropechi-20",
    status: "ACTIVE",
    coupons: [],
  };

  it("reads active promos with their store link", () => {
    const [offer] = parsePechinchouPromos(nextPage({ promos: { results: [promo] } }))!;
    expect(offer).toEqual({
      sourceKey: "pechinchou:160352",
      title: "Casa Suíça Panetones Gotas 400G",
      urls: ["https://www.amazon.com.br/Panetone/dp/B08KL7SR5L?tag=parceiropechi-20"],
      price: 28.95,
      oldPrice: 49.9,
      coupon: null,
      imageUrl: "https://assets.pechinchou.com.br/media/img/products/71B3IV52I9L.jpg",
    });
  });

  it("reads coupons in both shapes", () => {
    const [a, b] = parsePechinchouPromos(
      nextPage({ promos: { results: [{ ...promo, coupons: ["geek10"] }, { ...promo, id: 2, coupons: [{ coupon: "LIVRO5" }] }] } }),
    )!;
    expect(a!.coupon).toBe("GEEK10");
    expect(b!.coupon).toBe("LIVRO5");
  });

  it("skips closed, priceless or linkless promos", () => {
    const offers = parsePechinchouPromos(
      nextPage({
        promos: {
          results: [
            { ...promo, id: 1, status: "CLOSED" },
            { ...promo, id: 2, price: null },
            { ...promo, id: 3, long_url: null, short_url: "" },
          ],
        },
      }),
    )!;
    expect(offers).toEqual([]);
  });
});
