import assert from "node:assert/strict";
import { test } from "node:test";
import { parseScore, scoreGame } from "./quiz-streak.ts";

test("wins add up, a loss ends the streak and keeps the best", () => {
  let score = { streak: 0, best: 0 };
  for (let i = 0; i < 3; i += 1) score = scoreGame(score, true);
  assert.deepEqual([score.streak, score.best], [3, 3]);
  const lost = scoreGame(score, false);
  assert.deepEqual([lost.won, lost.streak, lost.best, lost.before], [false, 0, 3, 3]);
});

test("a record needs an earlier best to beat", () => {
  assert.equal(scoreGame({ streak: 0, best: 0 }, true).record, false);
  assert.equal(scoreGame({ streak: 1, best: 2 }, true).record, false);
  assert.equal(scoreGame({ streak: 2, best: 2 }, true).record, true);
  assert.equal(scoreGame({ streak: 2, best: 2 }, false).record, false);
});

test("a broken or missing saved score starts from nothing", () => {
  for (const raw of [null, "", "nope", "null", "[]", '{"streak":-2,"best":"9"}', '{"streak":1.5}']) {
    assert.deepEqual(parseScore(raw), { streak: 0, best: 0 }, String(raw));
  }
  assert.deepEqual(parseScore('{"streak":4,"best":2}'), { streak: 4, best: 4 });
});
