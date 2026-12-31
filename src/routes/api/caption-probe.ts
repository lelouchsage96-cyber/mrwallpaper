// TEMPORARY test-copy probe, removed after testing. One small read of a public wallpaper per call.
import { createFileRoute } from "@tanstack/react-router";
import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { loadMediaFile } from "@/lib/server/storage";
import { requestWallpaperSeoCandidate } from "@/lib/server/ops-upload";
import { buildWallpaperSeoDeveloperPrompt } from "@/lib/mrwallpaper-ai";

const KEY_HASH = "655c9a81550b2ed5522512ef83806d81dfea1ae86d87de84ddf9116f15ef5f82";
const EXPIRES = 1798703544000;
const SLUGS = [
  "anime-white-haired-man-in-sunglasses",
  "anime-boy-holding-orange-creature",
  "anime-boy-with-purple-cursed-energy",
  "cartoon-rooster-walking-on-a-lake",
  "cartoon-detective-with-red-glasses",
  "exotic-car-framed-by-garden-leaves",
  "colorful-glitch-spider-logo",
  "red-and-blue-dotted-r-star-logo",
];
const AIS = {
  luna: { model: "gpt-5.6-luna", effort: "none" },
  sol: { model: "gpt-6.1-sol", effort: "low" },
} as const;
const CATEGORIES = ["Motivational / Quotes", "Bible Verses", "Aesthetic", "AMOLED", "Minimal", "Anime", "Nature", "Cars", "Dark", "Space", "Abstract", "Islamic", "Love", "City", "Animals", "Vintage"].map((name) => ({ id: name, name }));

export const Route = createFileRoute("/api/caption-probe")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const key = createHash("sha256").update(url.searchParams.get("k") ?? "").digest("hex");
        const host = url.hostname.endsWith(".workers.dev");
        if (!host || key !== KEY_HASH || Date.now() > EXPIRES) return new Response("Not found", { status: 404 });
        const slug = url.searchParams.get("slug") ?? "";
        if (!SLUGS.includes(slug)) return new Response("Bad request", { status: 400 });
        const sql = await getSql();
        const rows = await sql.query<{ title: string; description: string; path: string | null }>(
          `select w.title, w.description,
                  (select a.path from wallpaper_assets a where a.wallpaper_id = w.id and a.kind = 'preview' limit 1) as path
           from wallpapers w where w.slug = $1 and w.status = 'approved' limit 1`,
          [slug],
        );
        const row = rows[0];
        if (!row?.path) return Response.json({ error: "no preview" });
        let bytes: Buffer;
        let type: string;
        if (row.path.startsWith("/api/media/")) {
          const media = await loadMediaFile(row.path.split("/").pop() ?? "");
          if (!media) return Response.json({ error: "no media" });
          bytes = Buffer.from(media.bytes);
          type = media.mime;
        } else {
          const image = await fetch(row.path);
          bytes = Buffer.from(await image.arrayBuffer());
          type = image.headers.get("content-type") ?? "";
        }
        const before = { title: row.title, description: row.description, size: bytes.length };
        if (!type.startsWith("image/") || bytes.length > 2_000_000) return Response.json({ before, type, error: "image" });
        const after: Record<string, unknown> = {};
        for (const [name, ai] of Object.entries(AIS)) {
          after[name] = await requestWallpaperSeoCandidate({
            ai,
            apiKey: process.env.OPENAI_API_KEY?.trim() ?? "",
            developerPrompt: buildWallpaperSeoDeveloperPrompt({ supports4k: false, field: "all", contentType: "wallpaper" }),
            userText: "Content type: wallpaper.\nDevice: phone\nTitle: \nDescription: \nTags: \nAlt text: \nPrimary keyword: \nCategory ID: \n\nAllowed categories:\n" + CATEGORIES.map((c) => c.id + ": " + c.name).join("\n"),
            imageDataUrl: "data:" + type + ";base64," + bytes.toString("base64"),
            field: "all",
            categories: CATEGORIES,
          });
        }
        return Response.json({ before, after });
      },
    },
  },
});
