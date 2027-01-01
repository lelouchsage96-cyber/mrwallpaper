import { ArrowDownToLine, BadgeCheck, Check, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { showActionToast } from "@/components/action-toast";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { JoinButtons, modeOf, PRIMARY, SECONDARY, useSave, Viewer, type OpenFile } from "@/components/pro-sheet";
import { BlurredPicture, freePicture, LocalDay, LockBadge, MarkedPicture, OpensLine, ProPicture, ProTag } from "@/components/pro-tile";
import { SiteFooter } from "@/components/site-footer";
import { SoftLink } from "@/components/soft-link";
import { HOME_PATH } from "@/lib/brand";
import { qualityLabel } from "@/lib/download-sizes";
import { EARLY_PACK, FREE_A_DAY, type OneDesign, type ProFree, type ProPageData, type ProPeek } from "@/lib/pro/catalog";
import { memberLine } from "@/lib/pro/join";
import type { Standing } from "@/lib/pro/standing";
import { disconnectPatreon, getMoreEarly, getProDesign, type MyPro } from "@/lib/server/pro";
import { cn, formatBytes } from "@/lib/utils";

const day = (time: number, options: Intl.DateTimeFormatOptions = { month: "long", day: "numeric" }) =>
  new Date(time).toLocaleDateString("en-US", options);

/** The Pro page as one person sees it. The admin's preview shows the same one. */
export function ProView({
  page,
  me,
  standing,
  design,
  onDesign,
  message,
  waiting = false,
  onJoin,
  onRefresh,
  openFile,
}: {
  page: ProPageData;
  me: MyPro | null;
  standing: Standing;
  /** The design that is open. */
  design?: string;
  onDesign: (id: string | undefined) => void;
  message?: string;
  /** They went to Patreon's page to join. */
  waiting?: boolean;
  onJoin: () => void;
  onRefresh: () => void;
  openFile: OpenFile;
}) {
  const pro = standing === "member";
  const [more, setMore] = useState<ProPeek[]>([]);
  const [loading, setLoading] = useState(false);
  const packs = page.packs.map((pack) => {
    if (pack.id !== EARLY_PACK) return pack;
    const here = new Set(pack.items.map((item) => item.id));
    return { ...pack, items: [...pack.items, ...more.filter((item) => !here.has(item.id))] };
  });
  async function showMore(from: number) {
    setLoading(true);
    const next = await getMoreEarly({ data: { from } }).catch(() => null);
    if (next) setMore((now) => [...now, ...next]);
    else showActionToast("That didn’t load. Please try again.");
    setLoading(false);
  }
  // A link can lead to a design that isn't among the ones sent along.
  const [linked, setLinked] = useState<{ id: string; found: OneDesign } | null>(null);
  const all = packs.flatMap((pack) => pack.items.map((item) => ({ item, pack: pack.title })));
  const shown = design ? all.find((entry) => entry.item.id === design) : undefined;
  const missing = design && !shown ? design : null;
  useEffect(() => {
    if (!missing) return;
    let gone = false;
    void getProDesign({ data: { id: missing } })
      .then((found) => !gone && setLinked({ id: missing, found }))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [missing]);
  const answer = linked && linked.id === design ? linked.found : undefined;
  const opened = shown ?? (answer && "item" in answer ? answer : undefined);
  /** An old link to a design that has left Pro. */
  const left = answer === null || (answer && "free" in answer) ? { free: answer?.free ?? null } : null;
  const open = onDesign;
  const pictureOf = (item: ProPeek) => (item.id === page.free.id ? freePicture(page.free, "card") : me?.pictures[item.id]);
  const join = <JoinButtons offer={page} me={me} waiting={waiting} onJoin={onJoin} />;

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

        {left ? (
          <p role="status" className="mt-5 rounded-[16px] bg-elevated px-4 py-3 text-sm text-fg ring-1 ring-border">
            {left.free ? `${left.free.title} is free for everyone now. ` : "The design this link leads to isn’t in Pro any more. "}
            <SoftLink href={left.free?.path ?? "/wallpapers"} className="font-medium underline underline-offset-4">
              {left.free ? "Open its page" : "See the free gallery"}
            </SoftLink>
          </p>
        ) : null}

        {pro ? <MemberCard me={me} /> : <Hero page={page} join={join} me={me} />}

        <FreeDesign item={page.free} />

        {packs.map((pack) => (
          <section key={pack.id} className="mt-14" aria-labelledby={`pack-${pack.id}`}>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <h2 id={`pack-${pack.id}`} className="font-display text-3xl text-fg">{pack.title}</h2>
              <p className="text-sm text-muted">
                {pack.total} {pack.total === 1 ? "design" : "designs"}
                {pack.id === EARLY_PACK ? "" : " · Members only"}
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
                    <ProPicture item={item} picture={picture} line={item.opensAt ? <OpensLine at={item.opensAt} /> : qualityLabel(item.width, item.height)} />
                    {free ? <ProTag className="bg-amber-400 text-black">Free this week</ProTag> : null}
                  </button>
                );
              })}
            </div>
            {pack.items.length < pack.total ? (
              <button type="button" disabled={loading} onClick={() => void showMore(pack.items.length)} className={cn(SECONDARY, "mt-5 w-full sm:w-fit")}>
                {loading ? "Loading…" : `Show more (${pack.total - pack.items.length})`}
              </button>
            ) : null}
          </section>
        ))}

        {pro ? null : <HowItWorks price={page.price} join={join} />}
        <Questions />
        {me?.connected ? <Disconnect onDone={onRefresh} /> : null}
        <SiteFooter />
      </main>
      <BottomNav />
      {opened ? (
        <Viewer
          key={opened.item.id}
          item={opened.item}
          pack={opened.pack}
          mode={opened.item.id === page.free.id ? "free" : modeOf(standing)}
          free={opened.item.id === page.free.id ? page.free : null}
          picture={pictureOf(opened.item)}
          onCheck={onRefresh}
          price={page.price}
          join={join}
          openFile={openFile}
          onClose={() => open(undefined)}
        />
      ) : null}
    </>
  );
}

function Hero({ page, join, me }: { page: ProPageData; join: ReactNode; me: MyPro | null }) {
  const locked = page.packs.flatMap((pack) => pack.items).filter((item) => item.id !== page.free.id && item.height > item.width);
  const [left, right] = [locked[0], locked[1] ?? locked[0]];
  return (
    <section className="mw-for-visitors mt-6 grid items-center gap-8 lg:mt-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12" aria-busy={me === null}>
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
          <Point>Every pack, old and new, while you’re a member. Packs are only for members</Point>
          <Point>
            Early access to new free wallpapers, {page.earlyDays} {page.earlyDays === 1 ? "day" : "days"} before they open to everyone
          </Point>
          <Point>Unlimited full-quality downloads, up to 4K. A free account gets {FREE_A_DAY} a day</Point>
          <Point>Opens on any phone or computer you sign in to</Point>
        </ul>
        <div className="mt-7">{join}</div>
      </div>
      <div className="relative mx-auto h-[330px] w-full max-w-[400px] sm:h-[430px] sm:max-w-[480px]" aria-hidden="true">
        {left ? <FanCard className="left-[2%] top-[9%] -rotate-[8deg]" item={left} /> : null}
        {right ? <FanCard className="right-[2%] top-[9%] rotate-[8deg]" item={right} /> : null}
        <span className="absolute inset-y-0 left-1/2 block aspect-[9/17.5] -translate-x-1/2 overflow-hidden rounded-[30px] bg-elevated shadow-[0_30px_70px_-20px_rgb(0_0_0_/_0.75)] ring-[5px] ring-[#1a1a1d] outline outline-1 outline-white/25">
          <BlurredPicture blur={page.free.blur} />
          <img src={freePicture(page.free, "card")} alt="" fetchPriority="high" onError={(event) => (event.currentTarget.hidden = true)} className="absolute inset-0 size-full object-cover" />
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

function MemberCard({ me }: { me: MyPro | null }) {
  return (
    <section className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[22px] bg-elevated p-5 ring-1 ring-brand/40 sm:p-6">
      <span className="mw-chrome-btn grid size-13 shrink-0 place-items-center rounded-full" aria-hidden="true">
        <BadgeCheck className="size-7" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <h1 className="font-display text-3xl leading-tight text-fg">You have Pro</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Tap any design to see it clearly and save the full-size file.
          {me ? <span className="mt-1 block">{memberLine(me, (at) => day(at, { month: "long", day: "numeric", year: "numeric" }))}</span> : null}
        </p>
      </div>
    </section>
  );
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
            Yours to keep if you save it by <LocalDay at={last} weekday="long" month="short" day="numeric" />.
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
    <section className="mw-for-visitors mt-16 rounded-[24px] bg-surface p-5 ring-1 ring-border sm:p-8" aria-labelledby="how-title">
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
