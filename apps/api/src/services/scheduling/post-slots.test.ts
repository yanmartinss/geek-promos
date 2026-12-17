import { describe, expect, it } from "vitest";

import { dueSlot, localMinutes, nextSlot, parseSlot, peakSlots, postDecision, startOfLocalDay } from "./post-slots.js";

/** Brasília é UTC-3 o ano todo (sem horário de verão desde 2019). */
const brt = (hh: number, mm: number, ss = 0) => new Date(Date.UTC(2026, 11, 17, hh + 3, mm, ss));

describe("parseSlot", () => {
  it("parses HH:MM and rejects garbage", () => {
    expect(parseSlot("07:30")).toBe(450);
    expect(parseSlot("7:05")).toBe(425);
    expect(parseSlot("24:00")).toBeNull();
    expect(parseSlot("12:60")).toBeNull();
    expect(parseSlot("meio-dia")).toBeNull();
  });
});

describe("peakSlots", () => {
  it("shifts every slot by the offset, wrapping past midnight", () => {
    expect(peakSlots(0)[0]).toBe("07:30");
    expect(peakSlots(10)[0]).toBe("07:40");
    expect(peakSlots(70).at(-1)).toBe("00:10");
    expect(peakSlots(20)).toHaveLength(15);
  });
});

describe("dueSlot", () => {
  const slots = ["08:30", "12:15", "20:00"];

  it("uses Brasília time", () => {
    expect(localMinutes(brt(20, 5))).toBe(20 * 60 + 5);
  });

  it("returns the slot instant within the grace window", () => {
    expect(dueSlot(slots, brt(20, 0, 30))?.toISOString()).toBe(brt(20, 0).toISOString());
    expect(dueSlot(slots, brt(20, 19))?.toISOString()).toBe(brt(20, 0).toISOString());
  });

  it("is null before a slot and after the grace window", () => {
    expect(dueSlot(slots, brt(19, 59))).toBeNull();
    expect(dueSlot(slots, brt(20, 21))).toBeNull();
    expect(dueSlot([], brt(20, 0))).toBeNull();
  });
});

describe("nextSlot", () => {
  it("finds the next slot, wrapping to tomorrow", () => {
    expect(nextSlot(["08:30", "20:00"], brt(9, 0))).toBe("20:00");
    expect(nextSlot(["08:30", "20:00"], brt(22, 0))).toBe("08:30");
    expect(nextSlot([], brt(9, 0))).toBeNull();
  });
});

describe("startOfLocalDay", () => {
  it("is Brasília midnight", () => {
    expect(startOfLocalDay(brt(9, 42, 10)).toISOString()).toBe(brt(0, 0).toISOString());
  });
});

describe("postDecision", () => {
  const slots = ["07:30", "08:30", "10:00", "12:15", "20:00"];

  it("posts at a slot that has not been posted yet", () => {
    expect(postDecision({ slots, now: brt(10, 1), postsToday: 2, lastPostAt: brt(8, 30) })).toBe("slot");
  });

  it("does nothing when the day is up to date", () => {
    expect(postDecision({ slots, now: brt(10, 5), postsToday: 3, lastPostAt: brt(10, 0) })).toBeNull();
    expect(postDecision({ slots, now: brt(7, 0), postsToday: 0, lastPostAt: null })).toBeNull();
  });

  it("catches up missed slots inside a peak window, 15 minutes apart", () => {
    // Bot ligado às 9h: 07:30 e 08:30 passaram sem post
    expect(postDecision({ slots, now: brt(9, 0), postsToday: 0, lastPostAt: brt(-2, 0) })).toBe("catch-up"); // ontem 22h
    expect(postDecision({ slots, now: brt(9, 10), postsToday: 1, lastPostAt: brt(9, 0) })).toBeNull();
    expect(postDecision({ slots, now: brt(9, 15), postsToday: 1, lastPostAt: brt(9, 0) })).toBe("catch-up");
  });

  it("does not catch up outside peak windows, but resumes at the next one", () => {
    expect(postDecision({ slots, now: brt(10, 45), postsToday: 1, lastPostAt: brt(10, 0) })).toBeNull();
    expect(postDecision({ slots, now: brt(11, 30), postsToday: 1, lastPostAt: brt(10, 0) })).toBe("catch-up");
  });

  it("a due slot still posts even right after a catch-up post", () => {
    expect(postDecision({ slots, now: brt(12, 16), postsToday: 2, lastPostAt: brt(12, 10) })).toBe("slot");
  });
});
