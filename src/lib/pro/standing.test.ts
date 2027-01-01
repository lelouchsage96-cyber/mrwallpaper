import assert from "node:assert/strict";
import { test } from "node:test";
import { standingOf } from "./standing.ts";

const START = { signingIn: true, signedIn: false, pro: null, failed: false, hinted: false };

test("a member never sees the way to join, not even for a moment", () => {
  const steps = [START, { ...START, signingIn: false, signedIn: true }, { ...START, signingIn: false, signedIn: true, pro: true }];
  for (const step of steps) assert.notEqual(standingOf(step), "visitor");
  for (const step of steps) assert.equal(standingOf({ ...step, hinted: true }), "member");
  assert.equal(standingOf(steps[2]!), "member");
});

test("someone who isn't signed in waits for nothing, whatever this browser saw before", () => {
  assert.equal(standingOf({ ...START, signingIn: false }), "visitor");
  assert.equal(standingOf({ ...START, signingIn: false, hinted: true, pro: true }), "visitor");
});

test("a membership that ended shows the way back in", () => {
  assert.equal(standingOf({ ...START, signingIn: false, signedIn: true, hinted: true, pro: false }), "visitor");
});

test("without an answer, someone signed in is asked to try again instead of to pay", () => {
  assert.equal(standingOf({ ...START, signingIn: false, signedIn: true, failed: true }), "unsure");
});
