import { describe, expect, it } from "vitest";

import { explainScore, scoreOffer, type ScoreInput } from "./score.js";

const base: ScoreInput = {
  title: "Box Senhor dos Anéis Capa Dura",
  store: "AMAZON",
  promotionalPrice: 100,
  originalPrice: 250,
  discountPercent: 60,
  coupon: "TOLKIEN10",
  imageUrl: "https://img/foto.jpg",
};

describe("scoreOffer", () => {
  it("gives 100 to a complete offer with 60%+ off in a big store", () => {
    expect(scoreOffer(base).score).toBe(100);
  });

  it("discount weighs half the score and stops growing at 60%", () => {
    expect(scoreOffer({ ...base, discountPercent: 90 }).score).toBe(100);
    expect(scoreOffer({ ...base, discountPercent: 30 }).score).toBe(75);
    expect(scoreOffer({ ...base, discountPercent: 0, originalPrice: 100 }).score).toBe(40);
  });

  it("medium stores get half the store points", () => {
    expect(scoreOffer({ ...base, store: "SHOPEE" }).score).toBe(95);
  });

  it("a weak offer stays low", () => {
    const weak = scoreOffer({ ...base, discountPercent: 20, coupon: null, imageUrl: null, title: "Livro" });
    expect(weak.score).toBeLessThan(60);
  });

  it("does not count an http (non-https) photo", () => {
    expect(scoreOffer({ ...base, imageUrl: "http://img/foto.jpg" }).score).toBe(90);
  });

  it("accepts Prisma Decimal-like strings", () => {
    const decimal = (v: number) => String(v) as unknown as number;
    expect(scoreOffer({ ...base, promotionalPrice: decimal(100), originalPrice: decimal(250), discountPercent: decimal(60) }).score).toBe(100);
  });
});

describe("explainScore", () => {
  it("lists only the parts that lost points", () => {
    expect(explainScore(scoreOffer({ ...base, coupon: null, discountPercent: 30 }))).toBe("Desconto 25/50, Cupom 0/10");
  });
});
