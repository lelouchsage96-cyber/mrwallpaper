import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { cleanRequest, REQUEST_LIMITS } from "@/lib/wallpaper-requests";
import { optionalAuthMiddleware } from "./optional-auth";

/** A short, one-way key for the sender, so repeat sends can be counted without keeping an IP address. */
async function senderKey(userId: string | null): Promise<string> {
  let ip = "";
  try {
    const request = getRequest();
    ip =
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "";
  } catch {
    // Outside a request: fall back to the user, or one shared key.
  }
  const source = userId ? `u:${userId}` : `ip:${ip || "unknown"}`;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`mw-requests:${source}`));
  return Array.from(new Uint8Array(bytes).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const submitWallpaperRequest = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      kind: z.enum(["request", "feedback"]),
      topic: z.string().max(200).optional(),
      message: z.string().max(4000),
      email: z.string().max(400).optional(),
      /** Hidden field that people never see; bots fill it in. */
      website: z.string().max(400).optional(),
      /** How long the form was open before sending, in milliseconds. */
      elapsedMs: z.number().int().nonnegative().max(86_400_000),
    }),
  )
  .handler(async ({ context, data }): Promise<{ ok: true } | { ok: false; message: string }> => {
    // Bots that fill the hidden field or send instantly get a quiet "thanks"
    // and nothing is stored, so they learn nothing.
    if (data.website?.trim() || data.elapsedMs < REQUEST_LIMITS.minFillMs) return { ok: true };

    const cleaned = cleanRequest(data);
    if (!cleaned.ok) return cleaned;

    const key = await senderKey(context.userId);
    const sql = await getSql();
    // One statement: store it only while this sender and the whole site are
    // under their limits.
    const rows = await sql.query<{ id: string }>(
      `with recent as (
         select
           count(*) filter (where sender_key = $7 and created_at > now() - interval '1 hour') as mine,
           count(*) filter (where created_at > now() - interval '1 day') as everyone
         from wallpaper_requests
         where created_at > now() - interval '1 day'
       )
       insert into wallpaper_requests (id, kind, topic, message, email, user_id, sender_key)
       select $1, $2, $3, $4, $5, $6, $7
       from recent
       where recent.mine < $8 and recent.everyone < $9
       returning id`,
      [
        crypto.randomUUID(),
        data.kind,
        cleaned.topic,
        cleaned.message,
        cleaned.email,
        context.userId,
        key,
        REQUEST_LIMITS.perSenderPerHour,
        REQUEST_LIMITS.perDay,
      ],
    );
    if (rows.length === 0) {
      return { ok: false, message: "You’ve sent a few already. Please try again in an hour." };
    }
    return { ok: true };
  });
