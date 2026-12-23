import { describe, expect, it } from "vitest";
import seeds from "../data/app-seeds.json";
import { SeedGenerator, type SeedJsonContent } from "../src/seed-generator";

const make = (seed?: number) => new SeedGenerator({ content: seeds, seed });

describe("seeding", () => {
  it("gives the same output for the same seed", () => {
    const run = (sg: SeedGenerator) => [sg.fullName, sg.email(), sg.uuid(), sg.dateAndTime(2000, 2030).toISOString()];
    expect(run(make(42))).toEqual(run(make(42)));
  });

  it("gives different output for different seeds", () => {
    const run = (sg: SeedGenerator) => sg.itemsToList(5, (s) => s.uuid());
    expect(run(make(1))).not.toEqual(run(make(2)));
  });

  it("forks are stable and independent of the parent's use", () => {
    const a = make(7);
    const b = make(7);
    b.fullName; // using the parent must not change a fork
    expect(a.fork("users").uuid()).toBe(b.fork("users").uuid());
    expect(a.fork("users").uuid()).not.toBe(a.fork("orders").uuid());
  });
});

describe("numbers", () => {
  it("next() excludes max, int() includes it", () => {
    const sg = make(3);
    const nexts = sg.itemsToList(500, (s) => s.next(1, 4));
    const ints = sg.itemsToList(500, (s) => s.int(1, 4));
    expect(new Set(nexts)).toEqual(new Set([1, 2, 3]));
    expect(new Set(ints)).toEqual(new Set([1, 2, 3, 4]));
  });

  it("weighted() respects the odds and skips zero weights", () => {
    const sg = make(5);
    const picks = sg.itemsToList(2000, (s) => s.weighted({ a: 9, b: 1, never: 0 }));
    const a = picks.filter((p) => p === "a").length;
    expect(a).toBeGreaterThan(1650);
    expect(a).toBeLessThan(1950);
    expect(picks).not.toContain("never");
  });
});

describe("lists", () => {
  it("uniqueItemsToList has no duplicates", () => {
    const names = make(1).uniqueItemsToList(20, (s) => s.fullName);
    expect(new Set(names).size).toBe(names.length);
  });

  it("shuffle keeps every item and leaves the input alone", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = make(9).shuffle(input);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("quotes() filters by category without repeats", () => {
    const q = make(2).quotes(5, "islamic");
    expect(q).toHaveLength(5);
    expect(q.every((x) => x.category === "islamic")).toBe(true);
    expect(new Set(q.map((x) => x.quote)).size).toBe(5);
  });
});

describe("dates", () => {
  it("dateAndTime() includes a time of day and stays in range", () => {
    const dates = make(11).itemsToList(50, (s) => s.dateAndTime(2020, 2022));
    expect(dates.some((d) => d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0)).toBe(true);
    for (const d of dates) {
      expect(d.getUTCFullYear()).toBeGreaterThanOrEqual(2020);
      expect(d.getUTCFullYear()).toBeLessThan(2022);
    }
  });
});

describe("text and ids", () => {
  it("uuid() is a valid version 4 UUID", () => {
    expect(make(1).uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("splits Latin sentences even without a space after the period", () => {
    const sentences = make(1).allLatin.flatMap((l) => l.sentences);
    expect(sentences.some((s) => s.includes("nisl.Id"))).toBe(false);
    expect(sentences.every((s) => /[.!?]$/.test(s))).toBe(true);
  });

  it("rejects an unknown quote category", () => {
    const bad: SeedJsonContent = {
      ...seeds,
      Quotes: [{ jsonQuote: "x", jsonAuthor: "y", jsonCategory: "motivatonal" }],
    };
    expect(() => new SeedGenerator({ content: bad })).toThrow(/Unknown quote category "motivatonal"/);
  });
});

describe("country formats", () => {
  const sg = make(4);

  it("formats zip codes per country", () => {
    expect(sg.zipCodeIn("Sweden")).toMatch(/^[2-9]\d{2} \d{2}$/);
    expect(sg.zipCodeIn("Norway")).toMatch(/^\d{4}$/);
    expect(sg.zipCodeIn("usa")).toMatch(/^\d{5}$/);
  });

  it("formats phone numbers per country", () => {
    expect(sg.phoneNrIn("Sweden")).toMatch(/^07\d-\d{3} \d{2} \d{2}$/);
    expect(sg.phoneNrIn("USA")).toMatch(/^\([2-9]\d{2}\) [2-9]\d{2}-\d{4}$/);
  });

  it("puts the house number first in US addresses", () => {
    const a = sg.address("USA");
    expect(a.street).toMatch(/^\d+ /);
    expect(a.country).toBe("USA");
    expect(sg.address("Germany").street).toMatch(/ \d+$/);
  });
});
