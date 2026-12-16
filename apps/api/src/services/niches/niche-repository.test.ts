import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/prisma.js", () => ({ prisma: {} }));

const { buildKeywordSearches, classifyNiches } = await import("./niche-repository.js");

describe("classifyNiches", () => {
  const niches = [
    { slug: "geek", titleFilter: "livro|funko" },
    { slug: "tech", titleFilter: "ssd|kindle" },
    { slug: "tudo", titleFilter: null },
    { slug: "quebrado", titleFilter: "(" },
  ];

  it("returns every niche whose filter matches, case-insensitively", () => {
    expect(classifyNiches("Kindle + LIVRO de brinde", niches)).toEqual(["geek", "tech"]);
  });

  it("never matches niches without a filter or with an invalid regex", () => {
    expect(classifyNiches("qualquer coisa (", niches)).toEqual([]);
  });
});

describe("buildKeywordSearches", () => {
  it("flattens keywords from every niche, tagged with the niche slug", () => {
    const searches = buildKeywordSearches([
      { slug: "geek", keywords: ["livro", "funko"], titleFilter: "livro|funko" },
      { slug: "tech", keywords: ["ssd"], titleFilter: null },
    ]);

    expect(searches.map((s) => [s.keyword, s.nicheSlug])).toEqual([
      ["livro", "geek"],
      ["funko", "geek"],
      ["ssd", "tech"],
    ]);
  });

  it("compiles the title filter case-insensitively, null when absent", () => {
    const [geek, tech] = buildKeywordSearches([
      { slug: "geek", keywords: ["livro"], titleFilter: "livro" },
      { slug: "tech", keywords: ["ssd"], titleFilter: null },
    ]);

    expect(geek!.titleFilter!.test("LIVRO capa dura")).toBe(true);
    expect(tech!.titleFilter).toBeNull();
  });

  it("skips blank keywords", () => {
    const searches = buildKeywordSearches([{ slug: "geek", keywords: [" ", "hq "], titleFilter: null }]);
    expect(searches.map((s) => s.keyword)).toEqual(["hq"]);
  });

  it("skips a niche whose regex is invalid instead of accepting every title", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const searches = buildKeywordSearches([
      { slug: "broken", keywords: ["x"], titleFilter: "(" },
      { slug: "ok", keywords: ["y"], titleFilter: null },
    ]);

    expect(searches.map((s) => s.nicheSlug)).toEqual(["ok"]);
    warn.mockRestore();
  });
});
