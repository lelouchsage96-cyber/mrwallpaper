// TEMPORARY test-copy probe, removed after testing. Reads only public pages and no database.
import { createFileRoute } from "@tanstack/react-router";
import { createHash } from "node:crypto";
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
        const ai = AIS[url.searchParams.get("m") as keyof typeof AIS];
        if (!SLUGS.includes(slug) || !ai) return new Response("Bad request", { status: 400 });
        const page = await (await fetch("https://mrwallpaper.org/wallpaper/" + slug)).text();
        const meta = (name: string) => page.match(new RegExp('<meta[^>]+(?:property|name)="' + name + '"[^>]+content="([^"]*)"'))?.[1] ?? "";
        const imageUrl = new URL(meta("og:image"), "https://mrwallpaper.org").toString();
        const image = await fetch(imageUrl);
        const bytes = Buffer.from(await image.arrayBuffer());
        const type = image.headers.get("content-type") ?? "";
        const before = { title: meta("og:title"), description: meta("description"), imageUrl, type, size: bytes.length };
        if (!type.startsWith("image/") || bytes.length > 2_000_000) return Response.json({ before, error: "image" });
        const result = await requestWallpaperSeoCandidate({
          ai,
          apiKey: process.env.OPENAI_API_KEY?.trim() ?? "",
          developerPrompt: buildWallpaperSeoDeveloperPrompt({ supports4k: false, field: "all", contentType: "wallpaper" }),
          userText: "Content type: wallpaper.\nDevice: phone\nTitle: \nDescription: \nTags: \nAlt text: \nPrimary keyword: \nCategory ID: \n\nAllowed categories:\n" + CATEGORIES.map((c) => c.id + ": " + c.name).join("\n"),
          imageDataUrl: "data:" + type + ";base64," + bytes.toString("base64"),
          field: "all",
          categories: CATEGORIES,
        });
        return Response.json({ before, result });
      },
    },
  },
});
