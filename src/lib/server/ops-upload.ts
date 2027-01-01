import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { inferDeviceType, type DeviceType } from "@/lib/device";
import { SHA256 } from "@/lib/hash";
import { sniffImage } from "@/lib/media";
import { slugify } from "@/lib/seo";
import type { Category } from "@/lib/types";
import { sha256Buffer } from "./dupes";
import { publishWallpaper, type PublishFile } from "./publish-wallpaper";
import { fetchCategories, WALLPAPER_ONLY_SQL } from "./queries";
import { isOwnInboxKey, itemPictureKeys, persistPlateMedia, storeItemFiles } from "./storage";
import { isShowing, validBlur } from "@/lib/pro/catalog";
import { findSeoConflicts, MAX_BATCH, wordSimilarity } from "@/lib/bulk-upload";
import { MAX_ORIGINAL_BYTES } from "@/lib/upload-limit";
import { buildWallpaperSeoFields, normalizeTag, trimAtWord } from "@/lib/wallpaper-seo";
import {
  buildWallpaperSeoCatalogContext,
  buildWallpaperSeoDeveloperPrompt,
  MRWALLPAPER_AI_CONTEXT_VERSION,
  SEO_AI,
} from "@/lib/mrwallpaper-ai";
import { notifyTasteSubscribersForWallpaper } from "./notify";
import { invalidatePublicContent } from "./public-cache";

const MAX_PREVIEW = MAX_ORIGINAL_BYTES;
const MAX_THUMB = 800_000;
const MAX_TAGS = 18;
const MAX_SEO_IMAGE_DATA_URL = 2_750_000;

export type GeneratedWallpaperSeo = {
  title: string;
  description: string;
  tags: string[];
  altText: string;
  primaryKeyword: string;
  categoryId: string;
};

export type SeoField = "all" | "title" | "description" | "tags" | "altText" | "primaryKeyword";
export type CatalogContentType = "wallpaper" | "pfp" | "banner";

function parseContentType(value: unknown): CatalogContentType {
  return value === "pfp" || value === "banner" ? value : "wallpaper";
}

/** SQL filter that keeps each kind's duplicate and SEO checks within its own kind. */
function contentTypeSql(contentType: CatalogContentType): string {
  if (contentType === "pfp") return "w.canonical_path like '/pfp/%'";
  if (contentType === "banner") return "w.canonical_path like '/banner/%'";
  return WALLPAPER_ONLY_SQL;
}

export type SeoConflict = { kind: "keyword" | "title"; message: string; wallpaperId: string };

class ForbiddenError extends Error {
  readonly status = 403;
  constructor() {
    super("Forbidden");
    this.name = "ForbiddenError";
  }
}

async function requireAdmin(userId: string): Promise<Sql> {
  const sql = await getSql();
  const rows = await sql.query<{ role: string; status: string }>(
    `select role, status from profiles where user_id = $1 limit 1`,
    [userId],
  );
  const row = rows[0];
  if (!row || row.role !== "admin" || row.status !== "active") throw new ForbiddenError();
  return sql;
}

async function requireActiveUser(userId: string): Promise<{ sql: Sql; role: string }> {
  const sql = await getSql();
  await sql.query(`insert into profiles (user_id) values ($1) on conflict (user_id) do nothing`, [userId]);
  const rows = await sql.query<{ role: string; status: string }>(
    `select role, status from profiles where user_id = $1 limit 1`,
    [userId],
  );
  const row = rows[0];
  if (!row || row.status !== "active") throw new ForbiddenError();
  return { sql, role: row.role || "user" };
}

function formString(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

async function formBuffer(form: FormData, key: string, max: number): Promise<Buffer | null> {
  const v = form.get(key);
  if (!(v instanceof Blob)) return null;
  if (v.size < 32 || v.size > max) return null;
  return Buffer.from(await v.arrayBuffer());
}

function formHex(form: FormData, key: string): string | null {
  const v = formString(form, key).toLowerCase();
  return SHA256.test(v) ? v : null;
}

function formDevice(form: FormData, width: number, height: number): DeviceType {
  const raw = formString(form, "deviceType");
  if (raw === "phone" || raw === "tablet" || raw === "both") return raw;
  return inferDeviceType(width, height);
}

function formContentType(form: FormData): CatalogContentType {
  return parseContentType(formString(form, "contentType"));
}

function aspectLabel(w: number, h: number): string {
  if (!w || !h) return "1:1";
  const r = w / h;
  const presets: [number, string][] = [
    [9 / 16, "9:16"], [16 / 9, "16:9"], [1, "1:1"], [4 / 3, "4:3"],
    [3 / 4, "3:4"], [3 / 2, "3:2"], [2 / 3, "2:3"], [21 / 9, "21:9"], [9 / 21, "9:21"],
  ];
  const hit = presets.find(([v]) => Math.abs(r - v) < 0.045);
  return hit ? hit[1] : `${w}:${h}`;
}

function slugifyTag(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function parseTags(form: FormData): string[] {
  const raw = formString(form, "tags");
  const values = raw.split(",");
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const name = normalizeTag(value);
    if (name.length < 2) continue;
    const slug = slugifyTag(name);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(name);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export const getOpsUploadMeta = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ categories: Category[] }> => {
    await requireAdmin(context.userId);
    return { categories: await fetchCategories() };
  });

export const getCommunityUploadMeta = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ categories: Category[]; aiDailyLimit: number }> => {
    await requireActiveUser(context.userId);
    return { categories: await fetchCategories(), aiDailyLimit: 8 };
  });


function seoTagOverlap(current: string | undefined, generated: string[]): number {
  const left = new Set(
    (current || "")
      .split(",")
      .map((tag) => normalizeTag(tag))
      .filter((tag) => tag.length >= 2),
  );
  const right = new Set(generated.map((tag) => normalizeTag(tag)).filter((tag) => tag.length >= 2));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const tag of left) if (right.has(tag)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

function seoRegenerationTooSimilar(
  data: {
    title?: string;
    description?: string;
    tags?: string;
    altText?: string;
    primaryKeyword?: string;
  },
  generated: GeneratedWallpaperSeo,
  field: SeoField,
): boolean {
  const titleSimilarity = wordSimilarity(data.title || "", generated.title || "");
  const descriptionSimilarity = wordSimilarity(data.description || "", generated.description || "");
  const altSimilarity = wordSimilarity(data.altText || "", generated.altText || "");
  const keywordSimilarity = wordSimilarity(data.primaryKeyword || "", generated.primaryKeyword || "");
  const tagsSimilarity = seoTagOverlap(data.tags, generated.tags || []);

  if (field === "title") return titleSimilarity >= 0.72;
  if (field === "description") return descriptionSimilarity >= 0.82;
  if (field === "altText") return altSimilarity >= 0.82;
  if (field === "primaryKeyword") return keywordSimilarity >= 0.72;
  if (field === "tags") return tagsSimilarity >= 0.65;

  const tooClose = [
    titleSimilarity >= 0.78,
    descriptionSimilarity >= 0.86,
    altSimilarity >= 0.86,
    keywordSimilarity >= 0.78,
    tagsSimilarity >= 0.7,
  ].filter(Boolean).length;
  return (titleSimilarity >= 0.82 && keywordSimilarity >= 0.82) || tooClose >= 3;
}

export type SeoAi = (typeof SEO_AI)[keyof typeof SEO_AI];

type SeoModelCall =
  | { ok: true; parsed: GeneratedWallpaperSeo; usage?: { input_tokens?: number; output_tokens?: number } }
  | { ok: false; status: number; detail: string };

export async function requestWallpaperSeoCandidate(input: {
  ai: SeoAi;
  apiKey: string;
  developerPrompt: string;
  userText: string;
  imageDataUrl: string;
  field: SeoField;
  categories: Category[];
}): Promise<SeoModelCall> {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify({
      model: input.ai.model,
      reasoning: { effort: input.ai.effort },
      // Thinking counts against this limit too.
      max_output_tokens: (input.field === "all" ? 700 : 300) + (input.ai.effort === "none" ? 0 : 1_800),
      store: false,
      input: [
        {
          role: "developer",
          content: [{ type: "input_text", text: input.developerPrompt }],
        },
        {
          role: "user",
          content: [
            { type: "input_text", text: input.userText },
            { type: "input_image", image_url: input.imageDataUrl, detail: "high" },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "wallpaper_seo",
          strict: true,
          schema: {
            type: "object",
            properties: {
              primaryKeyword: { type: "string" },
              title: { type: "string" },
              description: { type: "string" },
              tags: { type: "array", items: { type: "string" }, minItems: 12, maxItems: 18 },
              altText: { type: "string" },
              categoryId: { type: "string", enum: input.categories.map((category) => category.id) },
            },
            required: ["primaryKeyword", "title", "description", "tags", "altText", "categoryId"],
            additionalProperties: false,
          },
        },
      },
    }),
  });

  if (!response.ok) {
    return { ok: false, status: response.status, detail: (await response.text()).slice(0, 500) };
  }

  const body = (await response.json()) as {
    output?: unknown;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const outputText = (Array.isArray(body.output) ? body.output : [])
    .flatMap((item) => item?.type === "message" && Array.isArray(item.content) ? item.content : [])
    .filter((part) => part?.type === "output_text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("");

  return {
    ok: true,
    parsed: JSON.parse(outputText || "{}") as GeneratedWallpaperSeo,
    usage: body.usage,
  };
}

export const generateWallpaperSeo = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    imageDataUrl: string;
    title?: string;
    description?: string;
    tags?: string;
    altText?: string;
    primaryKeyword?: string;
    categoryId?: string;
    deviceType?: DeviceType;
    width: number;
    height: number;
    field?: SeoField;
    regenerate?: boolean;
    variationIndex?: number;
    contentType?: CatalogContentType;
  }) => input)
  .handler(async ({ context, data }) => {
    const { sql, role } = await requireActiveUser(context.userId);
    if (role !== "admin") {
      const recent = await sql.query<{ n: number }>(
        `select count(*)::int as n from ai_generation_events
         where user_id = $1 and kind = 'wallpaper_seo'
           and created_at > now() - interval '1 day'`,
        [context.userId],
      );
      if ((recent[0]?.n ?? 0) >= 8) {
        return {
          ok: false as const,
          code: "rate_limit" as const,
          error: "You have used today’s AI metadata allowance. You can still submit by filling the details manually.",
        };
      }
    }
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) return { ok: false as const, code: "missing_key" as const, error: "Add OPENAI_API_KEY in Vercel to enable SEO generation." };
    if (!data.imageDataUrl.startsWith("data:image/") || data.imageDataUrl.length > MAX_SEO_IMAGE_DATA_URL) {
      return { ok: false as const, error: "This image preview could not be analyzed." };
    }

    const categories = await fetchCategories();
    if (categories.length === 0) return { ok: false as const, error: "No categories are available." };
    const categoryOptions = categories.map((category) => `${category.id}: ${category.name}`).join("\n");
    const supports4k = Math.max(data.width, data.height) >= 3840 && Math.min(data.width, data.height) >= 2160;
    const field = data.field || "all";
    const ai = role === "admin" ? SEO_AI.admin : SEO_AI.member;
    const contentType: CatalogContentType = parseContentType(data.contentType);
    const catalogRows = await sql.query<{ title: string; primary_keyword: string | null }>(
      `select w.title, w.primary_keyword
       from wallpapers w
       where w.status = 'approved'
         and ${contentTypeSql(contentType)}
       order by w.published_at desc nulls last
       limit 120`,
    );
    const catalogContext = buildWallpaperSeoCatalogContext(
      catalogRows.map((row) => ({ title: row.title, primaryKeyword: row.primary_keyword })),
      80,
    );
    const variationIndex = Math.max(1, Math.min(20, Number(data.variationIndex) || 1));
    const developerPrompt = buildWallpaperSeoDeveloperPrompt({
      supports4k,
      field,
      catalogContext,
      regenerate: Boolean(data.regenerate),
      variationIndex,
      contentType,
    });
    const userText = `Content type: ${contentType === "pfp" ? "profile picture (PFP)" : contentType === "banner" ? "TikTok profile banner (wide)" : "wallpaper"}.\nResolution: ${data.width} × ${data.height}.\nDevice: ${data.deviceType || "unknown"}\n${data.regenerate ? "The current requested field value below was rejected. Treat it as an example to avoid repeating, not as the desired answer.\n" : ""}Title: ${data.title?.trim() || ""}\nDescription: ${data.description?.trim() || ""}\nTags: ${data.tags?.trim() || ""}\nAlt text: ${data.altText?.trim() || ""}\nPrimary keyword: ${data.primaryKeyword?.trim() || ""}\nCategory ID: ${data.categoryId || ""}\n\nAllowed categories:\n${categoryOptions}`;

    try {
      let modelCall = await requestWallpaperSeoCandidate({
        ai,
        apiKey,
        developerPrompt,
        userText,
        imageDataUrl: data.imageDataUrl,
        field,
        categories,
      });
      if (!modelCall.ok) {
        console.error("[ops-upload] OpenAI SEO", modelCall.status, modelCall.detail);
        if (modelCall.status === 429) {
          return { ok: false as const, code: "rate_limit" as const, error: "OpenAI quota or rate limit reached. Try again shortly or check API billing." };
        }
        return { ok: false as const, code: "api_error" as const, error: "OpenAI could not generate SEO. Please try again." };
      }

      let parsed = modelCall.parsed;
      let usage = modelCall.usage;
      let diversityRetry = false;

      if (data.regenerate && seoRegenerationTooSimilar(data, parsed, field)) {
        diversityRetry = true;
        const retryPrompt =
          buildWallpaperSeoDeveloperPrompt({
            supports4k,
            field,
            catalogContext,
            regenerate: true,
            variationIndex: Math.min(20, variationIndex + 1),
            contentType,
          }) +
          "\n\nAUTOMATIC DIVERSITY RETRY\n- The previous regeneration candidate was still too similar to the rejected value. Produce a clearly different alternative now.\n- Change the phrasing, structure, and search angle more substantially while remaining faithful to the image.\n- Do not merely swap one adjective, reorder words, or repeat most of the same tags.";

        modelCall = await requestWallpaperSeoCandidate({
          ai,
          apiKey,
          developerPrompt: retryPrompt,
          userText,
          imageDataUrl: data.imageDataUrl,
          field,
          categories,
        });
        if (!modelCall.ok) {
          console.error("[ops-upload] OpenAI SEO diversity retry", modelCall.status, modelCall.detail);
          if (modelCall.status === 429) {
            return { ok: false as const, code: "rate_limit" as const, error: "OpenAI quota or rate limit reached. Try again shortly or check API billing." };
          }
          return { ok: false as const, code: "api_error" as const, error: "OpenAI could not generate a different alternative. Please try again." };
        }
        parsed = modelCall.parsed;
        usage = modelCall.usage;
      }

      if (data.regenerate && seoRegenerationTooSimilar(data, parsed, field)) {
        return {
          ok: false as const,
          code: "too_similar" as const,
          error: "The AI alternative was still too similar, so it was not applied. Press Regenerate again for another version.",
        };
      }

      const categoryId = categories.some((category) => category.id === parsed.categoryId)
        ? parsed.categoryId
        : categories[0].id;
      const cleanTags = Array.from(
        new Set((parsed.tags || []).map(normalizeTag).filter((tag) => tag.length >= 2)),
      ).slice(0, MAX_TAGS);
      if (
        typeof parsed.title !== "string" ||
        typeof parsed.description !== "string" ||
        typeof parsed.altText !== "string" ||
        typeof parsed.primaryKeyword !== "string" ||
        cleanTags.length < 12
      ) {
        return { ok: false as const, code: "malformed_output" as const, error: "OpenAI returned incomplete details. Please try again." };
      }
      console.info("[ops-upload] OpenAI SEO usage", {
        model: ai.model,
        field,
        regenerate: Boolean(data.regenerate),
        variationIndex,
        diversityRetry,
        contextVersion: MRWALLPAPER_AI_CONTEXT_VERSION,
        ...usage,
      });
      if (role !== "admin") {
        await sql.query(
          `insert into ai_generation_events (id, user_id, kind) values ($1, $2, 'wallpaper_seo')`,
          [crypto.randomUUID(), context.userId],
        );
      }
      return {
        ok: true as const,
        seo: {
          title: trimAtWord(parsed.title, 60),
          description: buildWallpaperSeoFields({
            title: parsed.title,
            description: parsed.description,
            primaryKeyword: parsed.primaryKeyword,
          }).seoDescription,
          tags: cleanTags,
          altText: trimAtWord(parsed.altText, 180),
          primaryKeyword: buildWallpaperSeoFields({
            title: parsed.title,
            description: parsed.description,
            primaryKeyword: parsed.primaryKeyword,
          }).primaryKeyword,
          categoryId,
        } satisfies GeneratedWallpaperSeo,
      };
    } catch (error) {
      console.error("[ops-upload] SEO generation", error);
      return { ok: false as const, code: "malformed_output" as const, error: "SEO generation failed. Please try again." };
    }
  });

export const checkWallpaperSeoConflicts = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    title: string;
    primaryKeyword: string;
    excludeWallpaperId?: string;
    contentType?: CatalogContentType;
  }) => input)
  .handler(async ({ context, data }): Promise<{ conflicts: SeoConflict[] }> => {
    const sql = await requireAdmin(context.userId);
    const contentType: CatalogContentType = parseContentType(data.contentType);
    const rows = await sql.query<{ id: string; title: string; primary_keyword: string | null }>(
      `select w.id, w.title, w.primary_keyword
       from wallpapers w
       where ($1 = '' or w.id <> $1)
         and ${contentTypeSql(contentType)}`,
      [data.excludeWallpaperId || ""],
    );
    const conflicts: SeoConflict[] = [];
    const keyword = data.primaryKeyword.trim();
    const keywordMatch = keyword ? rows.find((row) => row.primary_keyword && wordSimilarity(keyword, row.primary_keyword) >= 0.8) : undefined;
    if (keywordMatch) conflicts.push({ kind: "keyword", wallpaperId: keywordMatch.id, message: `Primary keyword is very similar to “${keywordMatch.primary_keyword}”.` });
    const titleMatch = data.title.trim() ? rows.find((row) => wordSimilarity(data.title, row.title) >= 0.8) : undefined;
    if (titleMatch) conflicts.push({ kind: "title", wallpaperId: titleMatch.id, message: `Title is very similar to “${titleMatch.title}”.` });
    return { conflicts };
  });

/** The same check for a whole batch, in one read. Answers a message per clashing item. */
export const checkBatchSeoConflicts = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    items: Array<{ id: string; title: string; primaryKeyword: string; contentType: CatalogContentType }>;
  }) => input)
  .handler(async ({ context, data }): Promise<{ conflicts: Record<string, string> }> => {
    const sql = await requireAdmin(context.userId);
    // now() keeps the answer out of the database's one-minute read cache.
    const rows = await sql.query<{ id: string; title: string; primary_keyword: string | null; canonical_path: string | null }>(
      `select id, title, primary_keyword, canonical_path from wallpapers where now() is not null`,
    );
    return {
      conflicts: findSeoConflicts(
        data.items.slice(0, MAX_BATCH).map((item) => ({ ...item, contentType: parseContentType(item.contentType) })),
        rows.map((row) => ({
          id: row.id,
          title: row.title,
          primaryKeyword: row.primary_keyword || "",
          contentType: row.canonical_path?.startsWith("/pfp/")
            ? "pfp"
            : row.canonical_path?.startsWith("/banner/")
              ? "banner"
              : "wallpaper",
        })),
      ),
    };
  });

export const listMyWallpaperSubmissions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { sql } = await requireActiveUser(context.userId);
    const rows = await sql.query<{
      id: string;
      title: string;
      status: string;
      thumbnail_path: string;
      published_wallpaper_id: string | null;
      review_note: string | null;
      created_at: string;
    }>(
      `select id, title, status, thumbnail_path, published_wallpaper_id, review_note,
              created_at::text as created_at
       from wallpaper_submissions
       where user_id = $1
       order by created_at desc
       limit 30`,
      [context.userId],
    );
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        thumbnailUrl: row.thumbnail_path,
        publishedWallpaperId: row.published_wallpaper_id,
        reviewNote: row.review_note,
        createdAt: row.created_at,
      })),
    };
  });

export const checkCommunityWallpaperDuplicate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { fileSha256: string; sourceSha256: string }) => input)
  .handler(async ({ context, data }) => {
    const { sql } = await requireActiveUser(context.userId);
    if (!SHA256.test(data.fileSha256) || !SHA256.test(data.sourceSha256)) {
      return { duplicate: false as const };
    }
    const existing = await sql.query<{ id: string }>(
      `select id from wallpapers
       where sha256 = $1 or source_sha256 = $2
       limit 1`,
      [data.fileSha256, data.sourceSha256],
    );
    if (existing[0]) return { duplicate: true as const };
    const pending = await sql.query<{ id: string }>(
      `select id from wallpaper_submissions
       where (sha256 = $1 or source_sha256 = $2)
         and status in ('pending', 'approved')
       limit 1`,
      [data.fileSha256, data.sourceSha256],
    );
    return { duplicate: Boolean(pending[0]) };
  });

export const uploadCommunityWallpaperSubmission = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    if (typeof FormData !== "undefined" && input instanceof FormData) return input;
    throw new Error("Expected FormData");
  })
  .handler(async ({ context, data }) => {
    const { sql } = await requireActiveUser(context.userId);
    const rightsConfirmed = formString(data, "rightsConfirmed") === "true";
    if (!rightsConfirmed) return { ok: false as const, error: "rights" as const };

    const title = formString(data, "title");
    const description = formString(data, "description").slice(0, 280);
    const altText = formString(data, "altText").slice(0, 180) || title;
    const primaryKeyword = formString(data, "primaryKeyword").slice(0, 80);
    const categoryId = formString(data, "categoryId");
    const tagNames = parseTags(data);
    if (title.length < 2 || title.length > 60) return { ok: false as const, error: "title" as const };

    const categories = await fetchCategories();
    if (!categories.some((category) => category.id === categoryId)) {
      return { ok: false as const, error: "category" as const };
    }

    const originalKey = formString(data, "originalKey");
    // The browser sends back the key it was given by /api/studio-original.
    // Accept it only when it is this member's own staged upload, so a crafted
    // key cannot claim another member's file or an already published one.
    if (!originalKey || !isOwnInboxKey(originalKey, context.userId)) {
      return { ok: false as const, error: "image" as const };
    }
    const preview = await formBuffer(data, "preview", MAX_PREVIEW);
    const thumb = await formBuffer(data, "thumb", MAX_THUMB);
    if (!preview || !thumb) return { ok: false as const, error: "image" as const };

    const width = Number(formString(data, "width")) || 0;
    const height = Number(formString(data, "height")) || 0;
    const originalBytes = Number(formString(data, "bytes")) || 0;
    const mime = formString(data, "mime") || "image/jpeg";
    const format = (formString(data, "format") || "jpg") as "jpg" | "png" | "webp";
    const previewMeta = sniffImage(preview);
    const thumbMeta = sniffImage(thumb);
    if (width < 8 || height < 8 || !previewMeta || !thumbMeta) {
      return { ok: false as const, error: "image" as const };
    }

    const fileSha = formHex(data, "fileSha256") ?? sha256Buffer(preview);
    const sourceSha = formHex(data, "sourceSha256") ?? fileSha;
    const existing = await sql.query<{ id: string }>(
      `select id from wallpapers where sha256 = $1 or source_sha256 = $2 limit 1`,
      [fileSha, sourceSha],
    );
    const existingSubmission = await sql.query<{ id: string }>(
      `select id from wallpaper_submissions
       where (sha256 = $1 or source_sha256 = $2)
         and status in ('pending', 'approved')
       limit 1`,
      [fileSha, sourceSha],
    );
    if (existing[0] || existingSubmission[0]) {
      return { ok: false as const, error: "duplicate" as const };
    }

    const submissionId = "s" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const stored = await persistPlateMedia(sql, {
      wallpaperId: submissionId,
      original: Buffer.alloc(0),
      originalKey,
      originalBytes,
      preview,
      thumb,
      mime,
      format,
      width,
      height,
      previewWidth: previewMeta.width,
      previewHeight: previewMeta.height,
      thumbWidth: thumbMeta.width,
      thumbHeight: thumbMeta.height,
    });

    await sql.query(
      `insert into wallpaper_submissions
         (id, user_id, title, description, category_id, tags, alt_text, primary_keyword,
          device_type, width, height, file_size_bytes, format, mime, sha256, source_sha256,
          original_path, preview_path, thumbnail_path, preview_width, preview_height,
          preview_bytes, thumbnail_width, thumbnail_height, thumbnail_bytes,
          rights_confirmed, ai_generated, status, created_at, updated_at)
       values
         ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14,
          $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27,
          'pending', now(), now())`,
      [
        submissionId,
        context.userId,
        title,
        description,
        categoryId,
        JSON.stringify(tagNames),
        altText,
        primaryKeyword,
        formDevice(data, width, height),
        width,
        height,
        originalBytes,
        format,
        mime,
        fileSha,
        sourceSha,
        stored.originalPath,
        stored.previewPath,
        stored.thumbPath,
        previewMeta.width,
        previewMeta.height,
        preview.length,
        thumbMeta.width,
        thumbMeta.height,
        thumb.length,
        true,
        formString(data, "aiGenerated") === "true",
      ],
    );

    return { ok: true as const, id: submissionId, status: "pending" as const };
  });

/** Finish `work` after the answer has gone out on Cloudflare; elsewhere, before it. */
async function afterResponse(work: () => Promise<void>): Promise<void> {
  if (__DEPLOY_TARGET__ !== "cloudflare") return work();
  const { waitUntil } = await import(/* @vite-ignore */ "cloudflare:workers");
  waitUntil(work());
}

/** What an early upload needs besides the wallpaper itself. Null when it should simply go to everyone. */
async function membersFirst(data: FormData) {
  const blur = formString(data, "blur");
  const marked = await formBuffer(data, "marked", MAX_THUMB);
  if (!marked || sniffImage(marked)?.mime !== "image/jpeg" || !validBlur(blur)) return null;
  const { proStore } = await import("./pro.server");
  const store = await proStore();
  const catalog = await store?.catalog().catch(() => null);
  if (!store || !catalog || !isShowing(catalog)) return null;
  const { giveMembersFirst } = await import("./pro-gallery.server");
  const mark = Number(formString(data, "mark")) || 0;
  type Design = Omit<Parameters<typeof giveMembersFirst>[1], "blur" | "mark">;
  return { give: (design: Design) => giveMembersFirst(store, { ...design, mark, blur }, new Uint8Array(marked).buffer) };
}

export const uploadOpsWallpaper = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    if (typeof FormData !== "undefined" && input instanceof FormData) return input;
    throw new Error("Expected FormData");
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const originalKey = formString(data, "originalKey");
    // One id per staged original, so a publish that is sent twice is one item.
    const wallpaperId = `w${sha256Buffer(Buffer.from(originalKey)).slice(0, 12)}`;
    // now() keeps these answers out of the database's one-minute read cache.
    const [[caller], cats] = await Promise.all([
      sql.query<{ role: string; status: string; slug: string | null; access: string | null; duplicate: string | null }>(
        `select role, status, (select slug from wallpapers where id = $2) as slug,
                (select access_type from wallpapers where id = $2) as access,
                (select id from wallpapers where (sha256 = $3 or source_sha256 = $4) and id <> $2 limit 1) as duplicate
         from profiles where user_id = $1 and now() is not null limit 1`,
        [context.userId, wallpaperId, formHex(data, "fileSha256") ?? "", formHex(data, "sourceSha256") ?? ""],
      ),
      fetchCategories(),
    ]);
    if (!caller || caller.role !== "admin" || caller.status !== "active") throw new ForbiddenError();
    const title = formString(data, "title");
    const description = formString(data, "description").slice(0, 280);
    const altText = formString(data, "altText").slice(0, 180) || title;
    const categoryId = formString(data, "categoryId");
    const tagNames = parseTags(data);
    const contentType = formContentType(data);
    /** Members first, when the admin wants that and Pro is open at this moment. */
    const members = contentType === "wallpaper" && formString(data, "early") === "1" ? await membersFirst(data) : null;
    const seo = buildWallpaperSeoFields({
      title,
      description,
      primaryKeyword: formString(data, "primaryKeyword"),
      contentType,
    });
    if (title.length < 2 || title.length > 60) return { ok: false as const, error: "title" };

    if (!cats.some((c) => c.id === categoryId)) return { ok: false as const, error: "category" };

    if (!originalKey || !isOwnInboxKey(originalKey, context.userId)) {
      return { ok: false as const, error: "image" };
    }
    const category = cats.find((item) => item.id === categoryId)!;
    /** Shows it: to members now and everyone on its day, or to everyone at once. */
    const release = async (slug: string, kept: boolean): Promise<{ ok: true; id: string; slug: string; contentType: CatalogContentType; early: boolean }> => {
      const { previewKey, thumbKey } = itemPictureKeys(wallpaperId);
      const early =
        kept &&
        (await members!.give({
          // Its own number, so nothing a visitor sees gives away where the files are.
          id: sha256Buffer(Buffer.from(`early ${originalKey}`)).slice(0, 16),
          title,
          named: true,
          width: Math.round(Number(formString(data, "width")) || 0),
          height: Math.round(Number(formString(data, "height")) || 0),
          bytes: Number(formString(data, "bytes")) || 0,
          mime: formString(data, "mime") || "image/jpeg",
          page: {
            about: description,
            alt: altText,
            seoTitle: seo.seoTitle,
            keyword: seo.primaryKeyword,
            device: formDevice(data, Number(formString(data, "width")), Number(formString(data, "height"))),
            category: { id: category.id, name: category.name, slug: category.slug },
          },
          addedAt: Date.now(),
          from: { wallpaperId, path: `/wallpaper/${slug}`, files: [originalKey, previewKey, thumbKey], moved: false },
        }));
      // The gallery and its followers hear of an early one on the day it opens.
      if (!early) {
        await invalidatePublicContent("uploadOpsWallpaper");
        if (contentType === "wallpaper") {
          await afterResponse(async () => {
            // Pictures published together land first, so each one counts them all.
            if (__DEPLOY_TARGET__ === "cloudflare") await new Promise((resolve) => setTimeout(resolve, 2_000));
            await notifyTasteSubscribersForWallpaper({
              wallpaperId,
              categoryId,
              categoryName: category.name,
              categorySlug: category.slug,
            }).catch((error) => console.error("[push] new wallpaper", error));
          });
        }
      }
      return { ok: true, id: wallpaperId, slug, contentType, early };
    };
    if (caller.slug) {
      // Sent twice. One that was saved but never shown to anyone is finished here.
      if (caller.access !== "premium") return { ok: true as const, id: wallpaperId, slug: caller.slug, contentType, early: false };
      if (members) return release(caller.slug, true);
      const { showLeftOut } = await import("./pro-gallery.server");
      return (await showLeftOut(wallpaperId))
        ? release(caller.slug, false)
        : { ok: true as const, id: wallpaperId, slug: caller.slug, contentType, early: true };
    }
    if (caller.duplicate) return { ok: false as const, error: "duplicate" };
    const preview = await formBuffer(data, "preview", MAX_PREVIEW);
    const thumb = await formBuffer(data, "thumb", MAX_THUMB);
    if (!preview || !thumb) return { ok: false as const, error: "image" };

    const width = Number(formString(data, "width")) || 0;
    const height = Number(formString(data, "height")) || 0;
    const originalBytes = Number(formString(data, "bytes")) || 0;
    const mime = formString(data, "mime") || "image/jpeg";
    const format = (formString(data, "format") || "jpg") as "jpg" | "png" | "webp";
    const previewMeta = sniffImage(preview);
    const thumbMeta = sniffImage(thumb);
    if (width < 8 || height < 8 || !previewMeta || !thumbMeta) {
      return { ok: false as const, error: "image" };
    }
    if (contentType === "pfp") {
      const ratio = width / height;
      if (ratio < 0.98 || ratio > 1.02) {
        return { ok: false as const, error: "pfp_shape" as const };
      }
    }
    // Banners are wide images (TikTok profile background / 3-post split).
    if (contentType === "banner" && width / height < 1.4) {
      return { ok: false as const, error: "banner_shape" as const };
    }

    const fileSha = formHex(data, "fileSha256") ?? sha256Buffer(preview);
    const sourceSha = formHex(data, "sourceSha256") ?? fileSha;
    // Files already in storage only need rows, saved with the item itself.
    const kept = await storeItemFiles({ itemId: wallpaperId, originalKey, preview, thumb }).catch((err) => {
      console.error("[ops-upload] storage failed, using database", err);
      return null;
    });
    const stored = kept ?? (await persistPlateMedia(sql, {
      wallpaperId,
      original: Buffer.alloc(0),
      originalKey,
      originalBytes,
      preview,
      thumb,
      mime,
      format,
      width,
      height,
      previewWidth: previewMeta.width,
      previewHeight: previewMeta.height,
      thumbWidth: thumbMeta.width,
      thumbHeight: thumbMeta.height,
    }));
    const files: PublishFile[] = kept
      ? [
          { id: kept.originalId, mime, bytes: originalBytes, width, height, key: kept.originalKey },
          { id: kept.previewId, mime: "image/jpeg", bytes: preview.length, width: previewMeta.width, height: previewMeta.height, key: kept.previewKey },
          { id: kept.thumbId, mime: "image/jpeg", bytes: thumb.length, width: thumbMeta.width, height: thumbMeta.height, key: kept.thumbKey },
        ]
      : [];

    // Files kept in the database instead of storage can't wait for members only.
    const early = members !== null && kept !== null;
    const saved = await publishWallpaper(sql, {
      id: wallpaperId,
      title,
      description,
      categoryId,
      width,
      height,
      bytes: originalBytes,
      format,
      mime,
      aspect: aspectLabel(width, height),
      deviceType: formDevice(data, width, height),
      sha256: fileSha,
      sourceSha256: sourceSha,
      slugBase: slugify(title),
      pathPrefix: contentType === "wallpaper" ? null : `/${contentType}/`,
      altText,
      primaryKeyword: seo.primaryKeyword,
      seoTitle: seo.seoTitle,
      seoDescription: seo.seoDescription,
      thumb: { path: stored.thumbPath, width: thumbMeta.width, height: thumbMeta.height, bytes: thumb.length },
      preview: { path: stored.previewPath, width: previewMeta.width, height: previewMeta.height, bytes: preview.length },
      originalPath: stored.originalPath,
      files,
      tags: tagNames.map((name) => {
        const slug = slugifyTag(name);
        return { id: `tag-${slug}`, slug, name };
      }),
      early,
    });
    if (!saved.ok) return saved;
    return release(saved.slug, early);
  });

