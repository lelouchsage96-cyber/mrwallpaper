import { createFileRoute } from "@tanstack/react-router";
import { Check, ChevronDown, ImagePlus, LayoutGrid, Link2, Palette, Shuffle, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { DevicePreview, type PreviewMode } from "@/components/device-preview";
import { splitBannerIntoTiles, tileRects } from "@/lib/banner-tiles";
import { showActionToast } from "@/components/action-toast";
import { DownloadButton } from "@/components/download-button";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics";
import { publicDocumentHeaders } from "@/lib/cache-headers";
import { downloadShow } from "@/lib/download-show";
import { pageHead } from "@/lib/seo";
import { cn } from "@/lib/utils";
import {
  CUSTOM_BACKGROUND_ID,
  customBackground,
  decodeDesign,
  drawWallpaper,
  encodeDesign,
  isMakerFormat,
  isMakerMode,
  MAKER_FONTS_HREF,
  MAKER_BACKGROUNDS,
  MAKER_FONTS,
  MAKER_INKS,
  MAKER_FORMAT_SCREENS,
  MAKER_SCREENS,
  QUOTE_PRESETS,
  randomLook,
  STYLE_FONTS,
  VERSE_PRESETS,
  type MakerAlign,
  type MakerBackground,
  type MakerDesign,
  type MakerFont,
  type MakerFormat,
  type MakerMode,
  type MakerPosition,
  type MakerPlace,
  type MakerShareState,
  type MakerTextBox,
  type MakerTextStyle,
} from "@/lib/wallpaper-maker";

/** Promo links open the page on a mode and say where they were (`from`), so
 * the admin panel can show which link leads to wallpapers being made. */
type CreateSearch = { mode?: MakerMode; from?: string; d?: string; format?: MakerFormat };

export const Route = createFileRoute("/create")({
  validateSearch: (search: Record<string, unknown>): CreateSearch => ({
    mode: isMakerMode(search.mode) ? search.mode : undefined,
    from: typeof search.from === "string" && /^[a-z_-]{1,24}$/.test(search.from) ? search.from : undefined,
    d: typeof search.d === "string" && /^[A-Za-z0-9_-]{1,2000}$/.test(search.d) ? search.d : undefined,
    format: isMakerFormat(search.format) && search.format !== "phone" ? search.format : undefined,
  }),
  headers: () => publicDocumentHeaders(),
  head: () => {
    const head = pageHead({
      title: "Make Your Own Wallpaper, PFP or TikTok Banner – Free Maker | MrWallpaper",
      description:
        "Make a free phone wallpaper, profile picture or TikTok banner with your own Bible verse, quote or name. Pick a background, your own colours or photo, choose from 14 fonts and 11 text styles, preview it and download it. No sign-up.",
      path: "/create",
    });
    return { ...head, links: [...(head.links ?? []), { rel: "stylesheet", href: MAKER_FONTS_HREF }] };
  },
  component: CreatePage,
});

/** What the Download button shows here is the design on the page. */
const MAKER = "maker";

/** The three things the maker makes, shown as cards at the top of the page. */
const FORMAT_CARDS: Array<{ id: MakerFormat; label: string; hint: string }> = [
  { id: "phone", label: "Wallpaper", hint: "Lock and home screen" },
  { id: "pfp", label: "PFP", hint: "Round profile picture" },
  { id: "banner", label: "TikTok banner", hint: "Profile background" },
];

/** Unscaled width of the preview frame, phones below lg and from lg up. The
 * frame is then scaled to fit, as the phone mockup always was. */
const FRAME_WIDTH: Record<MakerFormat, { sm: number; lg: number }> = {
  phone: { sm: 260, lg: 320 },
  banner: { sm: 520, lg: 360 },
  pfp: { sm: 280, lg: 320 },
};

const MODES: Array<{ id: MakerMode; label: string }> = [
  { id: "verse", label: "Bible verse" },
  { id: "quote", label: "Quote" },
  { id: "name", label: "Name" },
];

const ALIGNS: Array<{ id: MakerAlign; label: string }> = [
  { id: "center", label: "Centre" },
  { id: "left", label: "Left" },
];

const TEXT_STYLES: Array<{ id: MakerTextStyle; label: string }> = [
  { id: "plain", label: "Plain" },
  { id: "card", label: "Card" },
  { id: "outline", label: "Outline" },
  { id: "chrome", label: "Chrome" },
  { id: "glow", label: "Glow" },
  { id: "liquid", label: "Liquid" },
  { id: "metal", label: "Metal" },
  { id: "echo", label: "Echo" },
  { id: "fold", label: "Fold" },
  { id: "arc", label: "Arch 3D" },
  { id: "fill", label: "Picture fill" },
];

const fontSheets = new Map<string, Promise<void>>();

/** Add a font's own stylesheet once, the first time the font is picked.
 * Settles when it has arrived, or failed to. */
function ensureFontSheet(href: string): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  const known = fontSheets.get(href);
  if (known) return known;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  const arrived = new Promise<void>((resolve) => {
    link.onload = () => resolve();
    link.onerror = () => {
      // Try again the next time the font is picked.
      fontSheets.delete(href);
      link.remove();
      resolve();
    };
  });
  fontSheets.set(href, arrived);
  document.head.appendChild(link);
  return arrived;
}

/** Load a font for exactly these words. Before its stylesheet has arrived the
 * browser doesn't know the font at all, so that comes first. */
async function loadMakerFont(font: MakerFont, text: string): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  if (font.lazyHref) await ensureFontSheet(font.lazyHref);
  await document.fonts.load(`${font.style ?? "normal"} ${font.weight} 40px ${font.family}`, text || undefined).catch(() => []);
}

/** Resolves to the loaded picture; rejects when it can't be loaded. */
function loadPhoto(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("photo"));
    img.src = src;
  });
}

const POSITIONS: Array<{ id: MakerPosition; label: string }> = [
  { id: "upper", label: "Upper" },
  { id: "middle", label: "Middle" },
  { id: "lower", label: "Lower" },
];

/** Preview canvas is drawn at a third of the real size: sharp enough for the
 * mock phone, and cheap to redraw on every keystroke. */
const PREVIEW_SCALE = 1 / 3;

/** Uploaded photos never leave the device: they are read from a local object
 * URL and only drawn into the canvas. */
const UPLOAD_ID = "upload";
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function defaultScreenId(): string {
  if (typeof navigator !== "undefined" && /android/i.test(navigator.userAgent)) return "android";
  return "iphone";
}

function CreatePage() {
  const search = Route.useSearch();
  // A share link (?d=) reopens someone's design; read it once, on first render.
  const [shared] = useState(() => (search.d ? decodeDesign(search.d) : null));
  const [mode, setMode] = useState<MakerMode>(shared?.mode ?? search.mode ?? "verse");
  const [verse, setVerse] = useState(
    shared?.mode === "verse" ? { text: shared.text, reference: shared.reference } : VERSE_PRESETS[0]!,
  );
  const [quote, setQuote] = useState(shared?.mode === "quote" ? shared.text : QUOTE_PRESETS[0]!);
  const [name, setName] = useState(shared?.mode === "name" ? shared.text : "");
  const [fontId, setFontId] = useState(shared?.fontId ?? "elegant");
  const [backgroundId, setBackgroundId] = useState(shared?.backgroundId ?? "midnight");
  const [customColors, setCustomColors] = useState<[string, string]>(shared?.colors ?? ["#1b2a4e", "#e08a9a"]);
  const [ink, setInk] = useState<string | null>(shared?.ink ?? null);
  const [position, setPosition] = useState<MakerPosition>(shared?.position ?? "middle");
  const [dim, setDim] = useState(shared?.dim ?? 0.3);
  const [credit, setCredit] = useState(shared?.credit ?? true);
  const [size, setSize] = useState(shared?.size ?? 1);
  const [align, setAlign] = useState<MakerAlign>(shared?.align ?? "center");
  const [textStyle, setTextStyle] = useState<MakerTextStyle>(shared?.textStyle ?? "plain");
  // Where the text was dragged to (fractions of the wallpaper); null follows Position.
  const [place, setPlace] = useState<MakerPlace | null>(shared?.place ?? null);
  const [blur, setBlur] = useState(shared?.blur ?? 0);
  const [textBox, setTextBox] = useState<MakerTextBox | null>(null);
  const [showHow, setShowHow] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [screenId, setScreenId] = useState("iphone");
  const [format, setFormat] = useState<MakerFormat>(search.format ?? "phone");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("lock");
  // Until the page's code has drawn the first preview, show a ready-made
  // picture of the starting design, so phones see it at once rather than an
  // empty frame. It matches what the first draw makes, so the swap is seamless.
  const [previewUrl, setPreviewUrl] = useState(() =>
    !search.d && (search.mode ?? "verse") === "verse" ? `/maker/default-${search.format ?? "phone-2"}.webp` : "",
  );
  // While someone types on a phone the keyboard takes half the screen, so the
  // pinned preview shrinks to keep the text box they are typing in visible.
  const [typing, setTyping] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(0.55);
  const [phoneHeight, setPhoneHeight] = useState(563);
  const phoneRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    // Below lg the 260px phone mockup is scaled to take about 44% of the screen
    // height, or 22% while the keyboard is up. The height comes from the page's
    // layout viewport, which stays put on iPhone while the address bar slides in
    // and out during a scroll, so the preview never resizes mid-scroll. Only a
    // change of width (turning the phone) measures again.
    let width = window.innerWidth;
    const fit = () => {
      const share = typing ? 0.22 : 0.44;
      const height = document.documentElement.clientHeight || window.innerHeight;
      if (format === "phone") {
        setPreviewZoom(Math.min(1, Math.max(0.25, (height * share) / 563)));
        return;
      }
      // Banners and PFPs: as wide as the screen allows, and no taller than
      // the same share of its height.
      const frame = FRAME_WIDTH[format].sm;
      const frameHeight = format === "banner" ? (frame * 1920) / 3240 : frame;
      const byWidth = (window.innerWidth - 32) / frame;
      const byHeight = (height * share) / frameHeight;
      setPreviewZoom(Math.min(1, Math.max(0.25, Math.min(byWidth, byHeight))));
    };
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      fit();
    };
    fit();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [typing, format]);
  useEffect(() => {
    // The scaled phone keeps its natural height, so the box around it is sized
    // from that height times the scale.
    const el = phoneRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (el.offsetHeight > 0) setPhoneHeight(el.offsetHeight);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // On desktop the phone column is pinned beside the controls. In a short
  // window a full-size phone pushed the Download button under it off screen,
  // so the phone scales down to leave room for the buttons below it.
  const [deskZoom, setDeskZoom] = useState(1);
  useEffect(() => {
    const fit = () => {
      const room = window.innerHeight - 96 - 220;
      setDeskZoom(Math.min(1, Math.max(0.45, room / Math.max(phoneHeight, 1))));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [phoneHeight]);
  const [fontsReady, setFontsReady] = useState(0);
  const [photoReady, setPhotoReady] = useState(0);
  const [saving, setSaving] = useState(false);
  const [upload, setUpload] = useState<MakerBackground | null>(null);
  const [uploadError, setUploadError] = useState("");
  const photoRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => setScreenId(defaultScreenId()), []);

  const custom = useMemo(() => customBackground(customColors[0], customColors[1]), [customColors]);
  const background =
    (backgroundId === UPLOAD_ID
      ? upload
      : backgroundId === CUSTOM_BACKGROUND_ID
        ? custom
        : MAKER_BACKGROUNDS.find((bg) => bg.id === backgroundId)) ?? MAKER_BACKGROUNDS[0]!;
  const font = MAKER_FONTS.find((f) => f.id === fontId) ?? MAKER_FONTS[0]!;
  const phoneScreen = MAKER_SCREENS.find((s) => s.id === screenId) ?? MAKER_SCREENS[0]!;
  const screen = format === "phone" ? phoneScreen : MAKER_FORMAT_SCREENS[format];

  const design: MakerDesign = useMemo(
    () => ({
      mode,
      text: mode === "verse" ? verse.text : mode === "quote" ? quote : name,
      reference: mode === "verse" ? verse.reference : "",
      font,
      background,
      ink: ink ?? background.ink,
      position,
      dim: background.kind === "photo" ? dim : 0,
      credit,
      size,
      align,
      textStyle,
      place,
      blur: background.kind === "photo" ? blur : 0,
    }),
    [mode, verse, quote, name, font, background, ink, position, dim, credit, size, align, textStyle, place, blur],
  );

  // Canvas text only uses a web font once it has loaded; redraw when it has.
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) return;
    let cancelled = false;
    void Promise.all(
      MAKER_FONTS.filter((f) => !f.lazyHref).map((f) => document.fonts.load(`${f.style ?? "normal"} ${f.weight} 40px ${f.family}`).catch(() => [])),
    ).then(() => {
      if (!cancelled) setFontsReady((n) => n + 1);
    });
    // The extra fonts' stylesheet can arrive after this runs; redraw whenever
    // a font finishes loading so the preview never sticks on a fallback.
    const onDone = () => setFontsReady((n) => n + 1);
    document.fonts.addEventListener?.("loadingdone", onDone);
    return () => {
      cancelled = true;
      document.fonts.removeEventListener?.("loadingdone", onDone);
    };
  }, []);

  // Ask for the chosen font straight away, in case it hasn't loaded yet.
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) return;
    let cancelled = false;
    void loadMakerFont(font, "").then(() => {
      if (!cancelled) setFontsReady((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [font]);

  // Picking one of the newer styles also picks the font it was made for.
  function pickTextStyle(next: MakerTextStyle) {
    setTextStyle(next);
    const suggested = STYLE_FONTS[next];
    if (suggested) setFontId(suggested);
  }

  function shareState(): MakerShareState {
    return {
      mode,
      text: design.text,
      reference: design.reference,
      fontId,
      backgroundId,
      colors: backgroundId === CUSTOM_BACKGROUND_ID ? customColors : undefined,
      ink,
      position,
      dim,
      size,
      align,
      textStyle,
      credit,
      place,
      blur,
    };
  }

  async function shareDesign() {
    const url = `${window.location.origin}/create?d=${encodeDesign(shareState())}${format === "phone" ? "" : `&format=${format}`}`;
    trackEvent("share", { source: "maker", metadata: { mode, font: font.id, background: background.id } });
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share) {
      try {
        await navigator.share({ title: "My wallpaper design", url });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareNote(backgroundId === UPLOAD_ID ? "Link copied. Your photo stays private, so the link uses a plain background." : "Link copied. Anyone with it can open this design.");
    } catch {
      setShareNote(url);
    }
    window.setTimeout(() => setShareNote(""), 6000);
  }

  function surprise() {
    const look = randomLook();
    setFontId(look.fontId);
    setBackgroundId(look.backgroundId);
    setTextStyle(look.textStyle);
    setPosition(look.position);
    setPlace(null);
    setInk(null);
  }

  // Free the uploaded photo's object URL when it is replaced or the page closes.
  useEffect(() => {
    const src = upload?.kind === "photo" ? upload.src : "";
    return () => {
      if (src) URL.revokeObjectURL(src);
    };
  }, [upload]);

  function pickUpload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("That file isn't a photo. Try a JPG, PNG or HEIC image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError("That photo is over 25 MB. Try a smaller one.");
      return;
    }
    const src = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      setUploadError("");
      setUpload({ id: UPLOAD_ID, label: "Your photo", kind: "photo", src, ink: "#ffffff" });
      setBackgroundId(UPLOAD_ID);
      setInk(null);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(src);
      setUploadError("We couldn't open that photo. Try a JPG or PNG.");
    };
    probe.src = src;
  }

  function removeUpload() {
    setUpload(null);
    if (backgroundId === UPLOAD_ID) setBackgroundId("midnight");
  }

  useEffect(() => {
    if (background.kind !== "photo") {
      photoRef.current = null;
      return;
    }
    // A slower, earlier pick must not replace the newer one when it arrives.
    let cancelled = false;
    void loadPhoto(background.src).then(
      (img) => {
        if (cancelled) return;
        photoRef.current = img;
        setPhotoReady((n) => n + 1);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [background]);

  // Redraw the preview shortly after the last change, or at once while the text is being dragged.
  const draggingRef = useRef(false);
  useEffect(() => {
    let url = "";
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(screen.width * PREVIEW_SCALE);
      canvas.height = Math.round(screen.height * PREVIEW_SCALE);
      const photo = background.kind === "photo" && photoRef.current?.src.endsWith(background.src) ? photoRef.current : null;
      const box = drawWallpaper(canvas, design, photo);
      setTextBox(box);
      canvas.toBlob(
        (blob) => {
          if (!blob || cancelled) return;
          url = URL.createObjectURL(blob);
          setPreviewUrl((old) => {
            if (old.startsWith("blob:")) URL.revokeObjectURL(old);
            return url;
          });
        },
        "image/jpeg",
        0.9,
      );
    }, draggingRef.current ? 0 : 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [design, screen, fontsReady, photoReady, background]);

  async function download(tiles = false) {
    setSaving(true);
    downloadShow.begin(MAKER);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = screen.width;
      canvas.height = screen.height;
      // Someone quick can press Download before the picture or font they just
      // picked has arrived; the file must have what they picked, so wait.
      let photo: HTMLImageElement | null = null;
      if (background.kind === "photo") {
        const shown = photoRef.current;
        photo = shown?.src.endsWith(background.src) ? shown : await loadPhoto(background.src).catch(() => null);
        if (!photo) {
          showActionToast("That background didn’t load. Check your connection and try again.");
          return;
        }
      }
      await Promise.race([
        loadMakerFont(font, `${design.text}${design.reference}`),
        new Promise((resolve) => window.setTimeout(resolve, 5000)),
      ]);
      drawWallpaper(canvas, design, photo);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("no picture");
      const kind = format === "phone" ? mode : format === "banner" ? `banner-${mode}` : `pfp-${mode}`;
      const filename = `mrwallpaper-${kind}-${screen.width}x${screen.height}.png`;
      trackEvent("maker_download", {
        source: mode,
        metadata: { format, tiles, screen: screen.id, font: font.id, background: background.id, from: search.from ?? "direct" },
      });
      // Banners as three 3:4 tiles for a pinned 3-post banner, like the site's own.
      const files = tiles
        ? (await splitBannerIntoTiles(new Uint8Array(await blob.arrayBuffer()), "image/png", filename)).map(
            (tile) => new File([new Uint8Array(tile.data)], tile.filename, { type: tile.mime }),
          )
        : [new File([blob], filename, { type: "image/png" })];
      // Phones save to Photos from the share sheet; a plain download lands in Files.
      const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
      if (touch && navigator.canShare?.({ files })) {
        try {
          await navigator.share({ files });
          downloadShow.saved(MAKER);
          return;
        } catch (err) {
          if ((err as Error)?.name === "AbortError") return;
        }
      }
      for (const file of files) {
        const url = URL.createObjectURL(file);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      downloadShow.saved(MAKER);
    } catch (err) {
      console.error("[maker] download", err);
      showActionToast("Couldn’t save it. Please try again.");
    } finally {
      downloadShow.stop(MAKER);
      setSaving(false);
    }
  }

  function pickFormat(next: MakerFormat) {
    setFormat(next);
    // Drop a dragged text spot: it was placed for the old shape.
    setPlace(null);
  }

  const frame = FRAME_WIDTH[format];
  const what = format === "phone" ? "wallpaper" : format === "banner" ? "banner" : "PFP";

  const textInputClass =
    "w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-fg outline-none placeholder:text-subtle focus:border-fg/30";

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:px-6 lg:pb-20 lg:pt-5">
        <div className="max-w-2xl lg:mt-6">
          <p className="hidden text-xs font-medium tracking-[0.18em] text-muted uppercase lg:block">Maker</p>
          <h1 className="font-display text-3xl text-fg lg:mt-2 lg:text-5xl">Make your own {format === "banner" ? "TikTok banner" : what}</h1>
          <p className="mt-2 text-sm text-muted sm:text-base">
            Wallpapers, profile pictures and TikTok banners with your own words. Free, private and made right on your
            device.
          </p>
          <div role="group" aria-label="What are you making?" className="mt-4 grid grid-cols-3 gap-2 sm:max-w-xl">
            {FORMAT_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                aria-pressed={card.id === format}
                onClick={() => pickFormat(card.id)}
                className={cn(
                  "flex min-h-[4.25rem] flex-col items-start justify-center rounded-2xl px-3 py-2 text-left ring-1 transition-colors",
                  card.id === format ? "bg-fg/10 ring-fg/60" : "bg-elevated ring-border hover:ring-fg/30",
                )}
              >
                <FormatIcon format={card.id} active={card.id === format} />
                <span className="mt-1.5 block text-sm font-medium leading-tight text-fg">{card.label}</span>
                <span className="block text-[11px] leading-snug text-subtle max-[380px]:hidden">{card.hint}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowHow((v) => !v)}
            aria-expanded={showHow}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-subtle transition-colors hover:text-fg sm:text-sm"
          >
            How it works
            <ChevronDown className={cn("size-3.5 transition-transform", showHow && "rotate-180")} aria-hidden="true" />
          </button>
          {showHow ? (
            <ol className="mt-2 grid gap-1 text-sm text-muted">
              <li>1. Pick a verse, a quote or a name.</li>
              <li>2. Choose a background, your own colours or a photo.</li>
              <li>3. Drag the text on the preview to move it, pinch to resize.</li>
              <li>4. Download it at the right size for your phone, profile picture or TikTok banner. No sign-up needed.</li>
            </ol>
          ) : null}
        </div>

        <div className="mt-6 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:gap-12">
          {/* Below lg the preview pins to the top of the screen, zoomed down to fit about
              half of it, so the wallpaper stays in view while the controls scroll under it.
              On desktop the phone shrinks with a short window, so the Download button
              under it always stays on screen. */}
          <div className="sticky top-0 z-30 -mx-4 border-b border-border bg-bg px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-3 [transform:translateZ(0)] lg:top-24 lg:mx-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0 lg:[transform:none]">
            <div
              className="mx-auto max-lg:h-[calc(var(--preview-zoom)*var(--phone-height))] max-lg:w-[calc(var(--preview-zoom)*var(--frame-w))] max-lg:transition-[width,height] max-lg:duration-200 max-lg:ease-out lg:h-[calc(var(--desk-zoom)*var(--phone-height))] lg:w-[calc(var(--desk-zoom)*var(--frame-w-lg))]"
              style={
                {
                  "--preview-zoom": previewZoom,
                  "--desk-zoom": deskZoom,
                  "--phone-height": `${phoneHeight}px`,
                  "--frame-w": `${frame.sm}px`,
                  "--frame-w-lg": `${frame.lg}px`,
                } as CSSProperties
              }
              data-format={format}
              data-frame={frame.sm}
            >
              {/* Size the phone preview for this screen before the page first
                  paints, the same way the resize code below does, so the
                  starting picture shows at its final size straight away. */}
              <script
                suppressHydrationWarning
                dangerouslySetInnerHTML={{
                  __html:
                    "(function(){var e=document.currentScript&&document.currentScript.parentElement;if(!e||innerWidth>=1024)return;var h=document.documentElement.clientHeight||innerHeight,f=e.getAttribute('data-format'),w=+e.getAttribute('data-frame'),z;if(f==='phone')z=h*.44/563;else{var fh=f==='banner'?w*1920/3240:w;z=Math.min((innerWidth-32)/w,h*.44/fh)}e.style.setProperty('--preview-zoom',String(Math.min(1,Math.max(.25,z))))})()",
                }}
              />
              <div
                ref={phoneRef}
                className="relative w-full max-lg:w-[var(--frame-w)] lg:w-[var(--frame-w-lg)] lg:origin-top-left lg:[transform:scale(var(--desk-zoom))] max-lg:origin-top-left max-lg:[transform:scale(var(--preview-zoom))] max-lg:transition-transform max-lg:duration-200 max-lg:ease-out max-lg:[will-change:transform]"
              >
                {previewUrl ? (
                  <>
                    {format === "phone" ? (
                      <DevicePreview src={previewUrl} alt="Your wallpaper on a phone" mode={previewMode} hideToggle />
                    ) : (
                      <FramePreview src={previewUrl} format={format} />
                    )}
                    <TextHandle
                      phoneRef={phoneRef}
                      box={textBox}
                      aspect={screen.width / screen.height}
                      watch={`${previewUrl}|${previewMode}|${previewZoom}|${deskZoom}`}
                      place={place}
                      size={size}
                      draggingRef={draggingRef}
                      onPlace={setPlace}
                      onSize={setSize}
                    />
                  </>
                ) : (
                  <div
                    className={cn(
                      "w-full animate-pulse bg-elevated",
                      format === "phone" ? "aspect-[9/19.5] rounded-[2.5rem]" : format === "banner" ? "aspect-[27/16] rounded-2xl" : "aspect-square rounded-full",
                    )}
                  />
                )}
              </div>
            </div>
            <div
              className={cn(
                "mx-auto mt-2 grid max-w-[200px] grid-cols-2 gap-1.5 lg:mt-5 lg:max-w-xs lg:gap-2",
                (typing || format !== "phone") && "max-lg:hidden",
                format !== "phone" && "hidden",
              )}
            >
              {(["lock", "home"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPreviewMode(m)}
                  aria-pressed={previewMode === m}
                  className={cn(
                    "h-8 rounded-full text-xs lg:h-11 lg:text-sm",
                    previewMode === m ? "bg-fg text-bg" : "bg-elevated text-muted",
                  )}
                >
                  {m === "lock" ? "Lock" : "Home"}
                </button>
              ))}
            </div>
            <DownloadButton of={MAKER} className="mt-5 hidden h-12 w-full lg:flex" onClick={() => void download()}>
              Download {screen.width} × {screen.height}
            </DownloadButton>
            {format === "banner" ? (
              <Button variant="secondary" className="mt-2 hidden h-11 w-full lg:flex" onClick={() => void download(true)} disabled={saving}>
                <LayoutGrid className="size-4" />
                Download as 3 tiles
              </Button>
            ) : null}
            <div className="mt-3 hidden gap-2 lg:flex">
              <SecondaryButton onClick={shareDesign} icon={<Link2 className="size-4" aria-hidden="true" />}>
                Share design
              </SecondaryButton>
              <SecondaryButton onClick={surprise} icon={<Shuffle className="size-4" aria-hidden="true" />}>
                Surprise me
              </SecondaryButton>
            </div>
            {shareNote ? (
              <p className="mt-3 hidden break-all text-center text-xs text-muted lg:block" role="status">
                {shareNote}
              </p>
            ) : null}
          </div>

          <div
            className="space-y-6"
            onFocus={(event) => {
              if (isTypingField(event.target) && window.matchMedia("(max-width: 1023.98px)").matches) setTyping(true);
            }}
            onBlur={(event) => {
              if (isTypingField(event.target)) setTyping(false);
            }}
          >
            {format !== "phone" ? (
              <Field label={format === "banner" ? "TikTok banner size" : "PFP size"}>
                <p className="text-xs text-subtle">
                  {format === "banner"
                    ? "3240 × 1920 for your TikTok profile background. Dashed lines show the 3-tile cut for a pinned 3-post banner."
                    : "1080 × 1080. The circle shows what TikTok, Instagram and most apps keep."}
                </p>
              </Field>
            ) : null}

            <Field label="What should it say?">
              <Segmented items={MODES} value={mode} onChange={setMode} />
              {mode === "verse" ? (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={verse.text}
                    maxLength={240}
                    onChange={(event) => setVerse({ ...verse, text: event.target.value })}
                    className={cn(textInputClass, "min-h-24")}
                    aria-label="Verse"
                  />
                  <input
                    value={verse.reference}
                    maxLength={40}
                    onChange={(event) => setVerse({ ...verse, reference: event.target.value })}
                    placeholder="Reference, e.g. John 3:16"
                    className={textInputClass}
                    aria-label="Verse reference"
                  />
                  <Presets
                    items={VERSE_PRESETS.map((preset) => ({ key: preset.reference, label: preset.reference }))}
                    active={verse.reference}
                    onPick={(key) => setVerse(VERSE_PRESETS.find((preset) => preset.reference === key) ?? verse)}
                  />
                </div>
              ) : mode === "quote" ? (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={quote}
                    maxLength={200}
                    onChange={(event) => setQuote(event.target.value)}
                    className={cn(textInputClass, "min-h-24")}
                    aria-label="Quote"
                  />
                  <Presets
                    items={QUOTE_PRESETS.map((preset) => ({ key: preset, label: preset }))}
                    active={quote}
                    onPick={setQuote}
                  />
                </div>
              ) : (
                <input
                  value={name}
                  maxLength={24}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Type a name"
                  className={cn(textInputClass, "mt-3")}
                  aria-label="Name"
                />
              )}
            </Field>

            <Field label="Background">
              <ul className="flex flex-wrap gap-2.5">
                <li>
                  <button
                    type="button"
                    aria-label={upload ? "Upload a different photo" : "Upload your own photo"}
                    title="Upload your own photo"
                    onClick={() => fileInputRef.current?.click()}
                    className="grid size-11 place-items-center rounded-full border border-dashed border-fg/40 bg-elevated text-fg transition-transform hover:scale-105"
                  >
                    <ImagePlus className="size-4" aria-hidden="true" />
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    aria-label="Your own colours"
                    aria-pressed={backgroundId === CUSTOM_BACKGROUND_ID}
                    title="Your own colours"
                    onClick={() => {
                      setBackgroundId(CUSTOM_BACKGROUND_ID);
                      setInk(null);
                    }}
                    className={cn(
                      "grid size-11 place-items-center rounded-full ring-1 ring-border transition-transform hover:scale-105",
                      backgroundId === CUSTOM_BACKGROUND_ID && "ring-2 ring-fg ring-offset-2 ring-offset-bg",
                    )}
                    style={{ backgroundImage: `linear-gradient(160deg, ${customColors[0]}, ${customColors[1]})` }}
                  >
                    <Palette className="size-4 drop-shadow" style={{ color: custom.ink }} aria-hidden="true" />
                  </button>
                </li>
                {[...(upload ? [upload] : []), ...MAKER_BACKGROUNDS].map((bg) => (
                  <li key={bg.id}>
                    <button
                      type="button"
                      aria-label={bg.label}
                      aria-pressed={bg.id === backgroundId}
                      title={bg.label}
                      onClick={() => {
                        setBackgroundId(bg.id);
                        setInk(null);
                      }}
                      className={cn(
                        "relative grid size-11 place-items-center overflow-hidden rounded-full ring-1 ring-border transition-transform hover:scale-105",
                        bg.id === backgroundId && "ring-2 ring-fg ring-offset-2 ring-offset-bg",
                      )}
                      style={
                        bg.kind === "gradient"
                          ? { backgroundImage: `linear-gradient(160deg, ${bg.colors.join(", ")})` }
                          : { backgroundImage: `url(${bg.src})`, backgroundSize: "cover", backgroundPosition: "center" }
                      }
                    >
                      {bg.id === backgroundId ? <Check className="size-4 drop-shadow" style={{ color: bg.ink }} aria-hidden="true" /> : null}
                    </button>
                  </li>
                ))}
              </ul>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  pickUpload(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              {uploadError ? (
                <p className="mt-2.5 text-sm text-red-400" role="alert">
                  {uploadError}
                </p>
              ) : null}
              {upload ? (
                <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  Your photo stays on your device. It isn't uploaded anywhere.
                  <button type="button" onClick={removeUpload} className="inline-flex min-h-8 items-center gap-1 text-fg hover:underline">
                    <X className="size-3.5" aria-hidden="true" />
                    Remove photo
                  </button>
                </p>
              ) : uploadError ? null : (
                <p className="mt-2.5 text-xs text-muted">Tap the photo button to use your own picture. It stays on your device.</p>
              )}
              {backgroundId === CUSTOM_BACKGROUND_ID ? (
                <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-muted">
                  {(["Top", "Bottom"] as const).map((label, index) => (
                    <label key={label} className="flex min-h-11 items-center gap-2">
                      <input
                        type="color"
                        value={customColors[index]}
                        onChange={(event) => {
                          const next = [...customColors] as [string, string];
                          next[index] = event.target.value;
                          setCustomColors(next);
                        }}
                        className="size-9 cursor-pointer rounded-full border border-border bg-transparent p-0.5"
                      />
                      {label} colour
                    </label>
                  ))}
                </div>
              ) : null}
              {background.kind === "photo" ? (
                <label className="mt-4 flex items-center gap-3 text-sm text-muted">
                  <span className="w-20 shrink-0">Darken</span>
                  <input
                    type="range"
                    min={0}
                    max={0.7}
                    step={0.05}
                    value={dim}
                    onChange={(event) => setDim(Number(event.target.value))}
                    className="w-full accent-[var(--color-fg)]"
                  />
                </label>
              ) : null}
              {background.kind === "photo" ? (
                <label className="mt-3 flex items-center gap-3 text-sm text-muted">
                  <span className="w-20 shrink-0">Soften</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={blur}
                    onChange={(event) => setBlur(Number(event.target.value))}
                    className="w-full accent-[var(--color-fg)]"
                    aria-label="Soften photo"
                  />
                </label>
              ) : null}
            </Field>

            <Field label="Font">
              <ul className="flex flex-wrap gap-2">
                {MAKER_FONTS.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      aria-pressed={f.id === fontId}
                      onClick={() => setFontId(f.id)}
                      className={cn(
                        "min-h-11 rounded-full px-4 text-base",
                        f.id === fontId ? "bg-fg text-bg" : "bg-elevated text-fg hover:bg-surface",
                      )}
                      style={{ fontFamily: f.family, fontWeight: f.weight, fontStyle: f.style ?? "normal", textTransform: f.upper ? "uppercase" : undefined }}
                    >
                      {f.label}
                    </button>
                  </li>
                ))}
              </ul>
              <label className="mt-4 flex items-center gap-3 text-sm text-muted">
                <span className="w-20 shrink-0">Size</span>
                <input
                  type="range"
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  value={size}
                  onChange={(event) => setSize(Number(event.target.value))}
                  className="w-full accent-[var(--color-fg)]"
                  aria-label="Text size"
                />
                <span className="w-12 shrink-0 text-right tabular-nums">{Math.round(size * 100)}%</span>
              </label>
            </Field>

            <Field label="Text style">
              <Segmented items={TEXT_STYLES} value={textStyle} onChange={pickTextStyle} wrap />
              {textStyle === "fill" ? (
                <p className="mt-2.5 text-xs text-muted">
                  Your letters show the background picture and the rest turns black. Upload your own photo or pick a picture background.
                </p>
              ) : STYLE_FONTS[textStyle] ? (
                <p className="mt-2.5 text-xs text-muted">This style picked a font that suits it. You can change the font above.</p>
              ) : null}
            </Field>
            <Field label="Alignment">
              <Segmented items={ALIGNS} value={align} onChange={setAlign} />
            </Field>

            <div className="grid gap-6 sm:grid-cols-2">
              <Field label="Text colour">
                <ul className="flex flex-wrap gap-2.5">
                  {MAKER_INKS.map((color) => {
                    const active = (ink ?? background.ink).toLowerCase() === color.toLowerCase();
                    return (
                      <li key={color}>
                        <button
                          type="button"
                          aria-label={`Text colour ${color}`}
                          aria-pressed={active}
                          onClick={() => setInk(color)}
                          className={cn(
                            "size-11 rounded-full ring-1 ring-border transition-transform hover:scale-105",
                            active && "ring-2 ring-fg ring-offset-2 ring-offset-bg",
                          )}
                          style={{ backgroundColor: color }}
                        />
                      </li>
                    );
                  })}
                  <li>
                    <label
                      title="Any colour"
                      className="relative grid size-11 cursor-pointer place-items-center overflow-hidden rounded-full ring-1 ring-border"
                      style={{ backgroundImage: "conic-gradient(#f87171, #fbbf24, #34d399, #60a5fa, #a78bfa, #f472b6, #f87171)" }}
                    >
                      <span className="sr-only">Pick any text colour</span>
                      <input
                        type="color"
                        value={ink ?? background.ink}
                        onChange={(event) => setInk(event.target.value)}
                        className="absolute inset-0 size-full cursor-pointer opacity-0"
                      />
                    </label>
                  </li>
                </ul>
              </Field>
              <Field label="Position">
                <p className="-mt-1 mb-2.5 text-xs text-subtle">Or drag the text on the phone. Pinch it to resize.</p>
                <Segmented
                  items={POSITIONS}
                  value={place ? ("" as MakerPosition) : position}
                  onChange={(value) => {
                    setPlace(null);
                    setPosition(value);
                  }}
                />
              </Field>
            </div>

            <Field label={format === "phone" ? "Phone size" : "Credit"}>
              {format === "phone" ? (
              <select
                value={screenId}
                onChange={(event) => setScreenId(event.target.value)}
                className={cn(textInputClass, "min-h-11")}
                aria-label="Phone size"
              >
                {MAKER_SCREENS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} · {s.width} × {s.height}
                  </option>
                ))}
              </select>
              ) : null}
              <label className={cn("flex min-h-11 items-center gap-3 text-sm text-muted", format === "phone" && "mt-4")}>
                <input type="checkbox" checked={credit} onChange={(event) => setCredit(event.target.checked)} className="size-4 accent-[var(--color-fg)]" />
                Add a small mrwallpaper.org credit
              </label>
            </Field>

            <div className="space-y-2 lg:hidden">
              <DownloadButton of={MAKER} className="h-12 w-full" onClick={() => void download()}>
                Download {what}
              </DownloadButton>
              {format === "banner" ? (
                <Button variant="secondary" className="h-11 w-full" onClick={() => void download(true)} disabled={saving}>
                  <LayoutGrid className="size-4" />
                  Download as 3 tiles
                </Button>
              ) : null}
              <div className="flex gap-2">
                <SecondaryButton onClick={shareDesign} icon={<Link2 className="size-4" aria-hidden="true" />}>
                  Share design
                </SecondaryButton>
                <SecondaryButton onClick={surprise} icon={<Shuffle className="size-4" aria-hidden="true" />}>
                  Surprise me
                </SecondaryButton>
              </div>
              {shareNote ? (
                <p className="break-all text-center text-xs text-muted" role="status">
                  {shareNote}
                </p>
              ) : null}
            </div>
          </div>
        </div>
        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}

/**
 * Preview for TikTok banners and PFPs: the design itself, with the banner's
 * 3-tile cut lines or the round crop that profile pictures get.
 */
function FramePreview({ src, format }: { src: string; format: Exclude<MakerFormat, "phone"> }) {
  if (format === "pfp") {
    return (
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl">
        <img src={src} alt="Your profile picture" className="block size-full object-cover" draggable={false} fetchPriority="high" />
        {/* Corners outside the circle are dimmed: most apps crop PFPs round. */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0_/_0.55)] ring-1 ring-white/50"
          aria-hidden="true"
        />
      </div>
    );
  }
  const W = MAKER_FORMAT_SCREENS.banner.width;
  const H = MAKER_FORMAT_SCREENS.banner.height;
  const [first] = tileRects(W, H);
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  return (
    <div className="relative w-full overflow-hidden rounded-2xl ring-1 ring-border" style={{ aspectRatio: `${W} / ${H}` }}>
      <img src={src} alt="Your TikTok banner" className="block size-full object-cover" draggable={false} fetchPriority="high" />
      {first ? (
        <div
          className="pointer-events-none absolute border border-dashed border-white/60"
          style={{ left: pct(first.x, W), top: pct(first.y, H), width: pct(first.w * 3, W), height: pct(first.h, H) }}
          aria-hidden="true"
        >
          <div className="absolute inset-y-0 left-1/3 border-l border-dashed border-white/60" />
          <div className="absolute inset-y-0 left-2/3 border-l border-dashed border-white/60" />
        </div>
      ) : null}
    </div>
  );
}

function SecondaryButton({ onClick, icon, children }: { onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface"
    >
      {icon}
      {children}
    </button>
  );
}

type ScreenRect = { left: number; top: number; width: number; height: number };

/**
 * An invisible grip laid over the text on the phone preview. One finger (or the
 * mouse) drags the text anywhere on the wallpaper; two fingers pinch its size.
 * Sizes are worked out in the phone's own, unscaled pixels, because the phone
 * mockup is scaled down with a CSS transform on small screens.
 */
function TextHandle({
  phoneRef,
  box,
  aspect,
  watch,
  place,
  size,
  draggingRef,
  onPlace,
  onSize,
}: {
  phoneRef: RefObject<HTMLDivElement | null>;
  box: MakerTextBox | null;
  aspect: number;
  watch: string;
  place: MakerPlace | null;
  size: number;
  draggingRef: RefObject<boolean>;
  onPlace: (place: MakerPlace) => void;
  onSize: (size: number) => void;
}) {
  const [rect, setRect] = useState<ScreenRect | null>(null);
  const [active, setActive] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; place: MakerPlace; dist: number; size: number } | null>(null);
  const latest = useRef({ place, size, box, rect });
  latest.current = { place, size, box, rect };

  // Where the wallpaper itself sits inside the phone mockup, in unscaled pixels.
  useEffect(() => {
    const phone = phoneRef.current;
    if (!phone) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const img = phone.querySelector<HTMLImageElement>(".mw-phone-screen img") ?? phone.querySelector<HTMLImageElement>("img");
        if (!img) return setRect(null);
        const outer = phone.getBoundingClientRect();
        const inner = img.getBoundingClientRect();
        if (!outer.width || !inner.width) return setRect(null);
        const ratio = phone.offsetWidth / outer.width;
        const left = (inner.left - outer.left) * ratio;
        const top = (inner.top - outer.top) * ratio;
        const w = inner.width * ratio;
        const h = inner.height * ratio;
        // The plate uses object-cover, so the wallpaper can spill past its box.
        const width = w / h > aspect ? w : h * aspect;
        const height = w / h > aspect ? w / aspect : h;
        setRect({ left: left + (w - width) / 2, top: top + (h - height) / 2, width, height });
      });
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(phone);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [phoneRef, aspect, watch]);

  if (!box || !rect) return null;

  const pad = 14;
  const style: CSSProperties = {
    left: rect.left + box.x * rect.width - pad,
    top: rect.top + box.y * rect.height - pad,
    width: box.w * rect.width + pad * 2,
    height: box.h * rect.height + pad * 2,
  };

  function begin() {
    const list = [...pointers.current.values()];
    const { place: p, size: s, box: b } = latest.current;
    const start = p ?? (b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: 0.5, y: 0.5 });
    const dist = list.length > 1 ? Math.hypot(list[0]!.x - list[1]!.x, list[0]!.y - list[1]!.y) : 0;
    gesture.current = { x: list[0]?.x ?? 0, y: list[0]?.y ?? 0, place: start, dist, size: s };
  }

  function end(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) {
      gesture.current = null;
      draggingRef.current = false;
      setActive(false);
    } else begin();
  }

  return (
    <div
      role="presentation"
      className={cn(
        "absolute z-20 cursor-grab touch-none rounded-xl border border-dashed border-transparent transition-colors select-none",
        active ? "cursor-grabbing border-white/60 bg-white/5" : "hover:border-white/40",
      )}
      style={style}
      onPointerDown={(event) => {
        if (event.button !== 0 && event.pointerType === "mouse") return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        draggingRef.current = true;
        setActive(true);
        begin();
      }}
      onPointerMove={(event) => {
        if (!pointers.current.has(event.pointerId)) return;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const g = gesture.current;
        const phone = phoneRef.current;
        const r = latest.current.rect;
        if (!g || !phone || !r) return;
        const list = [...pointers.current.values()];
        if (list.length > 1 && g.dist > 0) {
          const dist = Math.hypot(list[0]!.x - list[1]!.x, list[0]!.y - list[1]!.y);
          const next = Math.min(1.4, Math.max(0.7, Math.round(((g.size * dist) / g.dist) * 20) / 20));
          if (next !== latest.current.size) onSize(next);
          return;
        }
        const ratio = phone.offsetWidth / (phone.getBoundingClientRect().width || 1);
        const dx = ((list[0]!.x - g.x) * ratio) / r.width;
        const dy = ((list[0]!.y - g.y) * ratio) / r.height;
        onPlace({
          x: Math.min(1, Math.max(0, Math.round((g.place.x + dx) * 1000) / 1000)),
          y: Math.min(1, Math.max(0, Math.round((g.place.y + dy) * 1000) / 1000)),
        });
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 font-sans text-sm font-medium text-fg">{label}</h2>
      {children}
    </section>
  );
}

/** Small drawn shape for each format card: a phone, a circle or a wide strip. */
function FormatIcon({ format, active }: { format: MakerFormat; active: boolean }) {
  const tone = active ? "border-fg" : "border-subtle";
  if (format === "phone") return <span aria-hidden="true" className={cn("block h-5 w-3 rounded-[4px] border-[1.5px]", tone)} />;
  if (format === "pfp") return <span aria-hidden="true" className={cn("block size-5 rounded-full border-[1.5px]", tone)} />;
  return <span aria-hidden="true" className={cn("mt-1 block h-3 w-7 rounded-[3px] border-[1.5px]", tone)} />;
}

function Segmented<T extends string>({
  items,
  value,
  onChange,
  wrap = false,
}: {
  items: Array<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  wrap?: boolean;
}) {
  return (
    <div className={cn("bg-elevated p-1", wrap ? "inline-flex max-w-full flex-wrap gap-y-1 rounded-3xl" : "inline-flex rounded-full")} role="group">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
          className={cn(
            "min-h-10 rounded-full px-4 text-sm transition-colors",
            item.id === value ? "bg-fg text-bg" : "text-muted hover:text-fg",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function Presets({
  items,
  active,
  onPick,
}: {
  items: Array<{ key: string; label: string }>;
  active: string;
  onPick: (key: string) => void;
}) {
  return (
    <ul className="flex flex-wrap gap-1.5 pt-1">
      {items.map((item) => (
        <li key={item.key}>
          <button
            type="button"
            onClick={() => onPick(item.key)}
            className={cn(
              "min-h-9 max-w-[16rem] truncate rounded-full px-3 text-xs",
              item.key === active ? "bg-fg text-bg" : "bg-elevated text-muted hover:text-fg",
            )}
          >
            {item.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Text boxes that bring up the on-screen keyboard (not colour, range or checkbox inputs). */
function isTypingField(target: EventTarget): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return ["text", "search", "url", "email", ""].includes(target.type);
}
