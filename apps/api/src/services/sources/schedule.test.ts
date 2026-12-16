import { describe, expect, it } from "vitest";

import { pickSourcesForRound, WEB_SOURCES_PER_ROUND } from "./schedule.js";

const now = new Date("2026-12-16T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

describe("pickSourcesForRound", () => {
  it("always runs Telegram channels, even right after the last read", () => {
    const sources = [{ id: "t", type: "TELEGRAM" as const, lastRunAt: minutesAgo(1) }];
    expect(pickSourcesForRound(sources, now)).toEqual(sources);
  });

  it("skips web pages read less than 30 minutes ago", () => {
    const sources = [
      { id: "fresh", type: "PROMOBIT" as const, lastRunAt: minutesAgo(10) },
      { id: "due", type: "PECHINCHOU" as const, lastRunAt: minutesAgo(31) },
    ];
    expect(pickSourcesForRound(sources, now).map((s) => s.id)).toEqual(["due"]);
  });

  it("caps web pages per round, never-read and oldest first, keeping the original order", () => {
    const sources = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `old${i}`, type: "PROMOBIT" as const, lastRunAt: minutesAgo(40 + i) })),
      { id: "new", type: "PROMOBIT" as const, lastRunAt: null },
      { id: "tg", type: "TELEGRAM" as const, lastRunAt: minutesAgo(1) },
    ];
    const picked = pickSourcesForRound(sources, now).map((s) => s.id);
    expect(picked).toEqual(["old2", "old3", "old4", "old5", "new", "tg"]);
    expect(picked.filter((id) => id !== "tg")).toHaveLength(WEB_SOURCES_PER_ROUND);
  });
});
