import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_QUESTIONS, packQuiz, QUESTIONS, QuizGame, readTraits, TRAITS, type QuizSource, type Trait } from "./wallpaper-quiz.ts";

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
        game.answer(question, best.s ? best.id : "unsure");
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
