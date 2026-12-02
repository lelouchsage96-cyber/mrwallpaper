import { getSql, type Sql } from "@/lib/db";

/**
 * In-app notifications (the bell / Notifications page).
 *
 * Browser push was removed in Phase 3: it had no subscribers, yet every
 * notification below still looked up push subscriptions per user.
 */

type NotificationKind = "wotd" | "taste" | "report" | "system";

function parseJson<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return value as T;
}

async function notificationsFeatureEnabled(sql: Sql): Promise<boolean> {
  const rows = await sql.query<{ value: unknown }>(
    `select value from app_settings where key = 'feature_flags' limit 1`,
  );
  const flags = parseJson<{ notifications_enabled?: boolean }>(rows[0]?.value);
  return flags?.notifications_enabled !== false;
}

async function createNotification(
  sql: Sql,
  input: {
    userId: string;
    kind: NotificationKind;
    title: string;
    body: string;
    href: string;
    wallpaperId?: string | null;
    dedupeKey: string;
  },
) {
  await sql.query(
    `insert into notifications
       (id, user_id, kind, title, body, href, wallpaper_id, dedupe_key)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict do nothing`,
    [
      crypto.randomUUID(),
      input.userId,
      input.kind,
      input.title,
      input.body,
      input.href,
      input.wallpaperId ?? null,
      input.dedupeKey,
    ],
  );
}

async function forUsersInBatches(userIds: string[], task: (userId: string) => Promise<unknown>) {
  for (let i = 0; i < userIds.length; i += 20) {
    await Promise.allSettled(userIds.slice(i, i + 20).map(task));
  }
}

/** Send a "system" notification (e.g. submission approved) to one user. */
export async function notify(
  userId: string,
  title: string,
  body: string,
  href: string,
  wallpaperId: string | null = null,
) {
  const sql = await getSql();
  await sql.query(
    `insert into notifications (id, user_id, kind, title, body, href, wallpaper_id)
     values ($1, $2, 'system', $3, $4, $5, $6)`,
    [crypto.randomUUID(), userId, title, body, href, wallpaperId],
  );
}

/** Tell people who follow a category that it has a new wallpaper (once a day). */
export async function notifyTasteSubscribersForWallpaper(input: {
  wallpaperId: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
}) {
  const sql = await getSql();
  if (!(await notificationsFeatureEnabled(sql))) return;
  const rows = await sql.query<{ user_id: string }>(
    `select distinct ut.user_id
     from user_tastes ut
     join profiles p on p.user_id = ut.user_id
     where ut.category_id = $1
       and p.status = 'active'
       and p.notifications_on = true`,
    [input.categoryId],
  );
  if (!rows.length) return;
  const date = new Date().toISOString().slice(0, 10);
  const href = `/wallpapers/${input.categorySlug}`;
  await forUsersInBatches(
    rows.map((row) => row.user_id),
    (userId) =>
      createNotification(sql, {
        userId,
        kind: "taste",
        title: `New ${input.categoryName} wallpapers`,
        body: `Fresh picks from ${input.categoryName} are now available.`,
        href,
        wallpaperId: input.wallpaperId,
        dedupeKey: `taste:${input.categoryId}:${date}`,
      }),
  );
}

/** Announce a new Wallpaper of the Day to everyone with notifications on. */
export async function notifyWallpaperOfDay(input: {
  wallpaperId: string;
  title: string;
  slug: string;
}) {
  const sql = await getSql();
  if (!(await notificationsFeatureEnabled(sql))) return;
  const rows = await sql.query<{ user_id: string }>(
    `select user_id from profiles
     where status = 'active' and notifications_on = true`,
  );
  if (!rows.length) return;
  const href = `/wallpaper/${input.slug || input.wallpaperId}`;
  await forUsersInBatches(
    rows.map((row) => row.user_id),
    (userId) =>
      createNotification(sql, {
        userId,
        kind: "wotd",
        title: "Wallpaper of the Day",
        body: input.title,
        href,
        wallpaperId: input.wallpaperId,
        dedupeKey: `wotd:${input.wallpaperId}`,
      }),
  );
}
