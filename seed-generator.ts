/**
 * SeedGenerator — TypeScript port of Seido.Utilities.SeedGenerator.
 *
 * Runtime-agnostic: no `fs`, no Node APIs. Works in Next.js (server and client),
 * React Native / Expo, Node scripts, and tests. Seed content is passed in as a
 * plain object (import the JSON file directly — Next and Metro both support it).
 *
 *   import seeds from "./app-seeds.json";
 *   const sg = new SeedGenerator({ content: seeds, seed: 42 });
 *   sg.fullName; sg.email(); sg.quote; sg.quotes(3, "islamic");
 *   sg.itemsToList(10, createFakeUser);
 */

// ─── JSON file shape (compatible with the C# app-seeds.json) ───

export type QuoteCategory = "motivational" | "islamic";

export interface SeedJsonContent {
  // string (not QuoteCategory) because JSON imports widen literals to string
  Quotes: { jsonQuote: string; jsonAuthor: string; jsonCategory?: string }[];
  Latin: { jsonParagraph: string }[];
  Addresses: { jsonCountry: string; jsonCities: string; jsonStreets: string }[];
  Names: { jsonFirstNames: string; jsonLastNames: string; jsonPetNames: string };
  Domains: { jsonDomainNames: string };
}

// ─── Exported types ───

export interface SeededQuote {
  quote: string;
  author: string;
  category?: QuoteCategory;
}

export interface SeededLatin {
  paragraph: string;
  sentences: string[];
  words: string[];
}

/** Replaces C#'s ISeed<T>: a function that builds one seeded instance. */
export type SeedFactory<T> = (sg: SeedGenerator) => T;

/** Replaces IEquatable<T>: returns the value that defines "same item". */
export type KeyFn<T> = (item: T) => unknown;

export interface SeedGeneratorOptions {
  /** Parsed seed JSON. */
  content: SeedJsonContent;
  /** Fixed seed → identical data every run. Omit for random output. */
  seed?: number;
}

// ─── Internal normalized content ───

interface Address {
  country: string;
  cities: string[];
  streets: string[];
}

interface NormalizedContent {
  quotes: SeededQuote[];
  latin: SeededLatin[];
  addresses: Address[];
  firstNames: string[];
  lastNames: string[];
  petNames: string[];
  domains: string[];
}

const splitList = (s: string) =>
  s.split(",").map((x) => x.trim()).filter(Boolean);

const trimChars = (s: string) => s.replace(/^[\s,.]+|[\s,.]+$/g, "");

function parseLatin(paragraph: string): SeededLatin {
  return {
    paragraph,
    sentences: paragraph
      .split(". ")
      .map(trimChars)
      .filter(Boolean)
      .map((s) => s + "."),
    words: paragraph.split(" ").map(trimChars).filter(Boolean),
  };
}

function normalize(c: SeedJsonContent): NormalizedContent {
  return {
    quotes: c.Quotes.map((q) => ({
      quote: q.jsonQuote,
      author: q.jsonAuthor,
      category: q.jsonCategory as QuoteCategory | undefined,
    })),
    latin: c.Latin.map((l) => parseLatin(l.jsonParagraph)),
    addresses: c.Addresses.map((a) => ({
      country: a.jsonCountry,
      cities: splitList(a.jsonCities),
      streets: splitList(a.jsonStreets),
    })),
    firstNames: splitList(c.Names.jsonFirstNames),
    lastNames: splitList(c.Names.jsonLastNames),
    petNames: splitList(c.Names.jsonPetNames),
    domains: splitList(c.Domains.jsonDomainNames),
  };
}

/** mulberry32 — tiny, fast, seedable PRNG (Math.random can't be seeded). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Generator ───

export class SeedGenerator {
  private readonly c: NormalizedContent;
  private readonly rand: () => number;

  constructor({ content, seed }: SeedGeneratorOptions) {
    this.c = normalize(content);
    this.rand = seed === undefined ? Math.random : mulberry32(seed);
  }

  // ── Core random (same semantics as System.Random.Next: max exclusive) ──

  next(min: number, max: number): number {
    return Math.floor(this.rand() * (max - min)) + min;
  }

  private pick<T>(list: readonly T[]): T {
    if (list.length === 0) throw new Error("Cannot pick from an empty list");
    return list[this.next(0, list.length)];
  }

  private findCountry(country: string): Address {
    const adr = this.c.addresses.find(
      (a) => a.country.toLowerCase() === country.trim().toLowerCase()
    );
    if (!adr) throw new Error(`Country not found: ${country}`);
    return adr;
  }

  // ── Names ──

  get petName() { return this.pick(this.c.petNames); }
  get firstName() { return this.pick(this.c.firstNames); }
  get lastName() { return this.pick(this.c.lastNames); }
  get fullName() { return `${this.firstName} ${this.lastName}`; }

  // ── Addresses ──

  get country() { return this.pick(this.c.addresses).country; }

  city(country?: string): string {
    const adr = country ? this.findCountry(country) : this.pick(this.c.addresses);
    return this.pick(adr.cities);
  }

  streetAddress(country?: string): string {
    const adr = country ? this.findCountry(country) : this.pick(this.c.addresses);
    return `${this.pick(adr.streets)} ${this.next(1, 100)}`;
  }

  /** Full address where street, city and country belong together. */
  address(country?: string) {
    const adr = country ? this.findCountry(country) : this.pick(this.c.addresses);
    return {
      street: `${this.pick(adr.streets)} ${this.next(1, 100)}`,
      zipCode: this.zipCode,
      city: this.pick(adr.cities),
      country: adr.country,
    };
  }

  get zipCode() { return this.next(10101, 100000); }

  // ── Emails and phones ──

  /** Lowercased and space-free, so "the Gray" becomes "thegray" (valid email). */
  email(fname?: string, lname?: string): string {
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    return `${clean(fname ?? this.firstName)}.${clean(lname ?? this.lastName)}@${this.pick(this.c.domains)}`;
  }

  get phoneNr() {
    return `${this.next(700, 800)} ${this.next(100, 1000)} ${this.next(100, 1000)}`;
  }

  // ── Quotes ──

  private quotesIn(category?: QuoteCategory): SeededQuote[] {
    return this.c.quotes
      .filter((q) => !category || q.category === category)
      .map((q) => ({ ...q }));
  }

  get allQuotes(): SeededQuote[] { return this.quotesIn(); }

  /** Unique quotes, optionally from one category. */
  quotes(tryNrOfItems: number, category?: QuoteCategory) {
    return this.uniqueIndexPickedFromList(tryNrOfItems, this.quotesIn(category));
  }

  /** One random quote from any category. */
  get quote(): SeededQuote { return { ...this.pick(this.c.quotes) }; }

  /** One random quote from a specific category. */
  quoteFrom(category: QuoteCategory): SeededQuote { return this.pick(this.quotesIn(category)); }

  // ── Latin ──

  get allLatin(): SeededLatin[] { return this.c.latin; }
  latinParagraphs(tryNrOfItems: number) { return this.uniqueIndexPickedFromList(tryNrOfItems, this.c.latin); }
  latinSentences(n: number) { return Array.from({ length: n }, () => this.pick(this.pick(this.c.latin).sentences)); }
  latinWords(n: number) { return Array.from({ length: n }, () => this.pick(this.pick(this.c.latin).words)); }
  get latinParagraph() { return this.pick(this.c.latin).paragraph; }
  get latinSentence() { return this.latinSentences(1)[0]; }

  // ── Date, bool, decimal ──

  /**
   * Random UTC date. Like the C# version, toYear is exclusive
   * (defaults: this year → next year, i.e. a date in the current year).
   */
  dateAndTime(fromYear?: number, toYear?: number): Date {
    const now = new Date().getUTCFullYear();
    const a = fromYear ?? now;
    const b = toYear ?? now + 1;
    const year = a === b ? a : this.next(Math.min(a, b), Math.max(a, b));
    const month = this.next(0, 12);
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, this.next(1, daysInMonth + 1)));
  }

  /** Random date between two dates (handy for created_at columns). */
  dateBetween(from: Date, to: Date): Date {
    return new Date(this.next(from.getTime(), to.getTime()));
  }

  get bool() { return this.next(0, 10) < 5; }

  nextDecimal(from: number, to: number): number {
    return this.next(from * 1000, to * 1000) / 1000;
  }

  // ── From own string, enum, list ──

  fromString(input: string, delimiter = ", "): string {
    return this.pick(input.split(delimiter));
  }

  /** Works with TS enums, `as const` objects, and string-literal arrays. */
  fromEnum<E extends Record<string, string | number>>(e: E): E[keyof E] {
    // Numeric TS enums have reverse mappings (1 -> "Name"); skip those keys.
    const keys = Object.keys(e).filter((k) => isNaN(Number(k)));
    return e[this.pick(keys) as keyof E];
  }

  fromList<T>(items: readonly T[]): T { return this.pick(items); }

  // ── Generate seeded lists ──

  /** C#: ItemsToList<TItem>(n) with ISeed<TItem>. */
  itemsToList<T>(nrOfItems: number, factory: SeedFactory<T>): T[] {
    return Array.from({ length: nrOfItems }, () => factory(this));
  }

  /**
   * C#: UniqueItemsToList. Uniqueness is decided by `key`
   * (default: the item itself for primitives, JSON for objects).
   * Gives up after 5 consecutive duplicates, like the original.
   */
  uniqueItemsToList<T>(
    tryNrOfItems: number,
    factory: SeedFactory<T>,
    key: KeyFn<T> = defaultKey,
    appendToUnique: T[] = []
  ): T[] {
    return this.collectUnique(tryNrOfItems, () => factory(this), key, appendToUnique);
  }

  /** C#: UniqueItemsPickedFromList — unique by value/key. */
  uniqueItemsPickedFromList<T>(tryNrOfItems: number, list: readonly T[], key: KeyFn<T> = defaultKey): T[] {
    return this.collectUnique(tryNrOfItems, () => this.pick(list), key);
  }

  /** C#: UniqueIndexPickedFromList — unique by position (Fisher–Yates, no retry loop). */
  uniqueIndexPickedFromList<T>(tryNrOfItems: number, list: readonly T[]): T[] {
    const copy = [...list];
    const n = Math.min(tryNrOfItems, copy.length);
    for (let i = 0; i < n; i++) {
      const j = this.next(i, copy.length);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  }

  private collectUnique<T>(target: number, make: () => T, key: KeyFn<T>, initial: T[] = []): T[] {
    const map = new Map<unknown, T>();
    for (const item of initial) map.set(key(item), item);

    let misses = 0;
    while (map.size < target && misses <= 5) {
      const item = make();
      const k = key(item);
      if (map.has(k)) misses++;
      else {
        map.set(k, item);
        misses = 0;
      }
    }
    return [...map.values()];
  }
}

function defaultKey(item: unknown): unknown {
  return typeof item === "object" && item !== null ? JSON.stringify(item) : item;
}
