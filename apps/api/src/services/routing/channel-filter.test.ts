import { describe, expect, it } from "vitest";

import { rejectReason, type ChannelRules, type FilterableProduct } from "./channel-filter.js";

// Prisma devolve Decimal; o filtro só depende de Number(...), então string basta nos testes.
const dec = (value: number) => String(value) as unknown as FilterableProduct["promotionalPrice"];

function product(overrides: Partial<Record<keyof FilterableProduct, unknown>> = {}): FilterableProduct {
  return { store: "AMAZON", discountPercent: dec(30), promotionalPrice: dec(100), ...overrides } as FilterableProduct;
}

function channel(overrides: Partial<Record<keyof ChannelRules, unknown>> = {}): ChannelRules {
  return { minDiscount: 0, priceMin: null, priceMax: null, stores: [], ...overrides } as ChannelRules;
}

describe("rejectReason", () => {
  it("accepts when the channel has no rules", () => {
    expect(rejectReason(product(), channel())).toBeNull();
  });

  it("rejects a store outside the channel's allow-list", () => {
    expect(rejectReason(product({ store: "SHOPEE" }), channel({ stores: ["AMAZON", "MERCADO_LIVRE"] }))).toBe(
      "Loja SHOPEE não aceita no canal",
    );
  });

  it("accepts any store when the allow-list is empty", () => {
    expect(rejectReason(product({ store: "SHOPEE" }), channel({ stores: [] }))).toBeNull();
  });

  it("rejects a discount below the channel minimum", () => {
    expect(rejectReason(product({ discountPercent: dec(25) }), channel({ minDiscount: 40 }))).toBe(
      "Desconto 25% (mínimo 40%)",
    );
  });

  it("accepts a discount exactly at the minimum", () => {
    expect(rejectReason(product({ discountPercent: dec(40) }), channel({ minDiscount: 40 }))).toBeNull();
  });

  it("rejects prices outside the range", () => {
    expect(rejectReason(product({ promotionalPrice: dec(15) }), channel({ priceMin: dec(20) }))).toMatch(/^Abaixo de R\$/);
    expect(rejectReason(product({ promotionalPrice: dec(600) }), channel({ priceMax: dec(500) }))).toMatch(/^Acima de R\$/);
  });

  it("accepts a price inside the range", () => {
    expect(rejectReason(product({ promotionalPrice: dec(100) }), channel({ priceMin: dec(20), priceMax: dec(500) }))).toBeNull();
  });
});
