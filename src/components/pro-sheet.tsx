import { ArrowDownToLine, ExternalLink, Link2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { showActionToast } from "@/components/action-toast";
import { freePicture, LocalDay, LockBadge, MarkedPicture, rememberPro } from "@/components/pro-tile";
import { SoftLink } from "@/components/soft-link";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { qualityLabel } from "@/lib/download-sizes";
import type { ProFree, ProOffer, ProPeek } from "@/lib/pro/catalog";
import { savePicture } from "@/lib/save-picture";
import { getMyPro, openProDesign, type MyPro, type ProDownload } from "@/lib/server/pro";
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

const CONNECT = "/auth/patreon/start";
export const PRIMARY = "mw-chrome-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] px-6 text-[15px] font-semibold outline-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
export const SECONDARY = "mw-glass-button inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] px-5 text-[15px] font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What the person looking has of Pro. Null until it is known, and for someone who isn't signed in. */
export function useMyPro() {
  const { user, isPending } = useCurrentUserState();
  const [me, setMe] = useState<MyPro | null>(null);
  const [wentToJoin, setWentToJoin] = useState(false);
  const userId = user?.id ?? null;

  const refresh = useCallback(() => {
    void getMyPro()
      .then((answer) => {
        setMe(answer);
        rememberPro(answer.pro);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    // A visitor who isn't signed in has nothing to ask the server about.
    if (!isPending && userId) refresh();
  }, [isPending, userId, refresh]);

  // Coming back from Patreon's tab: Pro may have been switched on meanwhile.
  useEffect(() => {
    if (!wentToJoin || !userId || me?.pro) return;
    const look = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [wentToJoin, userId, me?.pro, refresh]);

  return { me, refresh, waiting: wentToJoin, onJoin: useCallback(() => setWentToJoin(true), []) };
}

/** The sheet over whichever page its tile is on. */
export function ProSheet({ item, free, offer }: { item: ProPeek & { pack: string }; free: ProFree | null; offer: ProOffer }) {
  const { me, waiting, onJoin } = useMyPro();
  return createPortal(
    <Viewer
      item={item}
      pack={item.pack}
      mode={free ? "free" : me?.pro ? "member" : "locked"}
      free={free}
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
  const joined = waiting && !me?.connected;
  const joinLink = offer.joinUrl ? (
    <a href={offer.joinUrl} target="_blank" rel="noopener" onClick={onJoin} className={joined ? SECONDARY : PRIMARY}>
      Join for {offer.price}
      <ExternalLink className="size-4" aria-hidden="true" />
    </a>
  ) : null;
  // A full page load on purpose: this address answers with a trip to Patreon.
  const connect = (
    <a href={CONNECT} className={joined || !joinLink ? PRIMARY : SECONDARY}>
      <Link2 className="size-4" aria-hidden="true" />
      {joined ? "I’ve joined, connect my Patreon" : me?.connected ? "Check my membership" : "Connect Patreon"}
    </a>
  );
  return (
    <div>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        {joined ? connect : joinLink}
        {joined ? joinLink : connect}
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        {me?.declined
          ? "Patreon couldn’t take your last payment. Update your card there and Pro comes back by itself."
          : me?.connected
            ? "Your Patreon is connected. Pro switches on here by itself once you join."
            : "You pay on Patreon and can cancel there any time. Already a member? Connect once and your packs open."}
      </p>
    </div>
  );
}

export function useSave() {
  const [state, setState] = useState<"idle" | "busy" | "tap">("idle");
  async function save(find: () => Promise<{ url: string; filename: string } | null>) {
    setState("busy");
    const file = await find().catch(() => null);
    const saved = file ? await savePicture(file.url, file.filename) : "failed";
    setState(saved === "tap" ? "tap" : "idle");
    if (saved === "saved") showActionToast("Saved to your device");
    if (saved === "failed") showActionToast(navigator.onLine ? "That didn’t download. Please try again." : "You’re offline. Connect and try again.");
  }
  return { save, busy: state === "busy", label: state === "busy" ? "Getting the file…" : state === "tap" ? "Tap to save it" : null };
}

/** One design, large, with what this person can do with it. */
export function Viewer({
  item,
  pack,
  mode,
  free,
  price,
  join,
  openFile,
  onClose,
  more,
}: {
  item: ProPeek;
  pack: string;
  mode: "locked" | "member" | "free";
  /** The week's free design, when this is the one. */
  free: ProFree | null;
  price: string;
  join: ReactNode;
  openFile: OpenFile;
  onClose: () => void;
  /** Sits under the buttons. */
  more?: ReactNode;
}) {
  const [file, setFile] = useState<{ url: string; preview: string; filename: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const { save, busy, label } = useSave();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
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

  useEffect(() => {
    if (mode === "locked") return;
    if (free) {
      setFile({ url: freePicture(free, "full"), preview: freePicture(free, "preview"), filename: free.filename });
      return;
    }
    void openFile(item.id)
      .then((answer) => (answer.ok ? setFile(answer) : setFailed(true)))
      .catch(() => setFailed(true));
  }, [item, mode, free, openFile]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" tabIndex={-1} aria-label="Close" className="mw-backdrop absolute inset-0 bg-bg/80" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pro-viewer-title"
        className="mw-sheet relative flex max-h-[94dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[26px] bg-surface shadow-[var(--shadow-border)] sm:max-w-3xl sm:flex-row sm:overflow-hidden sm:rounded-[26px]"
      >
        <div className="relative mx-auto mt-5 h-[48dvh] shrink-0 overflow-hidden rounded-[20px] sm:m-0 sm:h-[min(78dvh,620px)] sm:rounded-none" style={{ aspectRatio: item.width > item.height ? "16 / 10" : "9 / 16" }}>
          <MarkedPicture item={item} eager />
          {file ? <img src={file.preview} alt={item.title} className="absolute inset-0 size-full object-cover" /> : null}
          {mode === "locked" ? <LockBadge className="absolute left-3 top-3" /> : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-8">
          <p className="text-sm text-muted">{pack}</p>
          <h2 id="pro-viewer-title" className="mt-1 font-display text-3xl leading-tight text-fg sm:text-4xl">{item.title}</h2>
          <p className="mt-1.5 text-sm text-muted">
            {qualityLabel(item.width, item.height)} · {item.width} × {item.height}
          </p>
          {mode === "locked" ? (
            <>
              <p className="mt-4 text-[15px] leading-relaxed text-fg">
                {item.opensAt ? (
                  <>
                    Members have this one now. It opens to everyone on <LocalDay at={item.opensAt} weekday="long" month="long" day="numeric" />. Join Pro
                    to save it today, together with every pack. It’s {price}.
                  </>
                ) : (
                  <>This is a small preview with our mark. Join Pro for the clean, full-size file, together with every other pack. It’s {price}.</>
                )}
              </p>
              <div className="mt-5">{join}</div>
            </>
          ) : failed ? (
            <p className="mt-4 text-[15px] leading-relaxed text-fg">This design didn’t open. Close it and try once more.</p>
          ) : (
            <button
              type="button"
              disabled={!file || busy}
              onClick={() => void save(async () => file)}
              className={cn(PRIMARY, "mt-6")}
            >
              <ArrowDownToLine className="size-4" aria-hidden="true" />
              {label ?? "Save full size"}
            </button>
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
