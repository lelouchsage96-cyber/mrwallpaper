import { getSql, type Sql } from "@/lib/db";
import { tasteDigestText, type FollowedCount } from "@/lib/notification-text";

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

/** Nepal-time calendar day, as YYYY-MM-DD (the site's audience and admin day). */
function nepalDay(now = new Date()): string {
  return new Date(now.getTime() + (5 * 60 + 45) * 60_000).toISOString().slice(0, 10);
}

/**
 * Tell people who follow a category about new wallpapers. Each person gets
 * one notification a day that is rewritten as more arrive ("12 new Anime
 * wallpapers"), moved to the top and marked unread again, instead of one
 * generic line per category.
 */
export async function notifyTasteSubscribersForWallpaper(input: {
  wallpaperId: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
}) {
  const sql = await getSql();
  if (!(await notificationsFeatureEnabled(sql))) return;
  const day = nepalDay();
  // For everyone following this category: today's new wallpapers in every
  // category they follow, counted in one query.
  const rows = await sql.query<{ user_id: string; counts: FollowedCount[] | string }>(
    `with followers as (
       select distinct ut.user_id
       from user_tastes ut
       join profiles p on p.user_id = ut.user_id
       where ut.category_id = $1 and p.status = 'active' and p.notifications_on = true
     ),
     counts as (
       select f.user_id, c.name, c.slug, count(distinct w.id)::int as n
       from followers f
       join user_tastes ut on ut.user_id = f.user_id
       join categories c on c.id = ut.category_id
       join wallpapers w on w.category_id = ut.category_id
       where w.status = 'approved'
         and coalesce(w.canonical_path, '') not like '/pfp/%'
         and coalesce(w.canonical_path, '') not like '/banner/%'
         and coalesce(w.published_at, w.created_at) >= ($2::date::timestamp at time zone 'Asia/Kathmandu')
       group by f.user_id, c.name, c.slug
     )
     select user_id, json_agg(json_build_object('name', name, 'slug', slug, 'n', n)) as counts
     from counts
     group by user_id`,
    [input.categoryId, day],
  );
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += 20) {
    await Promise.allSettled(
      rows.slice(i, i + 20).map((row) => {
        const counts = (typeof row.counts === "string" ? parseJson<FollowedCount[]>(row.counts) : row.counts) ?? [];
        const text = tasteDigestText(counts.map((c) => ({ ...c, n: Number(c.n) || 0 })));
        if (!text) return Promise.resolve();
        return sql.query(
          `insert into notifications (id, user_id, kind, title, body, href, wallpaper_id, dedupe_key)
           values ($1, $2, 'taste', $3, $4, $5, $6, $7)
           on conflict (user_id, dedupe_key) where dedupe_key is not null
           do update set title = excluded.title, body = excluded.body, href = excluded.href,
                         wallpaper_id = excluded.wallpaper_id, read_at = null, created_at = now()`,
          [crypto.randomUUID(), row.user_id, text.title, text.body, text.href, input.wallpaperId, `taste-digest:${day}`],
        );
      }),
    );
  }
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
