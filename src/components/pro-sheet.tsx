import { ArrowDownToLine, ExternalLink, Link2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { showActionToast } from "@/components/action-toast";
import { BlurredPicture, freePicture, LocalDay, LockBadge, MarkedPicture } from "@/components/pro-tile";
import { SoftLink } from "@/components/soft-link";
import { qualityLabel } from "@/lib/download-sizes";
import type { ProFree, ProOffer, ProPeek } from "@/lib/pro/catalog";
import { CONNECT_PATH, joinOffer, joinStep } from "@/lib/pro/join";
import { savePicture, type Saved } from "@/lib/save-picture";
import { useMyPro } from "@/lib/pro/use-my-pro";
import type { Standing } from "@/lib/pro/standing";
import { openProDesign, type MyPro, type ProDownload } from "@/lib/server/pro";
import { closeSheet } from "@/lib/sheet-history";
import { cn } from "@/lib/utils";

/**
 * The sheet of one Pro or early access design. The Pro page shows it, and the
 * gallery opens it right over the wallpapers, so closing it leaves you where
 * you were.
 */

export type OpenFile = (id: string) => Promise<ProDownload>;

/** The server checks the membership each time. */
export const openFile: OpenFile = (id) => openProDesign({ data: { id } });

export const PRIMARY = "mw-chrome-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] px-6 text-[15px] font-semibold outline-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
export const SECONDARY = "mw-glass-button inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] px-5 text-[15px] font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What the sheet offers: `checking` while it isn't known whether this person has Pro, `unsure` when that couldn't be found out. */
export type ViewerMode = "locked" | "member" | "free" | "checking" | "unsure";

export const modeOf = (standing: Standing): ViewerMode => (standing === "visitor" ? "locked" : standing);

/** The sheet over whichever page its tile is on. */
export function ProSheet({ item, free, offer, picture }: { item: ProPeek & { pack: string }; free: ProFree | null; offer: ProOffer; picture?: string }) {
  const { me, standing, refresh, waiting, onJoin } = useMyPro();
  return createPortal(
    <Viewer
      item={item}
      pack={item.pack}
      mode={free ? "free" : modeOf(standing)}
      free={free}
      picture={picture}
      onCheck={refresh}
      price={offer.price}
      join={<JoinButtons offer={offer} me={me} waiting={waiting} onJoin={onJoin} />}
      openFile={openFile}
      onClose={closeSheet}
      more={
        // In place of the sheet's own step, so that back leads to the gallery.
        <SoftLink
          href="/pro"
          replace
          className="mt-3 inline-flex min-h-11 items-center self-start text-sm font-medium text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          See everything in Pro
        </SoftLink>
      }
    />,
    document.body,
  );
}

/** What someone without Pro can do next. Which button leads depends on how far they are. */
export function JoinButtons({ offer, me, waiting, onJoin }: { offer: ProOffer; me: MyPro | null; waiting: boolean; onJoin: () => void }) {
  const say = joinOffer(joinStep(me, waiting), offer.price);
  const connectFirst = say.first === "connect" || !offer.joinUrl;
  const join = offer.joinUrl ? (
    <a href={offer.joinUrl} target="_blank" rel="noopener" onClick={onJoin} className={connectFirst ? SECONDARY : PRIMARY}>
      {say.join}
      <ExternalLink className="size-4" aria-hidden="true" />
      <span className="sr-only">(opens Patreon)</span>
    </a>
  ) : null;
  // A full page load on purpose: this address answers with a trip to Patreon.
  const connect = (
    <a href={CONNECT_PATH} className={connectFirst ? PRIMARY : SECONDARY}>
      <Link2 className="size-4" aria-hidden="true" />
      {say.connect}
    </a>
  );
  return (
    <div>
      {say.title ? <p className="mb-3 text-[15px] font-semibold text-fg">{say.title}</p> : null}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        {connectFirst ? connect : join}
        {connectFirst ? join : connect}
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">{say.text}</p>
    </div>
  );
}

type Found = { url: string; filename: string } | null;

export function useSave() {
  const [state, setState] = useState<"idle" | "busy" | "tap">("idle");
  /** `renew` finds the file again when its address has run out. Without it, the answer is "gone". */
  async function save(find: () => Promise<Found>, renew?: () => Promise<Found>): Promise<Saved> {
    setState("busy");
    const file = await find().catch(() => null);
    let saved: Saved = file ? await savePicture(file.url, file.filename) : "failed";
    if (saved === "gone" && renew) {
      const fresh = await renew().catch(() => null);
      saved = fresh ? await savePicture(fresh.url, fresh.filename) : "failed";
      if (saved === "gone") saved = "failed";
    }
    setState(saved === "tap" ? "tap" : "idle");
    if (saved === "saved") showActionToast("Saved to your device");
    if (saved === "failed") showActionToast(navigator.onLine ? "That didn’t download. Please try again." : "You’re offline. Connect and try again.");
    return saved;
  }
  return { save, busy: state === "busy", label: state === "busy" ? "Getting the file…" : state === "tap" ? "Tap to save it" : null };
}

/** The time, looked at again once `next` has come. */
export function useNowAt(next: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const left = next === null ? 0 : next - Date.now();
    // A longer wait than a browser's timer can count is nobody's visit.
    if (left <= 0 || left > 2 ** 31 - 1) return;
    const timer = window.setTimeout(() => setNow(Date.now()), left + 50);
    return () => window.clearTimeout(timer);
  }, [next]);
  return now;
}

type File = { url: string; preview: string; filename: string };

/** One design, large, with what this person can do with it. */
export function Viewer({
  item,
  pack,
  mode,
  free,
  picture,
  price,
  join,
  openFile,
  onCheck,
  onClose,
  more,
}: {
  item: ProPeek;
  pack: string;
  mode: ViewerMode;
  /** The week's free design, when this is the one. */
  free: ProFree | null;
  /** The clear small picture its tile already shows, for someone who may have it. */
  picture?: string;
  price: string;
  join: ReactNode;
  openFile: OpenFile;
  /** Asks again whether this person has Pro. */
  onCheck: () => void;
  onClose: () => void;
  /** Sits under the buttons. */
  more?: ReactNode;
}) {
  const yours = mode === "member" || mode === "free";
  const [file, setFile] = useState<File | null>(null);
  /** Why there is no file: "over" is a free week that ended. */
  const [trouble, setTrouble] = useState<"failed" | "gone" | "over" | null>(null);
  const asked = useRef<Promise<File | null>>(Promise.resolve(null));
  const { save, busy, label } = useSave();
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // Opened before it was known who is looking: it keeps the height it opened with.
  const [keepHeight] = useState(mode === "checking");
  const now = useNowAt(free ? free.endsAt : item.opensAt);
  /** It opened to everyone while it was on the screen, or the page under it is from before. */
  const open = !free && item.opensAt !== null && item.opensAt <= now;
  const over = free !== null && (trouble === "over" || free.endsAt <= now);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab") return;
      // The page behind is out of reach while the sheet is open.
      const stops = [...(sheetRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [])].filter((stop) => stop.offsetParent !== null);
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (stops.length === 0 || (document.activeElement !== edge && sheetRef.current?.contains(document.activeElement))) return;
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])!.focus();
    };
    const { overflow, paddingRight } = document.body.style;
    // A desktop scrollbar leaves its width behind, or the page under the sheet would shift.
    const bar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const find = useCallback((): Promise<File | null> => {
    setTrouble(null);
    const answer = openFile(item.id).then(
      (told) => {
        if (told.ok) {
          setFile(told);
          return told;
        }
        setTrouble(told.why === "gone" ? "gone" : "failed");
        // It ended a moment ago: the sheet then shows the way back in.
        if (told.why === "locked") onCheck();
        return null;
      },
      () => {
        setTrouble("failed");
        return null;
      },
    );
    asked.current = answer;
    return answer;
  }, [item.id, openFile, onCheck]);

  useEffect(() => {
    if (!yours) return;
    if (free) {
      const open = { url: freePicture(free, "full"), preview: freePicture(free, "preview"), filename: free.filename };
      asked.current = Promise.resolve(open);
      setFile(open);
      return;
    }
    void find();
  }, [yours, free, find]);

  const again = (text: string, act: () => void) => (
    <>
      <p className="mt-4 text-[15px] leading-relaxed text-fg">{text}</p>
      <button type="button" onClick={act} className={cn(SECONDARY, "mt-5 w-full sm:w-fit")}>
        Try again
      </button>
    </>
  );
  const locked = (
    <>
      <p className="mt-4 text-[15px] leading-relaxed text-fg">
        {item.opensAt ? (
          <>
            Members have this one now. It opens to everyone on <LocalDay at={item.opensAt} weekday="long" month="long" day="numeric" />. Join Pro to
            save it today, together with every pack. It’s {price}.
          </>
        ) : (
          <>This is a small preview with our mark. Join Pro for the clean, full-size file, together with every other pack. It’s {price}.</>
        )}
      </p>
      <div className="mt-5">{join}</div>
    </>
  );
  const plain = (text: ReactNode, href: string, label: string) => (
    <>
      <p className="mt-4 text-[15px] leading-relaxed text-fg">{text}</p>
      <SoftLink href={href} className={cn(PRIMARY, "mt-5 w-full sm:w-fit")}>
        {label}
      </SoftLink>
    </>
  );
  const saveIt = async () => {
    const saved = await save(() => asked.current, free ? undefined : find);
    if (saved === "gone") setTrouble("over");
  };
  const moved = over
    ? plain("Its free week is over. Another Pro design is free now.", "/pro#free", "See this week’s design")
    : open
      ? plain("This one is free for everyone now.", item.path ?? "/wallpapers", item.path ? "Open its page" : "See the free gallery")
      : trouble === "gone"
        ? plain("This design isn’t in Pro any more.", "/pro", "See what’s in Pro")
        : null;
  const part = moved ?? {
    locked,
    checking: <Checking />,
    unsure: again("We couldn’t check whether you have Pro just now.", onCheck),
    member: null,
    free: null,
  }[mode] ?? (trouble ? (
    again("This design didn’t open.", () => void find())
  ) : (
    <>
      {item.opensAt && mode === "member" ? (
        <p className="mt-4 text-[15px] leading-relaxed text-fg">
          Yours now. It opens to everyone on <LocalDay at={item.opensAt} weekday="long" month="long" day="numeric" />.
        </p>
      ) : null}
      {free ? (
        <p className="mt-4 text-[15px] leading-relaxed text-fg">
          A Pro design, free for everyone until <LocalDay at={free.endsAt - 60_000} weekday="long" month="long" day="numeric" />. Save it and it’s yours to keep.
        </p>
      ) : null}
      <button type="button" disabled={busy} onClick={() => void saveIt()} className={cn(PRIMARY, "mt-5 w-full")}>
        <ArrowDownToLine className="size-4" aria-hidden="true" />
        {label ?? "Save full size"}
      </button>
    </>
  ));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" tabIndex={-1} aria-label="Close" className="mw-backdrop absolute inset-0 bg-bg/80" onClick={onClose} />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pro-viewer-title"
        className="mw-sheet relative flex max-h-[94dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[26px] bg-surface shadow-[var(--shadow-border)] sm:max-w-3xl sm:flex-row sm:overflow-hidden sm:rounded-[26px]"
      >
        <div className="relative mx-auto mt-5 h-[48dvh] shrink-0 overflow-hidden rounded-[20px] sm:m-0 sm:h-[min(78dvh,620px)] sm:rounded-none" style={{ aspectRatio: item.width > item.height ? "16 / 10" : "9 / 16" }}>
          {yours && picture ? (
            <>
              <BlurredPicture blur={item.blur} />
              <img src={picture} alt={item.title} className="absolute inset-0 size-full object-cover" />
            </>
          ) : (
            <MarkedPicture item={item} eager />
          )}
          {yours && file ? <SharpPicture key={file.preview} src={file.preview} alt={item.title} /> : null}
          {mode === "locked" && !open ? <LockBadge className="absolute left-3 top-3" /> : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-8">
          <p className="text-sm text-muted">{pack}</p>
          <h2 id="pro-viewer-title" className="mt-1 font-display text-3xl leading-tight text-fg sm:text-4xl">{item.title}</h2>
          <p className="mt-1.5 text-sm text-muted">
            {qualityLabel(item.width, item.height)} · {item.width} × {item.height}
          </p>
          {keepHeight && mode !== "locked" && !moved ? (
            <div className="grid [&>*]:[grid-area:1/1]">
              <div className="invisible" aria-hidden="true">{locked}</div>
              <div>{part}</div>
            </div>
          ) : (
            part
          )}
          {more}
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-bg/60 text-fg outline-none backdrop-blur-sm focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Comes in over the small picture once it is there, so nothing blinks. */
function SharpPicture({ src, alt }: { src: string; alt: string }) {
  const [here, setHere] = useState(false);
  return (
    <img
      src={src}
      alt={alt}
      onLoad={() => setHere(true)}
      className={cn("absolute inset-0 size-full object-cover transition-opacity duration-200", here ? "opacity-100" : "opacity-0")}
    />
  );
}

/** Neither "join" nor "save" until it is known which of the two is right. */
function Checking() {
  return (
    <div className="animate-pulse" role="status">
      <span className="sr-only">Checking your membership</span>
      <span className="mt-5 block h-4 w-full rounded-full bg-elevated" />
      <span className="mt-2.5 block h-4 w-3/5 rounded-full bg-elevated" />
      <span className="mt-6 block h-12 w-full rounded-[14px] bg-elevated" />
    </div>
  );
}
