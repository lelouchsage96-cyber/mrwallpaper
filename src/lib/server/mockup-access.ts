import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";

class ForbiddenError extends Error {
  readonly status = 403;
  constructor() {
    super("Forbidden");
    this.name = "ForbiddenError";
  }
}

async function requireAdmin(userId: string) {
  const sql = await getSql();
  const rows = await sql.query<{ role: string; status: string }>(
    `select role, status from profiles where user_id = $1 limit 1`,
    [userId],
  );
  if (rows[0]?.role !== "admin" || rows[0]?.status !== "active") throw new ForbiddenError();
}

/** Members and moderators who are switched on for the private mockup page. */
export const listMockupAccess = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ userIds: string[] }> => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const rows = await sql.query<{ user_id: string }>(`select user_id from mockup_access`);
    return { userIds: rows.map((r) => r.user_id) };
  });

/**
 * Switch one account on or off for the private mockup page. This opens that page
 * and nothing else: the account's role, and so the admin area, stays as it was.
 */
export const setMockupAccess = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ userId: z.string().min(1).max(128), allowed: z.boolean() }))
  .handler(async ({ context, data }): Promise<{ ok: boolean }> => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    if (!data.allowed) {
      await sql.query(`delete from mockup_access where user_id = $1`, [data.userId]);
      return { ok: true };
    }
    // An account gets its profile on the first visit to Profile, which a friend may not have made yet.
    await sql.query(
      `insert into profiles (user_id) select id from "user" where id = $1 on conflict (user_id) do nothing`,
      [data.userId],
    );
    const rows = await sql.query<{ user_id: string }>(
      `insert into mockup_access (user_id, granted_by)
       select p.user_id, $2 from profiles p where p.user_id = $1 and p.role <> 'admin'
       on conflict (user_id) do update set granted_by = excluded.granted_by
       returning user_id`,
      [data.userId, context.userId],
    );
    return { ok: rows.length === 1 };
  });
