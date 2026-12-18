import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARD_LIMITS, boardIdIsValid, boardNameIdeas, cleanBoardName, newBoardId } from "./boards.ts";

test("new board ids are valid and differ", () => {
  const a = newBoardId();
  const b = newBoardId();
  assert.ok(boardIdIsValid(a));
  assert.ok(boardIdIsValid(b));
  assert.notEqual(a, b);
});

test("board ids reject anything else", () => {
  assert.equal(boardIdIsValid("short"), false);
  assert.equal(boardIdIsValid("ABCDEFGHJKLM"), false);
  assert.equal(boardIdIsValid("abcdefghjk'm"), false);
});

test("board names are trimmed, collapsed and capped", () => {
  assert.equal(cleanBoardName("  Lock   screens \n "), "Lock screens");
  assert.equal(cleanBoardName("   "), "");
  assert.equal(cleanBoardName("x".repeat(200)).length, BOARD_LIMITS.nameLength);
});

test("board name ideas put the collection first and skip names in use", () => {
  assert.deepEqual(boardNameIdeas([], "Motivational / Quotes"), ["Motivational", "Lock screens", "Home screens", "Dark"]);
  assert.deepEqual(boardNameIdeas(["lock screens", "Dark"], undefined, 3), ["Home screens", "Aesthetic", "Quotes"]);
  assert.deepEqual(boardNameIdeas([], "Anime", 2), ["Anime", "Lock screens"]);
});
