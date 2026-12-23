# js-seed-generator

Seedable fake data for TypeScript: names, addresses, emails, phone numbers, quotes, Latin text, dates and UUIDs.
Give it a seed and you get **the same data every run**, which makes it good for database seeds, demos and tests.

It's a TypeScript port of the C# `Seido.Utilities.SeedGenerator` and reads the same `app-seeds.json` format.
It uses no Node APIs, so it runs in Next.js (server and client), React Native / Expo, Node and test runners.

## Quick start

```ts
import seeds from "./data/app-seeds.json";
import { SeedGenerator } from "./src/seed-generator";

const sg = new SeedGenerator({ content: seeds, seed: 42 }); // leave out seed for random output

sg.fullName;              // "Frodo Snape"
sg.email();               // "sam.thegray@icloud.com"
sg.address("Sweden");     // { street, zipCode: "123 45", city, country }
sg.quoteFrom("motivational");
sg.uuid();                // seeded, so it repeats too
```

Build lists of your own types with a factory function:

```ts
type User = { id: string; name: string; city: string; createdAt: Date };

const createUser = (sg: SeedGenerator): User => ({
  id: sg.uuid(),
  name: sg.fullName,
  city: sg.city("Norway"),
  createdAt: sg.dateAndTime(2023, 2026),
});

const users = sg.fork("users").itemsToList(100, createUser);
```

### Why `fork()`?

Every value comes from one random stream. Without forks, adding a field to `createUser` shifts every value generated after it, so your orders, posts and so on all change.
`sg.fork("users")` gives a separate generator whose output depends only on the seed and the name `"users"`, so each table stays stable when you change another one.

## Setup

The JSON import needs `"resolveJsonModule": true` in `tsconfig.json`. Next.js and Expo/Metro support it out of the box.

```sh
npm install
npm test          # run the tests
npm run example   # run examples/example.ts
npm run build     # compile to dist/
```

## API

### Numbers and choices
| Member | Returns |
|---|---|
| `next(min, max)` | Integer, **max excluded** (like C# `Random.Next`) |
| `int(min, max)` | Integer, **max included** |
| `nextDecimal(from, to)` | Number with 3 decimals |
| `bool` | `true` or `false` |
| `fromList(items)` | One item |
| `fromString("a, b, c")` | One part of the string |
| `fromEnum(MyEnum)` | One enum value (works with numeric and string enums) |
| `weighted({ a: 9, b: 1 })` | A key, picked with those odds |
| `shuffle(items)` | Shuffled copy |
| `uuid()` | Version 4 UUID |

### People and places
| Member | Returns |
|---|---|
| `firstName`, `lastName`, `fullName`, `petName` | Name |
| `email(first?, last?)` | `first.last@domain` |
| `phoneNr` | Generic phone number |
| `phoneNrIn(country)` | Phone number in that country's format |
| `country` | Random country |
| `city(country?)`, `streetAddress(country?)` | City or street |
| `address(country?)` | `{ street, zipCode, city, country }`, all matching |
| `zipCode` | Generic 5-digit number |
| `zipCodeIn(country)` | Zip code string in that country's format |

Countries in the data: Sweden, Norway, Denmark, Finland, Germany, USA. Country names are not case-sensitive.

### Text
| Member | Returns |
|---|---|
| `quote`, `quoteFrom(category)`, `quotes(n, category?)`, `allQuotes` | Quotes (`"motivational"` or `"islamic"`) |
| `latinParagraph`, `latinSentence`, `latinParagraphs(n)`, `latinSentences(n)`, `latinWords(n)`, `allLatin` | Lorem ipsum |

### Dates
| Member | Returns |
|---|---|
| `dateAndTime(fromYear?, toYear?)` | UTC date and time; `toYear` excluded. Defaults to this year. |
| `dateBetween(from, to)` | Date between two dates |

### Lists
| Member | Returns |
|---|---|
| `itemsToList(n, factory)` | `n` items |
| `uniqueItemsToList(n, factory, key?)` | Up to `n` unique items; stops after 5 duplicates in a row |
| `uniqueItemsPickedFromList(n, list, key?)` | Up to `n` items from `list`, unique by value |
| `uniqueIndexPickedFromList(n, list)` | Up to `n` items from `list`, unique by position |
| `fork(name)` | Separate generator for one kind of data |

## Your own data

Edit `data/app-seeds.json` or pass your own object with the same shape (`Quotes`, `Latin`, `Addresses`, `Names`, `Domains`).
Lists inside strings are comma-separated. A quote with a category that isn't `motivational` or `islamic` throws an error when the generator is created, so typos can't hide quotes.
To add a country's zip and phone format, add it to `COUNTRY_FORMATS` in `src/seed-generator.ts`; countries without one use a generic format.

## License

MIT, see [LICENSE](LICENSE).
