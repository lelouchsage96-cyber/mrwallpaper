import assert from "node:assert/strict";
import { test } from "node:test";
import { strongWords } from "./strong-words.ts";

test("spots a swear word, also inside a tag, and leaves plain words alone", () => {
  for (const words of ["FUCK THEM. Lone Man Beside a Crowd", "no_bullshit, quotes", "F*ck it"]) assert.equal(strongWords(words), true, words);
  for (const words of ["Assassin in the Rain", "Shiitake Forest", "Scunthorpe", "Bassline", "Dickens Street", "Cocktail Hour"]) assert.equal(strongWords(words), false, words);
});
