import { describe, expect, it } from "vitest";

import { nicheTitleFilterReason, rejectReason as rejectWith, specificChannelOnSamePlatform, type ChannelRules, type FilterableProduct, type FilterContext } from "./channel-filter.js";

const rejectReason = (product: FilterableProduct, channel: ChannelRules, context: FilterContext = { isLowestPrice: false }) =>
  rejectWith(product, channel, context);

// Prisma devolve Decimal; o filtro só depende de Number(...), então string basta nos testes.
const dec = (value: number) => String(value) as unknown as FilterableProduct["promotionalPrice"];

function product(overrides: Partial<Record<keyof FilterableProduct, unknown>> = {}): FilterableProduct {
  return { store: "AMAZON", discountPercent: dec(30), promotionalPrice: dec(100), score: 70, ...overrides } as FilterableProduct;
}

function channel(overrides: Partial<Record<keyof ChannelRules, unknown>> = {}): ChannelRules {
  return { minDiscount: 0, minScore: 0, onlyLowestPrice: false, priceMin: null, priceMax: null, stores: [], ...overrides } as ChannelRules;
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

  it("rejects a score below the channel minimum", () => {
    expect(rejectReason(product({ score: 55 }), channel({ minScore: 70 }))).toBe("Nota 55 (mínimo 70)");
    expect(rejectReason(product({ score: 70 }), channel({ minScore: 70 }))).toBeNull();
  });

  it("only-lowest-price channels need the lowest price in 90 days", () => {
    const lowestOnly = channel({ onlyLowestPrice: true });
    expect(rejectReason(product(), lowestOnly, { isLowestPrice: false })).toBe("Não é o menor preço dos últimos 90 dias");
    expect(rejectReason(product(), lowestOnly, { isLowestPrice: true })).toBeNull();
  });

  it("accepts a price inside the range", () => {
    expect(rejectReason(product({ promotionalPrice: dec(100) }), channel({ priceMin: dec(20), priceMax: dec(500) }))).toBeNull();
  });
});

describe("specificChannelOnSamePlatform", () => {
  const ch = (id: string, platform: "X" | "TELEGRAM", slugs: string[]) => ({ id, name: id, platform, niches: slugs.map((slug) => ({ slug })) });

  it("a catch-all X channel yields to a niche X channel that also gets the offer", () => {
    const geral = ch("X Achadinhos", "X", ["geral"]);
    const tech = ch("X Tech", "X", ["tech"]);
    expect(specificChannelOnSamePlatform(geral, [geral, tech], "geral")).toBe("X Tech");
    expect(specificChannelOnSamePlatform(tech, [geral, tech], "geral")).toBeNull();
  });

  it("keeps the offer when no niche channel on the same network gets it", () => {
    const geral = ch("X Achadinhos", "X", ["geral"]);
    expect(specificChannelOnSamePlatform(geral, [geral, ch("Tech Telegram", "TELEGRAM", ["tech"])], "geral")).toBeNull();
  });

  it("never applies to Telegram, where repeating across channels is fine", () => {
    const geral = ch("Achadinhos", "TELEGRAM", ["geral"]);
    expect(specificChannelOnSamePlatform(geral, [geral, ch("Tech", "TELEGRAM", ["tech"])], "geral")).toBeNull();
  });
});

describe("nicheTitleFilterReason", () => {
  const filters = { games: "\\bconsole|\\bcontrole|\\bdualsense" };
  const techChannel = ["tech", "games"];

  it("an offer from a niche without a channel filter always passes", () => {
    expect(nicheTitleFilterReason("SSD Kingston 1TB", ["tech"], techChannel, filters)).toBeNull();
    expect(nicheTitleFilterReason("Jogo Mario Kart", ["tech", "games"], techChannel, filters)).toBeNull();
  });

  it("an offer reaching the channel only through a filtered niche must match", () => {
    expect(nicheTitleFilterReason("Console PlayStation 5 Slim", ["games"], techChannel, filters)).toBeNull();
    expect(nicheTitleFilterReason("Controle Sem Fio DualSense", ["games"], techChannel, filters)).toBeNull();
    expect(nicheTitleFilterReason("Jogo Ghost of Yōtei - PS5", ["games"], techChannel, filters)).toMatch(/games/);
  });

  it("no filters, no effect", () => {
    expect(nicheTitleFilterReason("Jogo Ghost of Yotei", ["games"], techChannel, null)).toBeNull();
  });
});
