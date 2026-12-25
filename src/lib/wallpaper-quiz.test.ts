import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_QUESTIONS, packQuiz, QUESTIONS, QuizGame, readTraits, TRAITS, type QuizQuestion, type QuizSource, type Trait } from "./wallpaper-quiz.ts";

const item = (title: string, tags = "", category = "aesthetic"): QuizSource => ({
  title, tags: tags ? tags.split(", ") : [], category,
});
const strength = (source: QuizSource, trait: Trait) => readTraits(source)[TRAITS.indexOf(trait)];

const catalogue = [
  item("Black Porsche 911 at Night", "porsche, sports car, black wallpaper", "cars"),
  item("Red Ferrari in the Rain", "ferrari, supercar, red car", "cars"),
  item("Pink Bow and Hearts", "pink bow, coquette, cute", "love"),
  item("Spider-Man Swings Through New York", "marvel, superhero, city skyline"),
  item("Cute Orange Cat in Flowers", "cute cat, orange cat, flowers", "animals"),
  item("Psalm 23 Christian Quote", "bible verse, christian, quote", "bible-verse"),
  item("Blue Ocean Waves", "ocean, blue sea, calm", "nature"),
  item("Cristiano Ronaldo Celebration", "football, soccer player, ronaldo"),
].map((source, i) => ({ ...source, id: `w${i}`, downloads: i * 3 }));

const middle = () => 0.5;

test("traits come from whole words, phrases and simple plurals", () => {
  assert.equal(strength(item("Scary Carpet"), "car"), 0);
  assert.equal(strength(item("Two Cats"), "cat"), 2);
  assert.equal(strength(item("Luffy", "one piece"), "onepiece"), 2);
  assert.equal(strength(item("Bold Lines", "red wallpaper"), "red"), 1);
  assert.equal(strength(item("Untitled", "", "cars"), "car"), 2);
});

test("a drawn character is not a real person", () => {
  assert.ok(strength(item("Anime Girl Portrait"), "person") < 2);
  assert.equal(strength(item("Football Player Portrait"), "person"), 2);
});

test("packing keeps every trait", () => {
  const packed = packQuiz(catalogue);
  assert.equal(packed.traits.length, catalogue.length * Math.ceil(TRAITS.length / 3));
  assert.equal(packed.pop.length, catalogue.length);
  const game = new QuizGame(packed, middle);
  const strengthAt = (game as unknown as { strength(i: number, t: Trait): number }).strength.bind(game);
  catalogue.forEach((source, i) => {
    const row = readTraits(source);
    TRAITS.forEach((trait, t) => assert.equal(strengthAt(i, trait), row[t], `${source.title}: ${trait}`));
  });
});

test("honest answers find each wallpaper", () => {
  for (const target of catalogue) {
    const game = new QuizGame(packQuiz(catalogue), middle);
    for (let question = game.next(); question; question = game.next()) {
      const has = (trait: Trait) => strength(target, trait);
      if (question.kind === "yesno") game.answer(question, has(question.trait) ? "yes" : "no");
      else {
        const options = question.options.map((o) => ({ id: o.id, s: Math.max(...o.traits.map(has)) }));
        const best = options.sort((a, b) => b.s - a.s)[0];
        game.answer(question, best.s ? best.id : question.none ? "none" : "unsure");
      }
    }
    assert.ok(game.asked.length <= MAX_QUESTIONS);
    assert.equal(game.best(1)[0].id, target.id, target.title);
  }
});

test("no question twice, undo gives the last one back, and unsure changes nothing", () => {
  const game = new QuizGame(packQuiz(catalogue), middle);
  const before = game.best(8);
  const first = game.next()!;
  game.answer(first, "unsure");
  assert.deepEqual(game.best(8), before);
  const second = game.next()!;
  assert.notEqual(second.id, first.id);
  game.answer(second, "unsure");
  assert.equal(game.undo()?.id, second.id);
  assert.equal(game.asked.length, 1);
  const ids = new Set(QUESTIONS.map((question) => question.id));
  assert.equal(ids.size, QUESTIONS.length);
});

/** Plays the given answers, whatever the game would have asked. */
function after(...given: Array<[id: string, answer: string]>): QuizGame {
  const game = new QuizGame(packQuiz(catalogue), middle);
  for (const [id, answer] of given) game.answer(QUESTIONS.find((question) => question.id === id)!, answer);
  return game;
}
/** Every question the game could still ask. */
function left(game: QuizGame): string[] {
  const inner = game as unknown as { known(): Map<Trait, boolean>; open(q: QuizQuestion, k: Map<Trait, boolean>): QuizQuestion | null };
  const known = inner.known();
  const used = game.asked.map((entry) => entry.question.id);
  return QUESTIONS.filter((question) => !used.includes(question.id) && inner.open(question, known)).map((q) => q.id);
}
const without = (game: QuizGame, ...ids: string[]) =>
  assert.deepEqual(left(game).filter((id) => ids.includes(id)), [], `after ${game.asked.map((a) => a.answer)}`);

test("an answer settles every later question it already covers", () => {
  without(after(["place", "none"]), "city", "sky", "water", "land", "flower", "space");
  without(after(["about", "none"]), "car", "porsche", "animal", "cat", "words", "person", "messi", "anime", "character");
  without(after(["animal", "no"]), "cat", "dog", "wildcat", "snoopy");
  without(after(["sport", "no"]), "football", "ronaldo", "messi", "neymar");
  without(after(["cat", "yes"]), "animal", "dog", "wildcat", "about");
  without(after(["porsche", "yes"]), "car", "about");
  without(after(["about", "character"], ["character", "anime"]), "hero", "cartoon", "game", "person", "spiderman");
  without(after(["about", "person"]), "person", "character", "anime", "hero");
  without(after(["about", "car"]), "car", "anime", "cartoon", "animal", "cat", "spiderman");
  assert.ok(left(after(["about", "animal"])).includes("cartoon"));
  without(after(["colour", "pink"]), "mono");
  // A "Not sure" settles nothing, and other subjects stay open.
  assert.ok(left(after(["animal", "unsure"])).includes("cat"));
  assert.ok(left(after(["place", "none"])).includes("animal"));
});

test("a subject already ruled out is not offered as an option", () => {
  const game = after(["city", "no"], ["flower", "no"]);
  const inner = game as unknown as { known(): Map<Trait, boolean>; open(q: QuizQuestion, k: Map<Trait, boolean>): QuizQuestion | null };
  const place = inner.open(QUESTIONS.find((question) => question.id === "place")!, inner.known());
  assert.deepEqual(place?.kind === "pick" && place.options.map((option) => option.id), ["sky", "space", "water", "land"]);
});

test("none of these counts against wallpapers that show one of them", () => {
  const chance = (game: QuizGame, id: string) => game.best(8).find((entry) => entry.id === id)!.chance;
  const before = after();
  const none = after(["place", "none"]);
  assert.ok(chance(none, "w6") < chance(before, "w6"));
  assert.ok(chance(none, "w0") > chance(before, "w0"));
});

test("colours seen in the picture win over the text", () => {
  // w1 is "Red Ferrari in the Rain"; say the picture is black with a little blue.
  const code = "SDAA";
  const game = new QuizGame(packQuiz(catalogue, { w1: code }), middle);
  const at = (trait: Trait) => (game as unknown as { strength(i: number, t: Trait): number }).strength(1, trait);
  // Its title says red, so red still counts a little.
  assert.deepEqual([at("black"), at("white"), at("red"), at("pink"), at("blue")], [2, 0, 1, 0, 1]);
  // A colour that only the description or a tag mentions does not.
  const lights = { ...item("Porsche at Night", "red taillights"), id: "p", downloads: 0, description: "Glowing red taillights." };
  const dark = new QuizGame(packQuiz([lights], { p: "SAAA" }), middle) as unknown as { strength(i: number, t: Trait): number };
  assert.equal(dark.strength(0, "red"), 0);
});
