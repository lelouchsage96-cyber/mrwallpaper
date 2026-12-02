import { getSql } from "@/lib/db";
import { sendPushToUser } from "./web-push-delivery";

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
  await sendPushToUser(userId, {
    title,
    body,
    url: href,
    tag: `system:${wallpaperId || href}:${Date.now()}`,
  }).catch((error) => console.error("[push] system notification", error));
}
