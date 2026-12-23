import seeds from "../data/app-seeds.json";
import { SeedGenerator } from "../src/seed-generator";

// Your own model — the TS equivalent of implementing ISeed<T>
type Friend = { id: string; name: string; email: string; city: string; bio: string; createdAt: Date };

const createFriend = (sg: SeedGenerator): Friend => {
  const first = sg.firstName, last = sg.lastName;
  return {
    id: sg.uuid(), // seeded, so the ids repeat too
    name: `${first} ${last}`,
    email: sg.email(first, last),
    city: sg.city("Sweden"),
    bio: sg.latinSentence,
    createdAt: sg.dateAndTime(2023, 2026),
  };
};

enum Genre { Fantasy = "fantasy", SciFi = "sci-fi", Crime = "crime" }

const sg = new SeedGenerator({ content: seeds, seed: 42 }); // same output every run

// One fork per table: changing createFriend won't change the quotes below.
console.log(sg.fork("friends").itemsToList(2, createFriend));
console.log(sg.uniqueItemsToList(5, (s) => s.fullName));
console.log(sg.quotes(2, "islamic"), sg.quoteFrom("motivational"), sg.fromEnum(Genre));
console.log(sg.address("USA"), sg.phoneNrIn("Sweden"));
console.log(sg.weighted({ active: 8, banned: 1 }), sg.int(1, 6), sg.shuffle([1, 2, 3, 4, 5]));
