import assert from "node:assert/strict";
import { test } from "node:test";
import { knownName } from "./known-names.ts";

test("finds a character, a brand and a famous person in the captions", () => {
  assert.equal(knownName("Chrome Spider-Man Hanging in Black", ""), "Spider-Man");
  assert.equal(knownName("Red Logo Texture", "red, supreme, streetwear"), "supreme");
  assert.equal(knownName("Night pose", "spider_man, dark"), "spider man");
  assert.equal(knownName("Messi With a Black Goat"), "Messi");
  assert.equal(knownName("Mbappé at night"), "Mbappé");
});

test("leaves ordinary words alone", () => {
  for (const title of ["Violet Dunes at Dusk", "Why Not Me Motivational Quote", "Messiah on the Cross", "Gothic Floral Cross on Black", "Jordan River Baptism", "Mustard Fields", "A Stitched Heart"]) {
    assert.equal(knownName(title, "minimal, dark, aesthetic"), null, title);
  }
});
