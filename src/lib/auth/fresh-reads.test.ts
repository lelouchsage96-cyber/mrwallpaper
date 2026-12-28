import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { freshReadSql, noteMailFailed, withFreshReads } from "./fresh-reads.server.ts";

const select = 'select * from "user" where "email" = $1';

describe("fresh reads while signing in", () => {
  it("leaves queries alone outside a sign-in request", () => {
    assert.equal(freshReadSql(select), select);
  });

  it("marks only SELECTs inside one, across awaits", async () => {
    await withFreshReads(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      assert.equal(freshReadSql(select), `with "fresh_read" as (select now()) ${select}`);
      const write = 'delete from "verification" where "id" = $1 returning *';
      assert.equal(freshReadSql(write), write);
    });
  });

  it("reports a failed email to its own request only", async () => {
    const [bad, good] = await Promise.all([
      withFreshReads(async (state) => {
        await Promise.resolve();
        noteMailFailed();
        return state.mailFailed;
      }),
      withFreshReads(async (state) => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        return state.mailFailed;
      }),
    ]);
    assert.equal(bad, true);
    assert.equal(good, false);
  });
});
