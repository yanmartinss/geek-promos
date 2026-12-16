import { describe, expect, it } from "vitest";

import { nextCronTick, parsePage } from "./dashboard-data.js";

describe("nextCronTick", () => {
  it("rounds up to the next 10-minute mark", () => {
    expect(nextCronTick(new Date(2026, 11, 16, 9, 43, 12)).getMinutes()).toBe(50);
    expect(nextCronTick(new Date(2026, 11, 16, 9, 50, 0)).getMinutes()).toBe(0);
  });

  it("rolls over the hour", () => {
    const next = nextCronTick(new Date(2026, 11, 16, 9, 55, 30));
    expect([next.getHours(), next.getMinutes(), next.getSeconds()]).toEqual([10, 0, 0]);
  });
});

describe("parsePage", () => {
  it("accepts positive integers and falls back to 1", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-2")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage(["2"])).toBe(1);
  });
});
