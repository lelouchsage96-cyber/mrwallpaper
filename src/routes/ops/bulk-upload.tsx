import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Check,
  Images,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { askForEarly, EarlySwitch } from "@/components/ops/pro-switch";
import { Button } from "@/components/ui/button";
import { knownName } from "@/lib/pro/known-names";
import type { ProPicks } from "@/lib/server/pro";
import { checkBatchSeoConflicts, generateWallpaperSeo, getOpsUploadMeta, getProPicks, uploadOpsWallpaper } from "@/lib/upload-sample-actions";
import { Input } from "@/components/ui/input";
import { getBearerToken } from "@/lib/auth/client";
import {
  createBudget,
  MAX_BATCH,
  PREPARE_AT_ONCE,
  PREPARE_PIXELS,
  PUBLISH_AT_ONCE,
  runPool,
  SEO_AT_ONCE,
  UNKNOWN_PIXELS,
} from "@/lib/bulk-upload";
import { inferDeviceType, type DeviceType } from "@/lib/device";
import { encodePlate } from "@/lib/encode-plate";
import { sha256Blob } from "@/lib/hash";
import { sniffImage } from "@/lib/media";
import type { CatalogContentType } from "@/lib/server/ops-upload";
import type { Category } from "@/lib/types";

export const Route = createFileRoute("/ops/bulk-upload")({ component: OpsBulkUploadPage });

/** PFPs must be square and banners wide; wallpapers take any shape. */
function shapeProblem(contentType: CatalogContentType, width: number, height: number): string | null {
  const ratio = width / height;
  if (contentType === "pfp" && (ratio < 0.98 || ratio > 1.02)) {
    return "PFPs should be square (1:1). Choose a square image or change the content type.";
  }
  if (contentType === "banner" && ratio < 1.4) {
    return "Banners should be wide (about 27:16, e.g. 3240 × 1920). Choose a wide image or change the content type.";
  }
  return null;
}

type Encoded = Awaited<ReturnType<typeof encodePlate>>;
type ItemStatus = "processing" | "ready" | "seo" | "publishing" | "published" | "error";

type BatchItem = {
  id: string;
  file: File;
  encoded: Encoded | null;
  selected: boolean;
  title: string;
  description: string;
  categoryId: string;
  tags: string;
  altText: string;
  primaryKeyword: string;
  deviceType: DeviceType;
  contentType: CatalogContentType;
  status: ItemStatus;
  message: string | null;
  allowSeoConflict: boolean;
  slug: string | null;
  seoGenerationPass: number;
  /** Fingerprint of the file, to spot the same picture twice. */
  sha256: string | null;
  /** Where the original was stored, so a retry doesn't send it again. */
  originalKey: string | null;
  /** Failed on the way, so trying again as it is can work. */
  retryable: boolean;
  /** Early access, where the admin changed it. Otherwise the setting in Admin, Pro decides. */
  early: boolean | null;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Send the whole original in one request. A dropped connection or a busy server is tried again. */
async function putOriginal(file: File): Promise<string | null> {
  if (file.size >= 0) return "sample";
  const token = getBearerToken();
  const headers: Record<string, string> = {
    "content-type": "application/octet-stream",
    "x-file-type": file.type || "image/jpeg",
    "x-file-name": encodeURIComponent(file.name || "wallpaper.jpg"),
  };
  if (token) headers.authorization = `Bearer ${token}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt) await pause(attempt * 2_000);
    try {
      const response = await fetch("/api/ops-original", { method: "POST", headers, body: file });
      if (response.ok) return ((await response.json()) as { key?: string }).key ?? null;
      if (response.status < 500 && response.status !== 429) return null;
    } catch {
      // Connection lost: try again.
    }
  }
  return null;
}

/** Pixels of a picture, read from its first bytes without opening it. */
async function countPixels(file: File): Promise<number> {
  const size = sniffImage(new Uint8Array(await file.slice(0, 262_144).arrayBuffer()));
  return size ? size.width * size.height : UNKNOWN_PIXELS;
}

function filenameTitle(file: File): string {
  return file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

export function OpsBulkUploadPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [batchCategoryId, setBatchCategoryId] = useState("");
  const [batchDevice, setBatchDevice] = useState<"auto" | DeviceType>("auto");
  const [batchContentType, setBatchContentType] = useState<CatalogContentType>("wallpaper");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // The newest items, for work that outlasts the render it started in.
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    if (!working) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  const [picks, setPicks] = useState<ProPicks | null>(null);
  const isEarly = (item: BatchItem) => item.contentType === "wallpaper" && (item.early ?? picks?.earlyAll ?? true);
  useEffect(() => {
    void getProPicks().then(setPicks, () => undefined);
  }, []);

  useEffect(() => {
    void getOpsUploadMeta()
      .then((result) => {
        const firstCategoryId = result.categories[0]?.id ?? "";
        setCategories(result.categories);
        setBatchCategoryId(firstCategoryId);
        if (firstCategoryId) {
          setItems((current) =>
            current.map((item) => (item.categoryId ? item : { ...item, categoryId: firstCategoryId })),
          );
        }
      })
      .catch(() => setMessage("Could not load upload settings."));
  }, []);

  function updateItem(id: string, patch: Partial<BatchItem>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  async function addFiles(files: FileList | File[]) {
    const chosen = Array.from(files);
    const incoming = chosen.slice(0, Math.max(0, MAX_BATCH - items.length));
    if (!incoming.length) return;

    setWorking(true);
    setMessage(null);

    const added = incoming.map(
      (file): BatchItem => ({
        id: crypto.randomUUID(),
        file,
        encoded: null,
        selected: true,
        title: filenameTitle(file),
        description: "",
        categoryId: batchCategoryId || categories[0]?.id || "",
        tags: "",
        altText: "",
        primaryKeyword: "",
        deviceType: "phone",
        contentType: batchContentType,
        status: "processing",
        message: null,
        allowSeoConflict: false,
        slug: null,
        seoGenerationPass: 0,
        sha256: null,
        originalKey: null,
        retryable: false,
        early: null,
      }),
    );
    setItems((current) => [...current, ...added]);

    const seen = new Set(items.map((item) => item.sha256));
    const pixels = createBudget(PREPARE_PIXELS);
    let prepared = 0;
    await runPool(added, PREPARE_AT_ONCE, async ({ id, file }) => {
      const release = await pixels(await countPixels(file).catch(() => UNKNOWN_PIXELS));
      try {
        const encoded = await encodePlate(file);
        if (!encoded.ok) {
          updateItem(id, {
            encoded,
            status: "error",
            selected: false,
            message: "Use a JPG, PNG or WebP wallpaper within the upload limit.",
          });
          return;
        }
        const { width, height } = encoded.plate;
        const sha256 = await sha256Blob(file);
        const repeated = seen.has(sha256);
        seen.add(sha256);
        const problem = repeated ? "This image is already in this batch." : shapeProblem(batchContentType, width, height);
        updateItem(id, {
          encoded,
          sha256,
          deviceType: batchDevice === "auto" ? inferDeviceType(width, height) : batchDevice,
          status: problem ? "error" : "ready",
          ...(problem ? { selected: false, message: problem } : {}),
        });
      } catch {
        updateItem(id, {
          status: "error",
          selected: false,
          message: "Could not process this image.",
        });
      } finally {
        release();
        prepared += 1;
        if (added.length > 1) setMessage(`Prepared ${prepared} of ${added.length}…`);
      }
    });

    setWorking(false);
    setMessage(
      incoming.length < chosen.length
        ? `A batch can contain up to ${MAX_BATCH} wallpapers. ${chosen.length - incoming.length} extra files were not added.`
        : null,
    );
  }

  async function generateSeoFor(id: string): Promise<"done" | "failed" | "limit"> {
    const item = itemsRef.current.find((entry) => entry.id === id);
    if (!item?.encoded?.ok || item.status === "published") return "failed";

    const variationIndex = item.seoGenerationPass + 1;
    const regenerate = item.seoGenerationPass > 0;

    updateItem(id, { status: "seo", message: null });
    try {
      const request = {
        data: {
          imageDataUrl: item.encoded.plate.previewDataUrl,
          title: item.title,
          description: item.description,
          tags: item.tags,
          altText: item.altText,
          primaryKeyword: item.primaryKeyword,
          categoryId: item.categoryId,
          deviceType: item.deviceType,
          width: item.encoded.plate.width,
          height: item.encoded.plate.height,
          field: "all" as const,
          regenerate,
          variationIndex,
          contentType: item.contentType,
        },
      };
      let result = await generateWallpaperSeo(request);
      // Several at once can pass the AI's limit per minute. Wait and try again.
      for (const wait of [5_000, 15_000, 30_000]) {
        if (result.ok || result.code !== "rate_limit") break;
        await pause(wait);
        result = await generateWallpaperSeo(request);
      }

      if (!result.ok) {
        updateItem(id, { status: "error", message: result.error });
        return result.code === "rate_limit" ? "limit" : "failed";
      }

      updateItem(id, {
        title: result.seo.title,
        description: result.seo.description,
        tags: result.seo.tags.join(", "),
        altText: result.seo.altText,
        primaryKeyword: result.seo.primaryKeyword,
        categoryId: result.seo.categoryId,
        status: "ready",
        message: regenerate ? "SEO regenerated" : "SEO generated",
        allowSeoConflict: false,
        seoGenerationPass: variationIndex,
      });
      return "done";
    } catch {
      updateItem(id, { status: "error", message: "SEO generation failed." });
      return "failed";
    }
  }

  async function generateSelectedSeo() {
    const targets = items.filter(
      (item) => item.selected && item.encoded?.ok && item.status !== "published",
    );
    if (!targets.length) {
      setMessage("Select at least one ready wallpaper.");
      return;
    }

    setWorking(true);
    setMessage(`Generating SEO for ${targets.length} wallpaper${targets.length === 1 ? "" : "s"}…`);
    let completed = 0;
    let limited = false;
    await runPool(targets, SEO_AT_ONCE, async (item) => {
      if (limited) return;
      const outcome = await generateSeoFor(item.id);
      if (outcome === "limit") limited = true;
      if (outcome === "done") completed += 1;
      setMessage(`Generating SEO: ${completed} of ${targets.length} done…`);
    });
    setWorking(false);
    setMessage(
      `SEO generated for ${completed} of ${targets.length} selected wallpapers.${
        limited ? " The AI's limit was reached, so the rest were left as they were." : ""
      }`,
    );
  }

  /** Mark what can't be published yet and return the rest. One read covers the whole batch. */
  async function checkBeforePublishing(targets: BatchItem[]): Promise<BatchItem[]> {
    const pictures = new Set<string>();
    const complete = targets.filter((item) => {
      if (item.sha256 && pictures.has(item.sha256)) {
        updateItem(item.id, { status: "error", selected: false, message: "This image is already in this batch." });
        return false;
      }
      if (item.sha256) pictures.add(item.sha256);
      if (item.title.trim().length >= 2 && item.categoryId) return true;
      updateItem(item.id, { status: "error", message: "Add a title and category before publishing." });
      return false;
    });
    // A retry passed this check already, and may even be saved: it would clash with itself.
    const cleared = (item: BatchItem) => item.allowSeoConflict || item.retryable;
    const { conflicts } = await checkBatchSeoConflicts({
      data: {
        // Cleared ones still count for the others, so they go first.
        items: [...complete]
          .sort((a, b) => Number(cleared(b)) - Number(cleared(a)))
          .map(({ id, title, primaryKeyword, contentType }) => ({ id, title, primaryKeyword, contentType })),
      },
    });
    return complete.filter((item) => {
      if (cleared(item) || !conflicts[item.id]) return true;
      updateItem(item.id, {
        status: "error",
        message: `${conflicts[item.id]} Review it or allow this SEO conflict.`,
      });
      return false;
    });
  }

  async function publishItem(item: BatchItem): Promise<boolean> {
    const { id } = item;
    if (!item.encoded?.ok) return false;
    updateItem(id, { status: "publishing", message: "Uploading…", retryable: false });

    try {
      const plate = item.encoded.plate;
      const originalKey = item.originalKey ?? (await putOriginal(plate.file));
      if (!originalKey) {
        updateItem(id, { status: "error", message: "Original upload failed.", retryable: true });
        return false;
      }
      updateItem(id, { originalKey });
      const sha256 = item.sha256 ?? (await sha256Blob(plate.file));

      const form = new FormData();
      form.set("title", item.title.trim());
      form.set("description", item.description.trim());
      form.set("categoryId", item.categoryId);
      form.set("tags", item.tags);
      form.set("altText", item.altText.trim());
      form.set("primaryKeyword", item.primaryKeyword.trim());
      form.set("deviceType", item.deviceType);
      form.set("contentType", item.contentType);
      form.set("originalKey", originalKey);
      form.set("preview", plate.previewBlob, "preview.jpg");
      form.set("thumb", plate.thumbBlob, "thumb.jpg");
      form.set("width", String(plate.width));
      form.set("height", String(plate.height));
      form.set("bytes", String(plate.bytes));
      form.set("mime", plate.mime || "image/jpeg");
      form.set(
        "format",
        plate.mime.includes("png") ? "png" : plate.mime.includes("webp") ? "webp" : "jpg",
      );
      form.set("fileSha256", sha256);
      form.set("sourceSha256", sha256);
      // Always asked for: whether Pro is open at this moment is the server's to say.
      if (isEarly(itemsRef.current.find((entry) => entry.id === id) ?? item)) await askForEarly(form, plate.previewBlob);

      // The server knows this upload by its original, so sending it twice adds it once.
      const result = await uploadOpsWallpaper({ data: form }).catch(async () => {
        await pause(2_000);
        return uploadOpsWallpaper({ data: form });
      });
      if (!result.ok) {
        updateItem(id, {
          status: "error",
          message:
            result.error === "duplicate"
              ? "This image is already in the catalog."
              : result.error === "pfp_shape"
                ? "PFPs should be square (1:1)."
                : result.error === "banner_shape"
                  ? "Banners should be wide (about 27:16)."
                  : "Upload failed. Review this item and try again.",
        });
        return false;
      }

      updateItem(id, {
        status: "published",
        selected: false,
        message: result.early ? "Members have it now" : "Published",
        slug: result.slug,
      });
      return true;
    } catch {
      updateItem(id, { status: "error", message: "Upload failed. Please try again.", retryable: true });
      return false;
    }
  }

  async function publishBatch(targets: BatchItem[]) {
    setWorking(true);
    // Pro may have been opened or closed since this page was.
    void getProPicks().then(setPicks, () => undefined);
    setMessage(`Checking ${targets.length} wallpaper${targets.length === 1 ? "" : "s"}…`);
    let cleared: BatchItem[];
    try {
      cleared = await checkBeforePublishing(targets);
    } catch {
      setWorking(false);
      setMessage("Could not check these wallpapers, so none were published. Please try again.");
      return;
    }
    let published = 0;
    const progress = () => setMessage(`Published ${published} of ${cleared.length}…`);
    if (cleared.length) progress();
    await runPool(cleared, PUBLISH_AT_ONCE, async (item) => {
      if (await publishItem(item)) published += 1;
      progress();
    });
    setWorking(false);
    setMessage(
      published === targets.length
        ? `Published all ${published} selected wallpapers.`
        : `Published ${published} of ${targets.length}. Review the items that need attention.`,
    );
  }

  async function publishSelected() {
    const targets = items.filter(
      (item) => item.selected && item.encoded?.ok && item.status !== "published",
    );
    if (!targets.length) {
      setMessage("Select at least one ready wallpaper.");
      return;
    }
    await publishBatch(targets);
  }

  function applyCategory() {
    if (!batchCategoryId) return;
    setItems((current) =>
      current.map((item) =>
        item.selected && item.status !== "published"
          ? { ...item, categoryId: batchCategoryId, allowSeoConflict: false }
          : item,
      ),
    );
  }

  function applyContentType() {
    setItems((current) =>
      current.map((item) => {
        if (!item.selected || item.status === "published") return item;
        const problem = item.encoded?.ok
          ? shapeProblem(batchContentType, item.encoded.plate.width, item.encoded.plate.height)
          : null;
        if (problem) {
          return {
            ...item,
            contentType: batchContentType,
            status: "error" as const,
            selected: false,
            message: problem,
          };
        }
        return {
          ...item,
          contentType: batchContentType,
          status: item.status === "error" ? "ready" as const : item.status,
          message: null,
          allowSeoConflict: false,
        };
      }),
    );
  }

  function applyDevice() {
    setItems((current) =>
      current.map((item) => {
        if (!item.selected || item.status === "published" || !item.encoded?.ok) return item;
        return {
          ...item,
          deviceType:
            batchDevice === "auto"
              ? inferDeviceType(item.encoded.plate.width, item.encoded.plate.height)
              : batchDevice,
        };
      }),
    );
  }

  const latest = useRef<CardActions>(null!);
  latest.current = {
    update: updateItem,
    remove: (id) => setItems((current) => current.filter((entry) => entry.id !== id)),
    generateSeo: (id) => void generateSeoFor(id),
    publish: (id) => {
      const item = itemsRef.current.find((entry) => entry.id === id);
      if (item?.encoded?.ok && item.status !== "published") void publishBatch([item]);
    },
  };
  // Same object on every render, so an unchanged card isn't drawn again.
  const actions = useMemo<CardActions>(
    () => ({
      update: (id, patch) => latest.current.update(id, patch),
      remove: (id) => latest.current.remove(id),
      generateSeo: (id) => latest.current.generateSeo(id),
      publish: (id) => latest.current.publish(id),
    }),
    [],
  );

  const open = items.filter((item) => item.status !== "published" && item.contentType === "wallpaper");
  const earlyCount = open.filter(isEarly).length;
  const named = open.filter((item) => isEarly(item) && knownName(item.title, item.primaryKeyword, item.tags));
  const setEarly = (which: BatchItem[], early: boolean) => {
    const ids = new Set(which.map((item) => item.id));
    setItems((current) => current.map((item) => (ids.has(item.id) ? { ...item, early } : item)));
  };

  const selectedCount = items.filter((item) => item.selected).length;
  const publishedCount = items.filter((item) => item.status === "published").length;
  const retryItems = items.filter((item) => item.status === "error" && item.retryable);
  const readyCount = items.filter((item) => item.encoded?.ok && item.status !== "published").length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-widest text-subtle uppercase">Admin</p>
          <h1 className="mt-1 font-display text-4xl text-fg">Bulk upload</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Prepare, review and publish up to {MAX_BATCH} wallpapers, PFPs or TikTok banners in one batch. Nothing publishes
            until you choose Publish selected. For a batch of Pro ones, add them to a pack under{" "}
            <Link to="/ops/pro" className="text-fg underline underline-offset-4">
              Pro
            </Link>
            .
          </p>
        </div>
        <Link
          to="/ops/upload"
          className="inline-flex h-11 items-center justify-center rounded-xl bg-elevated px-4 text-sm text-fg hover:opacity-90"
        >
          Single upload
        </Link>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="sr-only"
        onChange={(event) => {
          const files = event.target.files;
          if (files) void addFiles(files);
          event.currentTarget.value = "";
        }}
      />

      <button
        type="button"
        disabled={working || items.length >= MAX_BATCH}
        onClick={() => inputRef.current?.click()}
        className="flex min-h-44 w-full items-center justify-center rounded-2xl border border-dashed border-border bg-elevated/60 px-6 text-center transition hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex flex-col items-center gap-2 text-sm text-muted">
          <Images className="size-8" />
          <span className="font-medium text-fg">Choose multiple images</span>
          <span>JPG, PNG or WebP · {items.length}/{MAX_BATCH} added</span>
        </span>
      </button>

      {items.length ? (
        <>
          <section className="rounded-2xl bg-elevated p-4 shadow-[var(--shadow-border)] sm:p-5">
            <div className="grid gap-4 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
              <label className="text-sm text-muted">
                Category for selected
                <select
                  className="mt-1 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                  value={batchCategoryId}
                  onChange={(event) => setBatchCategoryId(event.target.value)}
                >
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm text-muted">
                Content type for selected
                <select
                  className="mt-1 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                  value={batchContentType}
                  onChange={(event) => setBatchContentType(event.target.value as CatalogContentType)}
                >
                  <option value="wallpaper">Wallpaper</option>
                  <option value="pfp">PFP / profile picture</option>
                  <option value="banner">TikTok banner</option>
                </select>
              </label>

              <label className="text-sm text-muted">
                Device for selected
                <select
                  className="mt-1 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                  value={batchDevice}
                  onChange={(event) => setBatchDevice(event.target.value as "auto" | DeviceType)}
                >
                  <option value="auto">Auto detect</option>
                  <option value="phone">Phone</option>
                  <option value="tablet">Tablet</option>
                  <option value="both">Phone + tablet</option>
                </select>
              </label>

              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={working || !selectedCount} onClick={applyCategory}>
                  Apply category
                </Button>
                <Button variant="secondary" disabled={working || !selectedCount} onClick={applyContentType}>
                  Apply type
                </Button>
                <Button variant="secondary" disabled={working || !selectedCount} onClick={applyDevice}>
                  Apply device
                </Button>
              </div>
            </div>

            {picks ? (
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border pt-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm font-medium text-fg">Early access</p>
                  <p className="mt-0.5 text-sm text-muted">
                    {!picks.open
                      ? "Pro is closed, so everything goes to everyone right away."
                      : open.length === 0
                        ? "For wallpapers. PFPs and banners go to everyone."
                        : `${earlyCount} of ${open.length} ${open.length === 1 ? "wallpaper goes" : "wallpapers go"} to members first. Everyone gets them in ${picks.earlyDays} ${picks.earlyDays === 1 ? "day" : "days"}.`}
                  </p>
                </div>
                {picks.open && open.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {named.length > 0 ? (
                      <Button variant="secondary" disabled={working} onClick={() => setEarly(named, false)}>
                        Turn off for {named.length} with a known name
                      </Button>
                    ) : null}
                    <Button variant="secondary" disabled={working} onClick={() => setEarly(open, earlyCount === 0)}>
                      {earlyCount === 0 ? "Turn on for all" : "Turn off for all"}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <Button
                variant="secondary"
                disabled={working}
                onClick={() =>
                  setItems((current) =>
                    current.map((item) =>
                      item.status === "published" ? item : { ...item, selected: true },
                    ),
                  )
                }
              >
                Select all
              </Button>
              <Button
                variant="ghost"
                disabled={working}
                onClick={() =>
                  setItems((current) => current.map((item) => ({ ...item, selected: false })))
                }
              >
                Clear selection
              </Button>
              <Button
                variant="secondary"
                disabled={working || !selectedCount}
                onClick={() => void generateSelectedSeo()}
              >
                <Sparkles className="size-4" />
                Generate SEO for selected
              </Button>
              <Button
                disabled={working || !selectedCount}
                onClick={() => void publishSelected()}
              >
                <Upload className="size-4" />
                Publish selected
              </Button>
              {retryItems.length ? (
                <Button variant="secondary" disabled={working} onClick={() => void publishBatch(retryItems)}>
                  <RotateCcw className="size-4" />
                  Try {retryItems.length} failed again
                </Button>
              ) : null}
              <p className="ml-auto text-xs text-subtle">
                {selectedCount} selected · {readyCount} ready · {publishedCount} published
              </p>
            </div>
          </section>

          {message ? (
            <div className="rounded-xl bg-elevated px-4 py-3 text-sm text-muted" aria-live="polite">
              {message}
            </div>
          ) : null}

          <div className="space-y-4">
            {items.map((item, index) => (
              <BatchCard
                key={item.id}
                item={item}
                index={index}
                categories={categories}
                working={working}
                actions={actions}
                early={picks?.open && item.contentType === "wallpaper" && item.status !== "published" ? isEarly(item) : null}
                earlyDays={picks?.earlyDays ?? 3}
              />
            ))}
          </div>
        </>
      ) : (
        <div className="rounded-2xl bg-elevated p-6 text-sm text-muted">
          Add a batch to begin. Choose Wallpaper, PFP or TikTok banner before generating SEO or publishing.
        </div>
      )}
    </div>
  );
}

type CardActions = {
  update: (id: string, patch: Partial<BatchItem>) => void;
  remove: (id: string) => void;
  generateSeo: (id: string) => void;
  publish: (id: string) => void;
};

/** One picture of the batch. Drawn again only when it changes, so 100 of them stay quick to edit. */
const BatchCard = memo(function BatchCard({
  item,
  index,
  categories,
  working,
  actions,
  early,
  earlyDays,
}: {
  item: BatchItem;
  index: number;
  categories: Category[];
  working: boolean;
  actions: CardActions;
  /** Null where there is nothing to choose. */
  early: boolean | null;
  earlyDays: number;
}) {
  const thumbBlob = item.encoded?.ok ? item.encoded.plate.thumbBlob : null;
  const [thumbUrl, setThumbUrl] = useState<string>();
  useEffect(() => {
    if (!thumbBlob) return;
    const url = URL.createObjectURL(thumbBlob);
    setThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [thumbBlob]);

  const plate = item.encoded?.ok ? item.encoded.plate : null;
  const busyItem = item.status === "processing" || item.status === "seo" || item.status === "publishing";
  return (
    <article
      className="rounded-2xl bg-elevated p-4 shadow-[var(--shadow-border)] sm:p-5"
    >
      <div className="grid gap-5 lg:grid-cols-[150px_minmax(0,1fr)]">
        <div>
          <label className="flex items-center gap-2 text-sm text-fg">
            <input
              type="checkbox"
              checked={item.selected}
              disabled={item.status === "published" || working}
              onChange={(event) => actions.update(item.id, { selected: event.target.checked })}
            />
            Wallpaper {index + 1}
          </label>
          <div className="mt-3 overflow-hidden rounded-xl bg-surface">
            {plate && thumbUrl ? (
              <img
                src={thumbUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className={
                  item.contentType === "pfp"
                    ? "aspect-square w-full object-cover"
                    : item.contentType === "banner"
                      ? "aspect-[27/16] w-full object-cover"
                      : "aspect-[9/16] w-full object-cover"
                }
              />
            ) : (
              <div className="grid aspect-[9/16] place-items-center text-xs text-subtle">
                {item.status === "processing" ? "Processing…" : "No preview"}
              </div>
            )}
          </div>
          {plate ? (
            <p className="mt-2 text-xs text-subtle">
              {plate.width} × {plate.height}
            </p>
          ) : null}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              {item.status === "published" ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <Check className="size-3.5" /> Published
                </span>
              ) : busyItem ? (
                <span className="inline-flex items-center gap-1 text-muted">
                  <LoaderCircle className="size-3.5 animate-spin" />
                  {item.status === "seo"
                    ? "Generating SEO"
                    : item.status === "publishing"
                      ? "Publishing"
                      : "Processing"}
                </span>
              ) : item.status === "error" ? (
                <span className="inline-flex items-center gap-1 text-danger">
                  <AlertTriangle className="size-3.5" /> Needs attention
                </span>
              ) : (
                <span className="text-muted">Ready for review</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {item.slug ? (
                <a
                  href={
                    item.contentType === "pfp"
                      ? `/pfp/${item.slug}`
                      : item.contentType === "banner"
                        ? `/banner/${item.slug}`
                        : `/wallpaper/${item.slug}`
                  }
                  className="text-xs text-muted hover:text-fg"
                >
                  View
                </a>
              ) : null}
              <button
                type="button"
                aria-label="Remove wallpaper from batch"
                disabled={working || item.status === "published"}
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg disabled:opacity-40"
                onClick={() =>
                  actions.remove(item.id)
                }
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>

          {early === null ? null : (
            <div className="mt-3">
              <EarlySwitch
                on={early}
                title={item.title}
                words={[item.title, item.primaryKeyword, item.tags]}
                earlyDays={earlyDays}
                disabled={working}
                onChange={(on) => actions.update(item.id, { early: on })}
              />
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-muted sm:col-span-2">
              Title
              <Input
                className="mt-1"
                value={item.title}
                maxLength={60}
                disabled={item.status === "published"}
                onChange={(event) =>
                  actions.update(item.id, {
                    title: event.target.value,
                    retryable: false,
                    allowSeoConflict: false,
                    status: item.status === "error" ? "ready" : item.status,
                    message: null,
                  })
                }
              />
            </label>

            <label className="text-sm text-muted">
              Category
              <select
                className="mt-1 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                value={item.categoryId}
                disabled={item.status === "published"}
                onChange={(event) =>
                  actions.update(item.id, {
                    categoryId: event.target.value,
                    status: item.status === "error" ? "ready" : item.status,
                    message: null,
                  })
                }
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm text-muted">
              Content type
              <select
                className="mt-1 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                value={item.contentType}
                disabled={item.status === "published"}
                onChange={(event) => {
                  const contentType = event.target.value as CatalogContentType;
                  const problem = item.encoded?.ok
                    ? shapeProblem(contentType, item.encoded.plate.width, item.encoded.plate.height)
                    : null;
                  if (problem) {
                    actions.update(item.id, {
                      contentType,
                      status: "error",
                      selected: false,
                      message: problem,
                    });
                    return;
                  }
                  actions.update(item.id, {
                    contentType,
                    status: item.status === "error" ? "ready" : item.status,
                    message: null,
                    allowSeoConflict: false,
                  });
                }}
              >
                <option value="wallpaper">Wallpaper</option>
                <option value="pfp">PFP / profile picture</option>
      <option value="banner">TikTok banner</option>
              </select>
            </label>

            <label className="text-sm text-muted">
              Device
              <select
                className="mt-1 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                value={item.deviceType}
                disabled={item.status === "published"}
                onChange={(event) =>
                  actions.update(item.id, { deviceType: event.target.value as DeviceType })
                }
              >
                <option value="phone">Phone</option>
                <option value="tablet">Tablet</option>
                <option value="both">Phone + tablet</option>
              </select>
            </label>

            <label className="text-sm text-muted sm:col-span-2">
              Description
              <textarea
                className="mt-1 min-h-20 w-full rounded-md bg-surface p-3 text-sm text-fg shadow-[var(--shadow-border)]"
                value={item.description}
                maxLength={280}
                disabled={item.status === "published"}
                onChange={(event) =>
                  actions.update(item.id, { description: event.target.value })
                }
              />
            </label>

            <label className="text-sm text-muted sm:col-span-2">
              Tags
              <Input
                className="mt-1"
                value={item.tags}
                disabled={item.status === "published"}
                onChange={(event) => actions.update(item.id, { tags: event.target.value })}
                placeholder="minimal, dark, motivational"
              />
            </label>

            <label className="text-sm text-muted">
              Primary keyword
              <Input
                className="mt-1"
                value={item.primaryKeyword}
                maxLength={80}
                disabled={item.status === "published"}
                onChange={(event) =>
                  actions.update(item.id, {
                    primaryKeyword: event.target.value,
                    retryable: false,
                    allowSeoConflict: false,
                    status: item.status === "error" ? "ready" : item.status,
                    message: null,
                  })
                }
              />
            </label>

            <label className="text-sm text-muted">
              Alt text
              <Input
                className="mt-1"
                value={item.altText}
                maxLength={180}
                disabled={item.status === "published"}
                onChange={(event) => actions.update(item.id, { altText: event.target.value })}
              />
            </label>
          </div>

          {item.message ? (
            <div
              className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                item.status === "error"
                  ? "bg-danger/10 text-danger"
                  : "bg-surface text-muted"
              }`}
            >
              {item.message}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={working || busyItem || !plate || item.status === "published"}
              onClick={() => actions.generateSeo(item.id)}
            >
              <Sparkles className="size-4" />
              {item.seoGenerationPass > 0 ? "Regenerate SEO" : "Generate SEO"}
            </Button>
            <Button
              disabled={working || busyItem || !plate || item.status === "published"}
              onClick={() => actions.publish(item.id)}
            >
              <Upload className="size-4" />
              Publish
            </Button>
            {item.status === "error" && item.message?.includes("allow this SEO conflict") ? (
              <Button
                variant="ghost"
                disabled={working}
                onClick={() =>
                  actions.update(item.id, {
                    allowSeoConflict: true,
                    status: "ready",
                    message: "SEO conflict allowed for this wallpaper.",
                  })
                }
              >
                Allow SEO conflict
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
});
