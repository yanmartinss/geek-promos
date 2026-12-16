import { describe, expect, it } from "vitest";

import { nextCronTick } from "./dashboard-data.js";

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
