import { createHash } from "node:crypto";
import type { Sql } from "../db";

/**
 * How many sign-in codes may be emailed. Without this anyone could fill a
 * stranger's inbox, or use up the mail provider's daily allowance, which
 * password resets need too. Counted in the existing "verification" table (its
 * expired rows are cleaned up by Better Auth): a few tiny writes per email,
 * none on any other request.
 */
export const CODE_MAIL_LIMITS = {
  perEmailPerDay: 8,
  perIpPerDay: 20,
  allPerDay: 60,
  waitSeconds: 45,
} as const;

export type CodeMailAnswer = "ok" | "wait" | "limit";

const shortHash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);

/** Adds one to a daily counter, or returns false when it is full or too soon. */
async function takeOne(sql: Sql, id: string, max: number, waitSeconds: number): Promise<boolean> {
  const rows = await sql.query(
    `insert into "verification" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
     values ($1, $1, '1', now() + interval '1 day', now(), now())
     on conflict ("id") do update
       set "value" = ("verification"."value"::int + 1)::text, "updatedAt" = now()
       where "verification"."value"::int < $2::int
         and "verification"."updatedAt" <= now() - make_interval(secs => $3::int)
     returning "value"`,
    [id, max, waitSeconds],
  );
  return rows.length > 0;
}

const emailCounterId = (email: string, day: string) => `code-mail:${day}:to:${shortHash(email)}`;
const today = () => new Date().toISOString().slice(0, 10);

export async function reserveCodeMail(
  sql: Sql,
  email: string,
  ip: string | null,
  day = today(),
): Promise<CodeMailAnswer> {
  const limits = CODE_MAIL_LIMITS;
  const emailId = emailCounterId(email, day);
  if (!(await takeOne(sql, emailId, limits.perEmailPerDay, limits.waitSeconds))) {
    const [row] = await sql.query<{ full: boolean }>(
      `select "value"::int >= $2::int as "full", now() from "verification" where "id" = $1`,
      [emailId, limits.perEmailPerDay],
    );
    return row?.full ? "limit" : "wait";
  }
  if (ip && !(await takeOne(sql, `code-mail:${day}:ip:${shortHash(ip)}`, limits.perIpPerDay, 0))) return "limit";
  if (!(await takeOne(sql, `code-mail:${day}:all`, limits.allPerDay, 0))) return "limit";
  return "ok";
}

/** The email never left, so the person may ask again without waiting. */
export async function skipCodeMailWait(sql: Sql, email: string, day = today()): Promise<void> {
  await sql.query(
    `update "verification" set "updatedAt" = now() - make_interval(secs => $2::int) where "id" = $1`,
    [emailCounterId(email, day), CODE_MAIL_LIMITS.waitSeconds],
  );
}
