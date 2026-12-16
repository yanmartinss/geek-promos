import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/prisma.js", () => ({ prisma: {} }));

const { isLowestPrice } = await import("./price-history.js");

const NOW = new Date("2026-12-15T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe("isLowestPrice", () => {
  it("is true when the price dropped to the lowest in the window", () => {
    expect(isLowestPrice(80, [120, 100, 80], daysAgo(30), NOW)).toBe(true);
  });

  it("is false when the price never changed (nothing dropped)", () => {
    expect(isLowestPrice(100, [100], daysAgo(60), NOW)).toBe(false);
  });

  it("is false when a lower price happened inside the window", () => {
    expect(isLowestPrice(90, [120, 70, 90], daysAgo(30), NOW)).toBe(false);
  });

  it("is false while the product has been tracked for less than 7 days", () => {
    expect(isLowestPrice(80, [120, 80], daysAgo(3), NOW)).toBe(false);
  });

  it("is false without history or price", () => {
    expect(isLowestPrice(80, [], daysAgo(30), NOW)).toBe(false);
    expect(isLowestPrice(0, [120], daysAgo(30), NOW)).toBe(false);
  });
});
