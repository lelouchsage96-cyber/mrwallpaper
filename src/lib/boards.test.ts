import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARD_LIMITS, boardIdIsValid, cleanBoardName, newBoardId } from "./boards.ts";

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
