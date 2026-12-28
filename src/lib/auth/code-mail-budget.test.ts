import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "../db.ts";
import { CODE_MAIL_LIMITS, reserveCodeMail, skipCodeMailWait } from "./code-mail-budget.server.ts";

const pg = new PGlite();
const sql = {
  query: async (text: string, params: unknown[] = []) => (await pg.query(text, params)).rows,
} as unknown as Sql;
const passMinutes = () => pg.exec(`update "verification" set "updatedAt" = now() - interval '5 minutes'`);

describe("how many sign-in codes may be emailed", () => {
  before(async () => {
    await pg.exec(`create table "verification" ("id" text primary key, "identifier" text not null, "value" text not null,
      "expiresAt" timestamptz not null, "createdAt" timestamptz not null, "updatedAt" timestamptz not null)`);
  });

  it("makes one address wait between codes, unless the email never left", async () => {
    assert.equal(await reserveCodeMail(sql, "a@example.com", null, "d1"), "ok");
    assert.equal(await reserveCodeMail(sql, "a@example.com", null, "d1"), "wait");
    await skipCodeMailWait(sql, "a@example.com", "d1");
    assert.equal(await reserveCodeMail(sql, "a@example.com", null, "d1"), "ok");
  });

  it("stops an address for the day, and frees it the next", async () => {
    for (let i = 0; i < CODE_MAIL_LIMITS.perEmailPerDay; i += 1) {
      assert.equal(await reserveCodeMail(sql, "b@example.com", null, "d2"), "ok");
      await passMinutes();
    }
    assert.equal(await reserveCodeMail(sql, "b@example.com", null, "d2"), "limit");
    assert.equal(await reserveCodeMail(sql, "b@example.com", null, "d3"), "ok");
  });

  it("stops one visitor asking for many addresses, then everyone at the daily total", async () => {
    const answers: string[] = [];
    for (let i = 0; i < CODE_MAIL_LIMITS.perIpPerDay + 1; i += 1) {
      answers.push(await reserveCodeMail(sql, `c${i}@example.com`, "192.0.2.1", "d4"));
    }
    assert.equal(answers.at(-2), "ok");
    assert.equal(answers.at(-1), "limit");
    for (let i = CODE_MAIL_LIMITS.perIpPerDay; i < CODE_MAIL_LIMITS.allPerDay; i += 1) {
      assert.equal(await reserveCodeMail(sql, `d${i}@example.com`, `192.0.2.${i}`, "d4"), "ok");
    }
    assert.equal(await reserveCodeMail(sql, "last@example.com", "198.51.100.1", "d4"), "limit");
  });

  it("keeps no email address or IP in the table", async () => {
    const { rows } = await pg.query(`select * from "verification" where "id" like '%@%' or "id" like '%192.0%'`);
    assert.equal(rows.length, 0);
  });
});
