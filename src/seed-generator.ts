/**
 * SeedGenerator — TypeScript port of Seido.Utilities.SeedGenerator.
 *
 * Runtime-agnostic: no `fs`, no Node APIs. Works in Next.js (server and client),
 * React Native / Expo, Node scripts, and tests. Seed content is passed in as a
 * plain object (import the JSON file directly — Next and Metro both support it).
 *
 *   import seeds from "../data/app-seeds.json";
 *   const sg = new SeedGenerator({ content: seeds, seed: 42 });
 *   sg.fullName; sg.email(); sg.quote; sg.quotes(3, "islamic");
 *   sg.itemsToList(10, createFakeUser);
 */

// ─── JSON file shape (compatible with the C# app-seeds.json) ───

export const QUOTE_CATEGORIES = ["motivational", "islamic"] as const;
export type QuoteCategory = (typeof QUOTE_CATEGORIES)[number];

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
    // Split after . ! or ? when a capital letter follows, even with no space ("nisl.Id").
    sentences: paragraph
      .split(/(?<=[.!?])\s*(?=[A-Z])/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (/[.!?]$/.test(s) ? s : s + ".")),
    words: paragraph.split(/[\s.,!?;:]+/).map(trimChars).filter(Boolean),
  };
}

function parseCategory(raw: string | undefined, quote: string): QuoteCategory | undefined {
  if (raw === undefined) return undefined;
  if ((QUOTE_CATEGORIES as readonly string[]).includes(raw)) return raw as QuoteCategory;
  throw new Error(
    `Unknown quote category "${raw}" for quote "${quote}". Expected one of: ${QUOTE_CATEGORIES.join(", ")}`
  );
}

/** Normalizing is done once per content object, so fork() stays cheap. */
const normalizedCache = new WeakMap<SeedJsonContent, NormalizedContent>();

function normalize(c: SeedJsonContent): NormalizedContent {
  let n = normalizedCache.get(c);
  if (!n) {
    n = normalizeUncached(c);
    normalizedCache.set(c, n);
  }
  return n;
}

function normalizeUncached(c: SeedJsonContent): NormalizedContent {
  return {
    quotes: c.Quotes.map((q) => ({
      quote: q.jsonQuote,
      author: q.jsonAuthor,
      category: parseCategory(q.jsonCategory, q.jsonQuote),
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

/** FNV-1a: turns a fork name into a number, so fork seeds are stable. */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ─── Country formats ───

/** Patterns: `#` is any digit 0–9, `@` is a digit 2–9 (for leading digits). */
interface CountryFormat {
  zip: string;
  phone: string;
  /** House number before the street ("12 Main Street"), as in the US. */
  numberFirst?: boolean;
}

const COUNTRY_FORMATS: Record<string, CountryFormat> = {
  sweden: { zip: "@## ##", phone: "07#-### ## ##" },
  norway: { zip: "####", phone: "@## ## ###" },
  denmark: { zip: "@###", phone: "@# ## ## ##" },
  finland: { zip: "#####", phone: "04# ### ####" },
  germany: { zip: "#####", phone: "015# ########" },
  usa: { zip: "#####", phone: "(@##) @##-####", numberFirst: true },
};

const DEFAULT_FORMAT: CountryFormat = { zip: "@####", phone: "7## ### ###" };

const formatFor = (country: string): CountryFormat =>
  COUNTRY_FORMATS[country.trim().toLowerCase()] ?? DEFAULT_FORMAT;

// ─── Generator ───

export class SeedGenerator {
  private readonly content: SeedJsonContent;
  private readonly c: NormalizedContent;
  private readonly rand: () => number;
  /** The seed this generator was made with; undefined when unseeded. */
  readonly seed?: number;

  constructor({ content, seed }: SeedGeneratorOptions) {
    this.content = content;
    this.c = normalize(content);
    this.seed = seed;
    this.rand = seed === undefined ? Math.random : mulberry32(seed);
  }

  /**
   * A separate generator for one kind of data (e.g. "users", "orders").
   * Its output depends only on the parent's seed and the name, so adding a
   * field to one factory no longer shifts the values of every other table.
   * An unseeded generator gives unseeded forks.
   */
  fork(name: string): SeedGenerator {
    return new SeedGenerator({
      content: this.content,
      seed: this.seed === undefined ? undefined : (hashString(name) ^ this.seed) >>> 0,
    });
  }

  // ── Core random (same semantics as System.Random.Next: max exclusive) ──

  next(min: number, max: number): number {
    return Math.floor(this.rand() * (max - min)) + min;
  }

  /** Random integer where both min and max can be returned. */
  int(min: number, max: number): number {
    return this.next(min, max + 1);
  }

  /** Fills a pattern: `#` → digit 0–9, `@` → digit 2–9. */
  private digits(pattern: string): string {
    return pattern.replace(/[#@]/g, (ch) => String(ch === "#" ? this.next(0, 10) : this.next(2, 10)));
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

  private street(adr: Address): string {
    const street = this.pick(adr.streets);
    const nr = this.next(1, 100);
    return formatFor(adr.country).numberFirst ? `${nr} ${street}` : `${street} ${nr}`;
  }

  streetAddress(country?: string): string {
    return this.street(country ? this.findCountry(country) : this.pick(this.c.addresses));
  }

  /**
   * Full address where street, city, zip code and country belong together.
   * zipCode is a string in the country's format (e.g. "123 45" for Sweden).
   */
  address(country?: string) {
    const adr = country ? this.findCountry(country) : this.pick(this.c.addresses);
    return {
      street: this.street(adr),
      zipCode: this.zipCodeIn(adr.country),
      city: this.pick(adr.cities),
      country: adr.country,
    };
  }

  /** Generic 5-digit zip code (number). Use zipCodeIn(country) for a real format. */
  get zipCode() { return this.next(10101, 100000); }

  /** Zip code in the country's format, e.g. "123 45" (Sweden), "0150" (Norway). */
  zipCodeIn(country: string): string {
    return this.digits(formatFor(country).zip);
  }

  // ── Emails and phones ──

  /** Lowercased and space-free, so "the Gray" becomes "thegray" (valid email). */
  email(fname?: string, lname?: string): string {
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    return `${clean(fname ?? this.firstName)}.${clean(lname ?? this.lastName)}@${this.pick(this.c.domains)}`;
  }

  get phoneNr() {
    return `${this.next(700, 800)} ${this.next(100, 1000)} ${this.next(100, 1000)}`;
  }

  /** Phone number in the country's format, e.g. "070-123 45 67" (Sweden). */
  phoneNrIn(country: string): string {
    return this.digits(formatFor(country).phone);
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
    return new Date(
      Date.UTC(
        year,
        month,
        this.next(1, daysInMonth + 1),
        this.next(0, 24),
        this.next(0, 60),
        this.next(0, 60)
      )
    );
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

  /** A shuffled copy; the input list is not changed. */
  shuffle<T>(items: readonly T[]): T[] {
    return this.uniqueIndexPickedFromList(items.length, items);
  }

  /**
   * Picks a key with odds given by its weight.
   * `sg.weighted({ active: 8, banned: 1 })` → "active" about 8 times in 9.
   */
  weighted<K extends string>(weights: Record<K, number>): K {
    const entries = (Object.entries(weights) as [K, number][]).filter(([, w]) => w > 0);
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    if (total <= 0) throw new Error("weighted() needs at least one weight above 0");
    let r = this.rand() * total;
    for (const [key, w] of entries) {
      r -= w;
      if (r < 0) return key;
    }
    return entries[entries.length - 1][0];
  }

  /** Version 4 UUID built from the seeded random, so it repeats with the seed. */
  uuid(): string {
    const b = Array.from({ length: 16 }, () => this.next(0, 256));
    b[6] = (b[6] & 0x0f) | 0x40; // version 4
    b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
    const hex = b.map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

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
