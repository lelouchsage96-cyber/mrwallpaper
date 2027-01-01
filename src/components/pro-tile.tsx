import { ArrowRight, Clock3, Gift, Lock, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { showActionToast } from "@/components/action-toast";
import { isPlainClick, SoftLink } from "@/components/soft-link";
import type { ProFree, ProOffer, ProPeek, ProTeasers } from "@/lib/pro/catalog";
import { useMemberPictures } from "@/lib/pro/use-my-pro";
import { closeSheet, openSheet } from "@/lib/sheet-history";
import { useSheet } from "@/lib/use-sheet";
import { cn } from "@/lib/utils";

/**
 * For whatever holds a locked picture. It keeps the browser's own ways of
 * saving a picture away from it: right click, drag and a long press. That only
 * makes it harder. The picture itself is small and marked.
 */
export const lockedSpot = {
  "data-locked": "",
  onContextMenu: (event: SyntheticEvent) => event.preventDefault(),
  onDragStart: (event: SyntheticEvent) => event.preventDefault(),
};

export function LockBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "mw-lock grid size-11 place-items-center rounded-full bg-black/45 text-white shadow-[0_6px_20px_rgb(0_0_0_/_0.35)] ring-1 ring-white/30",
        className,
      )}
      aria-hidden="true"
    >
      <Lock className="size-[18px]" strokeWidth={2.1} />
    </span>
  );
}

/**
 * The stand-in until a picture has loaded: a tiny one stretched large. The
 * filter only smooths its few pixels out.
 */
export function BlurredPicture({ blur, className }: { blur: string; className?: string }) {
  return <img src={blur} alt="" aria-hidden="true" decoding="async" className={cn("size-full scale-[1.12] object-cover blur-[7px]", className)} />;
}

const TILE =
  "group relative block self-start overflow-hidden rounded-[16px] bg-elevated text-left ring-1 outline-none transition-[transform,box-shadow] duration-200 ease-out focus-visible:ring-2 focus-visible:ring-ring lg:hover:-translate-y-0.5";

/** A day on this person's own calendar. The server can't know it, so it starts from one both agree on. */
export function LocalDay({ at, ...options }: { at: number } & Intl.DateTimeFormatOptions) {
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  return <>{new Date(at).toLocaleDateString("en-US", { ...options, ...(here ? {} : { timeZone: "Asia/Kathmandu" }) })}</>;
}

/** "Free for everyone on Mon, Jan 4", for an early access wallpaper. */
export function OpensLine({ at }: { at: number }) {
  return (
    <>
      Free for everyone on <LocalDay at={at} weekday="short" month="short" day="numeric" />
    </>
  );
}

export function ProTag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide shadow-sm",
        className ?? "bg-[#cdb9ff] text-[#2e1065]",
      )}
    >
      {children}
    </span>
  );
}

function Caption({ title, line }: { title: string; line: ReactNode }) {
  return (
    <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/75 via-black/30 to-transparent px-3 pb-3 pt-12 text-white">
      <span className="line-clamp-2 text-sm font-medium leading-snug">{title}</span>
      <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-white/80">{line}</span>
    </span>
  );
}

/** What everyone may see of a locked design: clear, small and marked. The blur shows until it is here. */
export function MarkedPicture({ item, eager, className }: { item: Pick<ProPeek, "title" | "blur" | "marked">; eager?: boolean; className?: string }) {
  return (
    <>
      <BlurredPicture blur={item.blur} className={className} />
      {item.marked ? (
        <img
          src={item.marked}
          alt={item.title}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={(event) => (event.currentTarget.hidden = true)}
          className={cn("absolute inset-0 size-full object-cover", className)}
        />
      ) : null}
    </>
  );
}

/** One Pro design as a picture tile: marked with a lock, or the clean one for someone who may have it. */
export function ProPicture({ item, picture, line }: { item: ProPeek; picture?: string; line: ReactNode }) {
  const [failed, setFailed] = useState(false);
  return (
    <span {...(picture ? null : lockedSpot)} className={cn("relative block overflow-hidden", item.width > item.height ? "aspect-[16/10]" : "aspect-[9/16]")}>
      {picture && !failed ? (
        <>
          <BlurredPicture blur={item.blur} />
          <img
            src={picture}
            alt={item.title}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className="absolute inset-0 size-full object-cover"
          />
        </>
      ) : (
        <MarkedPicture item={item} className="transition-transform duration-300 ease-out lg:group-hover:scale-[1.03]" />
      )}
      {picture ? null : <LockBadge className="absolute right-2 top-2 size-8 [&>svg]:size-[15px]" />}
      <Caption title={item.title} line={line} />
    </span>
  );
}

type SheetCode = typeof import("@/components/pro-sheet");
let sheetCode: SheetCode | null = null;

const loadSheet = () => import("@/components/pro-sheet").then((code) => (sheetCode = code));

/**
 * Loads it without anyone waiting for it, so nothing may come of it when that
 * fails: a page repairs itself by loading again (see __root), and this mustn't.
 */
function loadQuietly(): Promise<unknown> {
  const page = window as Window & { __mwQuiet?: number };
  page.__mwQuiet = (page.__mwQuiet ?? 0) + 1;
  return loadSheet()
    .catch(() => undefined)
    .finally(() => (page.__mwQuiet! -= 1));
}

/** As the page repairs itself in __root: not twice in a row. */
function reloadOnce(): boolean {
  try {
    const key = "mrwallpapers.preload-reload";
    if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 15_000) return false;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

function ready(): void {
  if (!sheetCode && navigator.onLine) void loadQuietly();
}

/** The sheet, or the dimmed page until its code is here. */
function Sheet(props: Parameters<SheetCode["ProSheet"]>[0]) {
  const [code, setCode] = useState(sheetCode);
  useEffect(() => {
    if (sheetCode) return setCode(sheetCode);
    let gone = false;
    void loadQuietly()
      .then(() => {
        if (gone) return;
        if (sheetCode) return setCode(sheetCode);
        // After an update of the site its old files are gone. A fresh page has the new ones, and opens this sheet by itself.
        if (navigator.onLine && reloadOnce()) return;
        closeSheet();
        showActionToast(navigator.onLine ? "That didn’t open. Please try again." : "You’re offline. Connect and try again.");
      });
    return () => {
      gone = true;
    };
  }, []);
  if (code) return <code.ProSheet {...props} />;
  return createPortal(<button type="button" aria-label="Close" onClick={closeSheet} className="mw-backdrop fixed inset-0 z-50 bg-bg/80" />, document.body);
}

/**
 * Leads to a Pro design. A tap opens it over the page you are on, and closing
 * it leaves you where you were. The address is for a new tab.
 */
export function DesignLink({
  item,
  free = null,
  offer,
  picture,
  className,
  children,
  "aria-label": label,
}: {
  item: ProPeek & { pack: string };
  free?: ProFree | null;
  offer: ProOffer;
  /** The clear small picture, for someone who may have it. */
  picture?: string;
  className: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const open = useSheet() === item.id;
  // The sheet's few lines of code come once the page has gone quiet, or with the first touch.
  useEffect(() => {
    const quiet = window.setTimeout(ready, 4_000);
    return () => window.clearTimeout(quiet);
  }, []);
  return (
    <>
      <SoftLink
        href={free ? "/pro#free" : `/pro?design=${item.id}`}
        rel="nofollow"
        aria-label={label}
        className={className}
        onPointerEnter={ready}
        onFocus={ready}
        onClick={(event) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          openSheet(item.id);
        }}
      >
        {children}
      </SoftLink>
      {open ? <Sheet item={item} free={free} offer={offer} picture={picture} /> : null}
    </>
  );
}

function GalleryLocked({ item, offer }: { item: ProTeasers["locked"][number]; offer: ProOffer }) {
  const picture = useMemberPictures()?.[item.id];
  return (
    <DesignLink
      item={item}
      offer={offer}
      picture={picture}
      aria-label={picture ? `${item.title}, a Pro design` : `${item.title}, a locked Pro design. See MrWallpaper Pro`}
      className={cn(TILE, "ring-brand/45 lg:hover:shadow-[0_16px_40px_-12px_rgb(139_92_246_/_0.6)]")}
    >
      <ProPicture
        item={item}
        picture={picture}
        line={item.opensAt ? <OpensLine at={item.opensAt} /> : picture ? "Yours with Pro" : "Unlock with Pro"}
      />
      <ProTag>
        {item.opensAt ? <Clock3 className="size-3" aria-hidden="true" /> : <Sparkles className="size-3" aria-hidden="true" />}
        {item.opensAt ? "Early access" : "Pro"}
      </ProTag>
    </DesignLink>
  );
}

export const freePicture = (item: Pick<ProFree, "id" | "links">, kind: "card" | "preview" | "full") => item.links?.[kind] ?? `/api/pro/file/${item.id}/${kind}`;

function GalleryFree({ item, offer }: { item: ProTeasers["free"]; offer: ProOffer }) {
  return (
    <DesignLink
      item={item}
      free={item}
      offer={offer}
      picture={freePicture(item, "card")}
      aria-label={`${item.title}, a Pro design that is free this week`}
      className={cn(TILE, "ring-amber-400/60 lg:hover:shadow-[0_16px_40px_-12px_rgb(251_191_36_/_0.45)]")}
    >
      <ProPicture item={item} picture={freePicture(item, "card")} line="A Pro design, yours this week" />
      <ProTag className="bg-amber-400 text-black">
        <Gift className="size-3" aria-hidden="true" />
        Free this week
      </ProTag>
    </DesignLink>
  );
}

export type GridInsert = { at: number; id: string; node: ReactNode };

/** Fills the last row where the Pro tiles would leave it uneven: 24 wallpapers and 3 Pro tiles. */
export function nextPageTile(page: number): ReactNode {
  return (
    <SoftLink
      href={`/wallpapers?page=${page}`}
      className="group flex min-h-40 flex-col justify-end gap-1 rounded-[16px] bg-surface p-4 ring-1 ring-border outline-none transition-colors hover:bg-elevated focus-visible:ring-2 focus-visible:ring-ring sm:hidden lg:col-span-3 lg:flex lg:p-6"
    >
      <span className="font-display text-2xl leading-tight text-fg lg:text-4xl">More wallpapers</span>
      <span className="inline-flex items-center gap-1.5 text-sm text-muted">
        Page {page}
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </SoftLink>
  );
}

/** Which designs the tiles show, in the order of `proInserts`' places, so a member finds the same ones there. */
export const teased = (pro: ProTeasers | null | undefined, order: Array<"free" | number>): string[] =>
  pro ? order.flatMap((place) => (place === "free" ? pro.free.id : (pro.locked[place]?.id ?? []))) : [];

/** A design that this person can't open, such as one of a pack, before the wallpaper at `at`. */
export const lockedInsert = (item: ProTeasers["locked"][number], offer: ProOffer, at = 0, free: ProFree | null = null): GridInsert => ({
  at,
  id: `pro-${item.id}`,
  node: free?.id === item.id ? <GalleryFree item={{ ...free, pack: item.pack }} offer={offer} /> : <GalleryLocked item={item} offer={offer} />,
});

/**
 * Where Pro designs sit in a grid of free ones: `free` is the place of the
 * week's free design, `locked` the places of the others.
 */
export function proInserts(pro: ProTeasers | null | undefined, places: { free?: number; locked?: number[] }): GridInsert[] {
  if (!pro) return [];
  const inserts: GridInsert[] = (places.locked ?? []).flatMap((at, index) => {
    const item = pro.locked[index];
    return item ? [{ at, id: `pro-${item.id}`, node: <GalleryLocked item={item} offer={pro} /> }] : [];
  });
  if (places.free !== undefined) inserts.push({ at: places.free, id: `pro-${pro.free.id}`, node: <GalleryFree item={pro.free} offer={pro} /> });
  return inserts;
}
