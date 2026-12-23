import seeds from "./app-seeds.json";
import { SeedGenerator } from "./seed-generator";

// Your own model — the TS equivalent of implementing ISeed<T>
type Friend = { id: string; name: string; email: string; city: string; bio: string; createdAt: Date };

const createFriend = (sg: SeedGenerator): Friend => {
  const first = sg.firstName, last = sg.lastName;
  return {
    id: crypto.randomUUID(),
    name: `${first} ${last}`,
    email: sg.email(first, last),
    city: sg.city("Sweden"),
    bio: sg.latinSentence,
    createdAt: sg.dateAndTime(2023, 2026),
  };
};

enum Genre { Fantasy = "fantasy", SciFi = "sci-fi", Crime = "crime" }

const sg = new SeedGenerator({ content: seeds, seed: 42 }); // same output every run
console.log(sg.itemsToList(2, createFriend));
console.log(sg.uniqueItemsToList(5, (s) => s.fullName));
console.log(sg.quotes(2, "islamic"), sg.quoteFrom("motivational"), sg.fromEnum(Genre), sg.address());
