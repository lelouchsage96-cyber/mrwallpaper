import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { ArrowDownToLine, BadgeCheck, Check, ExternalLink, Link2, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { showActionToast } from "@/components/action-toast";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { NotFoundPage } from "@/components/not-found-page";
import { BlurredPicture, freePicture, LockBadge, MarkedPicture, ProPicture, ProTag, rememberPro } from "@/components/pro-tile";
import { SiteFooter } from "@/components/site-footer";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { HOME_PATH } from "@/lib/brand";
import { qualityLabel } from "@/lib/download-sizes";
import { FREE_A_DAY, type ProFree, type ProPageData, type ProPeek } from "@/lib/pro/catalog";
import { savePicture } from "@/lib/save-picture";
import { pageHead } from "@/lib/seo";
import { demoMyPro, demoOpen, disconnectPatreon, getProPage, type DemoMode, type MyPro } from "@/lib/server/pro";
import { cn, formatBytes } from "@/lib/utils";

type ProSearch = { design?: string; patreon?: string };

export const Route = createFileRoute("/pro")({
  validateSearch: (search: Record<string, unknown>): ProSearch => ({
    design: typeof search.design === "string" && /^[a-z0-9]{12,32}$/.test(search.design) ? search.design : undefined,
    patreon: typeof search.patreon === "string" && /^[a-z]{1,10}$/.test(search.patreon) ? search.patreon : undefined,
  }),
  loader: async (): Promise<ProPageData> => {
    const page = await getProPage();
    // Not opened yet: the address doesn't exist for anyone.
    if (!page) throw notFound();
    return page;
  },
  staleTime: 60_000,
  head: ({ loaderData }) =>
    loaderData
      ? pageHead({
          title: "MrWallpaper Pro: members-only wallpaper packs",
          description: "Original MrWallpaper designs in packs made for members, plus one Pro design free for everyone each week.",
          path: "/pro",
        })
      : { meta: [{ title: "Page not found | MrWallpaper" }, { name: "robots", content: "noindex" }] },
  notFoundComponent: NotFoundPage,
  component: ProPage,
});

const CONNECT = "/auth/patreon/start";
const PRIMARY = "mw-chrome-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] px-6 text-[15px] font-semibold outline-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const SECONDARY = "mw-glass-button inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] px-5 text-[15px] font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring";

const ANSWERS: Record<string, string> = {
  ok: "You’re in. Every pack below is unlocked.",
  join: "Your Patreon is connected. Once you join there, Pro switches on here by itself.",
  no: "Nothing was connected. You can try again whenever you like.",
  again: "That took a little too long. Tap Connect Patreon once more.",
  error: "Patreon didn’t answer just now. Please try again in a few minutes.",
};

const day = (time: number, options: Intl.DateTimeFormatOptions = { month: "long", day: "numeric" }) =>
  new Date(time).toLocaleDateString("en-US", options);

function ProPage() {
  const page = Route.useLoaderData();
  const { design, patreon } = Route.useSearch();
  const navigate = useNavigate();
  useCurrentUserState();
  const isPending = false;
  const [mode, setMode] = useState<DemoMode>("visitor");
  useEffect(() => setMode((sessionStorage.getItem("prodemo") as DemoMode | null) ?? "visitor"), []);
  const user = { id: mode };
  const [me, setMe] = useState<MyPro | null>(null);
  const [wentToJoin, setWentToJoin] = useState(false);
  const userId = user?.id ?? null;

  const refresh = useCallback(() => {
    void demoMyPro({ data: { mode } })
      .then((answer) => {
        setMe(answer);
        rememberPro(answer.pro);
      })
      .catch(() => undefined);
  }, [mode]);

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

  const pro = me?.pro ?? false;
  const all = page.packs.flatMap((pack) => pack.items.map((item) => ({ item, pack: pack.title })));
  const opened = design ? all.find((entry) => entry.item.id === design) : undefined;
  const open = (id: string | undefined) => void navigate({ to: "/pro", search: { design: id }, replace: true, resetScroll: false });
  const pictureOf = (item: ProPeek) => (item.id === page.free.id ? freePicture(item, "card") : me?.pictures[item.id]);
  const join = <JoinButtons page={page} me={me} waiting={wentToJoin} onJoin={() => setWentToJoin(true)} />;
  const message = patreon ? ANSWERS[patreon] : undefined;

  return (
    <>
      <DesktopNav />
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)] lg:px-6 lg:pb-20 lg:pt-8">
        <Breadcrumbs items={[{ name: "Home", href: HOME_PATH }, { name: "Pro" }]} />

        {message ? (
          <p role="status" className="mt-5 rounded-[16px] bg-brand/12 px-4 py-3 text-sm text-fg ring-1 ring-brand/35">
            {message}
          </p>
        ) : null}

        {pro ? <MemberCard me={me!} /> : <Hero page={page} join={join} me={me} />}

        <FreeDesign item={page.free} />

        {page.packs.map((pack) => (
          <section key={pack.id} className="mt-14" aria-labelledby={`pack-${pack.id}`}>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <h2 id={`pack-${pack.id}`} className="font-display text-3xl text-fg">{pack.title}</h2>
              <p className="text-sm text-muted">
                {pack.items.length} {pack.items.length === 1 ? "design" : "designs"}
              </p>
            </div>
            {pack.about ? <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">{pack.about}</p> : null}
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {pack.items.map((item) => {
                const picture = pictureOf(item);
                const free = item.id === page.free.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => open(item.id)}
                    aria-label={picture ? `Open ${item.title}` : `${item.title}, locked`}
                    className={cn(
                      "group relative block self-start overflow-hidden rounded-[16px] bg-elevated text-left ring-1 outline-none transition-transform duration-200 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] lg:hover:-translate-y-0.5",
                      free ? "ring-amber-400/60" : "ring-border",
                      item.width > item.height && "col-span-2",
                    )}
                  >
                    <ProPicture item={item} picture={picture} line={qualityLabel(item.width, item.height)} />
                    {free ? <ProTag className="bg-amber-400 text-black">Free this week</ProTag> : null}
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        {pro ? null : <HowItWorks price={page.price} join={join} />}
        <Questions />
        {me?.connected ? <Disconnect onDone={refresh} /> : null}
        <SiteFooter />
      </main>
      <BottomNav />
      <div role="group" aria-label="Test copy: see the page as" className="fixed right-3 top-[calc(env(safe-area-inset-top)+4.5rem)] z-40">
        <select
          aria-label="See the page as"
          value={mode}
          onChange={(event) => {
            sessionStorage.setItem("prodemo", event.target.value);
            setMode(event.target.value as DemoMode);
          }}
          className="h-10 rounded-full bg-black px-3 text-xs text-white ring-1 ring-white/40"
        >
          <option value="visitor">Test: a visitor</option>
          <option value="signedin">Test: signed in</option>
          <option value="member">Test: has Pro</option>
          <option value="cancelled">Test: cancelled</option>
          <option value="declined">Test: card declined</option>
        </select>
      </div>
      {opened ? (
        <Viewer
          key={opened.item.id}
          item={opened.item}
          pack={opened.pack}
          mode={opened.item.id === page.free.id ? "free" : pro ? "member" : "locked"}
          freeName={page.free.filename}
          price={page.price}
          join={join}
          onClose={() => open(undefined)}
        />
      ) : null}
    </>
  );
}

/** What someone without Pro can do next. Which button leads depends on how far they are. */
function JoinButtons({ page, me, waiting, onJoin }: { page: ProPageData; me: MyPro | null; waiting: boolean; onJoin: () => void }) {
  const joined = waiting && !me?.connected;
  const joinLink = page.joinUrl ? (
    <a href={page.joinUrl} target="_blank" rel="noopener" onClick={onJoin} className={joined ? SECONDARY : PRIMARY}>
      Join for {page.price}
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

function Hero({ page, join, me }: { page: ProPageData; join: ReactNode; me: MyPro | null }) {
  const locked = page.packs.flatMap((pack) => pack.items).filter((item) => item.id !== page.free.id && item.height > item.width);
  const [left, right] = [locked[0], locked[1] ?? locked[0]];
  return (
    <section className="mt-6 grid items-center gap-8 lg:mt-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12" aria-busy={me === null}>
      <div>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand/12 px-3 py-1.5 text-xs font-semibold text-accent ring-1 ring-brand/30">
          <Sparkles className="size-3.5" aria-hidden="true" />
          MrWallpaper Pro
        </p>
        <h1 className="mt-4 font-display text-[2.7rem] leading-[1.02] text-fg text-balance sm:text-6xl">New packs, made only for members</h1>
        <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted sm:text-base">
          Our own original designs, clean and full size. The free gallery stays, with new free wallpapers coming in all the time.
        </p>
        <ul className="mt-5 grid gap-2 text-[15px] text-fg">
          <Point>Every pack, old and new, while you’re a member</Point>
          <Point>The clean, full-size file of each design, up to 4K</Point>
          <Point>No daily limit on free wallpapers. A free account gets {FREE_A_DAY} a day</Point>
          <Point>Opens on any phone or computer you sign in to</Point>
        </ul>
        <div className="mt-7">{join}</div>
      </div>
      <div className="relative mx-auto h-[330px] w-full max-w-[400px] sm:h-[430px] sm:max-w-[480px]" aria-hidden="true">
        {left ? <FanCard className="left-[2%] top-[9%] -rotate-[8deg]" item={left} /> : null}
        {right ? <FanCard className="right-[2%] top-[9%] rotate-[8deg]" item={right} /> : null}
        <span className="absolute inset-y-0 left-1/2 block aspect-[9/17.5] -translate-x-1/2 overflow-hidden rounded-[30px] bg-elevated shadow-[0_30px_70px_-20px_rgb(0_0_0_/_0.75)] ring-[5px] ring-[#1a1a1d] outline outline-1 outline-white/25">
          <BlurredPicture blur={page.free.blur} />
          <img src={freePicture(page.free, "card")} alt="" fetchPriority="high" className="absolute inset-0 size-full object-cover" />
        </span>
      </div>
    </section>
  );
}

function FanCard({ item, className }: { item: ProPeek; className: string }) {
  return (
    <span className={cn("absolute block h-[82%] aspect-[9/17.5] overflow-hidden rounded-[24px] ring-1 ring-white/20 shadow-[0_20px_50px_-20px_rgb(0_0_0_/_0.7)]", className)}>
      <MarkedPicture item={item} eager />
      <LockBadge className={cn("absolute top-3 size-9", className.startsWith("left") ? "left-3" : "right-3")} />
    </span>
  );
}

function Point({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand/20 text-accent" aria-hidden="true">
        <Check className="size-3" strokeWidth={3} />
      </span>
      {children}
    </li>
  );
}

function MemberCard({ me }: { me: MyPro }) {
  return (
    <section className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[22px] bg-elevated p-5 ring-1 ring-brand/40 sm:p-6">
      <span className="mw-chrome-btn grid size-13 shrink-0 place-items-center rounded-full" aria-hidden="true">
        <BadgeCheck className="size-7" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <h1 className="font-display text-3xl leading-tight text-fg">You have Pro</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          {me.until
            ? `You cancelled, and everything stays open until ${day(me.until, { month: "long", day: "numeric", year: "numeric" })}.`
            : "Tap any design to see it clearly and save the full-size file."}
        </p>
      </div>
    </section>
  );
}

function useSave() {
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

function FreeDesign({ item }: { item: ProFree }) {
  const { save, busy, label } = useSave();
  // The last whole day it is free, in Nepal's week.
  const last = item.endsAt - 60_000;
  return (
    <section id="free" className="mt-12 scroll-mt-24 overflow-hidden rounded-[24px] bg-surface ring-1 ring-border" aria-labelledby="free-title">
      <div className="flex items-stretch">
        <div className="relative w-[38%] max-w-[230px] shrink-0 self-stretch overflow-hidden">
          <BlurredPicture blur={item.blur} className="absolute inset-0" />
          <img
            src={freePicture(item, "preview")}
            alt={item.title}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
          <span className="block pt-[150%]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-4 sm:p-8">
          <p className="w-fit rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-black">Free this week</p>
          <h2 id="free-title" className="mt-2 font-display text-[1.7rem] leading-tight text-fg sm:text-4xl">{item.title}</h2>
          <p className="text-sm leading-relaxed text-muted">
            <span className="max-sm:hidden">One Pro design is open to everyone each week, no account needed. </span>
            Yours to keep if you save it by {day(last, { weekday: "long", month: "short", day: "numeric" })}.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(async () => ({ url: freePicture(item, "full"), filename: item.filename }))}
            className={cn(PRIMARY, "mt-3 w-full sm:w-fit")}
          >
            <ArrowDownToLine className="size-4" aria-hidden="true" />
            {label ?? "Download free"}
          </button>
          <p className="mt-1.5 text-xs text-subtle">
            {qualityLabel(item.width, item.height)} · {item.width} × {item.height} · {formatBytes(item.bytes)}
          </p>
        </div>
      </div>
    </section>
  );
}

function HowItWorks({ price, join }: { price: string; join: ReactNode }) {
  const steps = [
    ["Sign in here", "A free MrWallpaper account, so your packs follow you to any device."],
    ["Join on Patreon", `${price}. Patreon takes the payment, and you can cancel there any time.`],
    ["Connect once", "Tap Connect Patreon and your packs open right away."],
  ];
  return (
    <section className="mt-16 rounded-[24px] bg-surface p-5 ring-1 ring-border sm:p-8" aria-labelledby="how-title">
      <h2 id="how-title" className="font-display text-3xl text-fg">How to join</h2>
      <ol className="mt-5 grid gap-5 sm:grid-cols-3 sm:gap-8">
        {steps.map(([title, text], index) => (
          <li key={title} className="flex gap-3.5 sm:block">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/18 text-sm font-semibold text-accent" aria-hidden="true">
              {index + 1}
            </span>
            <span className="sm:mt-3 sm:block">
              <span className="block font-medium text-fg">{title}</span>
              <span className="mt-0.5 block text-sm leading-relaxed text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-7">{join}</div>
    </section>
  );
}

const QUESTIONS = [
  ["What happens if I cancel?", "Your packs stay open until the end of the time you paid for, then they lock again. Anything you saved is still on your device."],
  ["Is the free gallery staying?", `Yes, and new free wallpapers keep coming. A free account can download ${FREE_A_DAY} a day. Now and then one of our own designs may move to Pro, and anything you’ve saved stays yours.`],
  ["What do you see from my Patreon?", "Only who you are on Patreon and whether you’re a member of our page. We don’t ask for your email or your other memberships."],
  ["What may I do with the designs?", "They’re for your own devices and profiles. Please don’t resell them or post the packs anywhere else."],
] as const;

function Questions() {
  return (
    <section className="mt-14" aria-labelledby="questions-title">
      <h2 id="questions-title" className="font-display text-3xl text-fg">Good to know</h2>
      <dl className="mt-5 grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {QUESTIONS.map(([question, answer]) => (
          <div key={question}>
            <dt className="font-medium text-fg">{question}</dt>
            <dd className="mt-1 text-sm leading-relaxed text-muted">{answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Disconnect({ onDone }: { onDone: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <p className="mt-10 text-sm text-muted">
      {sure ? "This locks your packs here. It doesn’t cancel your Patreon membership. " : "Your Patreon account is connected. "}
      <button
        type="button"
        className="font-medium text-fg underline underline-offset-4"
        onClick={() => {
          if (!sure) return setSure(true);
          void disconnectPatreon()
            .then(() => {
              setSure(false);
              showActionToast("Patreon disconnected");
              onDone();
            })
            .catch(() => showActionToast("That didn’t work. Please try again."));
        }}
      >
        {sure ? "Yes, disconnect" : "Disconnect"}
      </button>
    </p>
  );
}

function Viewer({
  item,
  pack,
  mode,
  freeName,
  price,
  join,
  onClose,
}: {
  item: ProPeek;
  pack: string;
  mode: "locked" | "member" | "free";
  /** File name of the week's free design. */
  freeName: string;
  price: string;
  join: ReactNode;
  onClose: () => void;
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
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode === "locked") return;
    if (mode === "free") {
      setFile({ url: freePicture(item, "full"), preview: freePicture(item, "preview"), filename: freeName });
      return;
    }
    void demoOpen({ data: { id: item.id } })
      .then((answer) => (answer.ok ? setFile(answer) : setFailed(true)))
      .catch(() => setFailed(true));
  }, [item, mode, freeName]);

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
                This is a small preview with our mark. Join Pro for the clean, full-size file, together with every other pack. It’s {price}.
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
