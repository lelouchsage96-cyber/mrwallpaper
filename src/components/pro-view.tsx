import { ArrowDownToLine, BadgeCheck, Check, ChevronDown, Clock3, ImageDown, Infinity as NoLimit, Layers, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { showActionToast } from "@/components/action-toast";
import { BottomNav, DesktopNav } from "@/components/bottom-nav";
import { JoinButtons, modeOf, PRIMARY, SECONDARY, useSave, Viewer, type OpenFile } from "@/components/pro-sheet";
import { BlurredPicture, freePicture, LocalDay, lockedSpot, LockBadge, MarkedPicture, OpensLine, ProPicture, ProTag } from "@/components/pro-tile";
import { SiteFooter } from "@/components/site-footer";
import { SoftLink } from "@/components/soft-link";
import { WallpaperCard } from "@/components/wallpaper-card";
import { qualityLabel } from "@/lib/download-sizes";
import { EARLY_PACK, FREE_A_DAY, type OneDesign, type ProFree, type ProPageData, type ProPeek } from "@/lib/pro/catalog";
import { memberLine } from "@/lib/pro/join";
import { galleryCard } from "@/lib/pro/shelf";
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

  const notices = (
    <>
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
    </>
  );

  const early = packs.find((pack) => pack.id === EARLY_PACK);
  const own = packs.filter((pack) => pack !== early);
  const tile = (item: ProPeek) => {
    const picture = pictureOf(item);
    const free = item.id === page.free.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => open(item.id)}
        aria-label={picture ? `Open ${item.title}` : `${item.title}, locked`}
        className={cn(
          "group relative block w-full self-start overflow-hidden rounded-[18px] bg-elevated text-left ring-1 outline-none transition-transform duration-200 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] lg:hover:-translate-y-0.5",
          free ? "ring-amber-400/60" : "ring-border",
          item.width > item.height && "col-span-2",
        )}
      >
        <ProPicture item={item} picture={picture} line={item.opensAt ? <OpensLine at={item.opensAt} /> : qualityLabel(item.width, item.height)} />
        {free ? <ProTag className="bg-amber-400 text-black">Free this week</ProTag> : null}
      </button>
    );
  };
  const moreEarly =
    early && early.items.length < early.total ? (
      <button type="button" disabled={loading} onClick={() => void showMore(early.items.length)} className={cn(SECONDARY, "mx-auto mt-6 flex w-full sm:w-fit")}>
        {loading ? "Loading…" : `Show more (${early.total - early.items.length})`}
      </button>
    ) : null;

  return (
    <>
      <DesktopNav />
      {pro ? (
        <main className="mx-auto max-w-7xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:px-6 lg:pb-20 lg:pt-10">
          <MemberHead me={me} />
          {notices}
          <MemberShelf own={own} early={early} me={me} tile={tile} more={moreEarly} />
          {me?.connected ? <Disconnect onDone={onRefresh} /> : null}
          <SiteFooter />
        </main>
      ) : (
        <main className="pb-28 lg:pb-20">
          <div className="mx-auto max-w-6xl px-4 lg:px-6">{notices}</div>
          <Hero page={page} join={join} me={me} packs={own} early={early?.items ?? []} />
          <div className="mx-auto max-w-6xl px-4 lg:px-6">
            <Perks days={page.earlyDays} />
            {own.map((pack) => (
              <section key={pack.id} className="mt-16 lg:mt-24" aria-labelledby={`pack-${pack.id}`}>
                <Heading id={`pack-${pack.id}`} over={`Pro pack · ${pack.total} ${pack.total === 1 ? "design" : "designs"}`} title={pack.title} text={pack.about} />
                <div className={cn("mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-5", pack.items.length > 3 && "lg:grid-cols-4")}>{pack.items.map(tile)}</div>
              </section>
            ))}
            <FreeDesign item={page.free} />
            {early ? (
              <section className="mt-16 lg:mt-24" aria-labelledby="early-title">
                <Heading
                  id="early-title"
                  over={`Early access · ${early.total} ${early.total === 1 ? "wallpaper" : "wallpapers"} now`}
                  title="New wallpapers, before everyone else"
                  text={`Members get new wallpapers ${page.earlyDays} ${page.earlyDays === 1 ? "day" : "days"} before they open in the free gallery.`}
                />
                <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">{early.items.map(tile)}</div>
                {moreEarly}
              </section>
            ) : null}
            <Compare price={page.price} days={page.earlyDays} />
            <HowItWorks price={page.price} join={join} />
            <Questions />
            <SiteFooter />
          </div>
        </main>
      )}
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

/** The pictures lead: a design of Pro's own in the middle, another beside it and the newest early ones around them. The week's free one has its own place below. */
function Hero({ page, join, me, packs, early }: { page: ProPageData; join: ReactNode; me: MyPro | null; packs: ProPageData["packs"]; early: ProPeek[] }) {
  const tall = (item: ProPeek) => item.id !== page.free.id && item.height > item.width;
  // The tiny blurred picture takes more bytes the more there is to see, so a nearly plain design doesn't end up in the middle.
  const own = packs.flatMap((pack) => pack.items).filter(tall).sort((a, b) => b.blur.length - a.blur.length);
  const fresh = early.filter(tall);
  // With no early access just now the packs fill the row, and with no other design the early ones do.
  const middle = own[0] ?? fresh[0];
  const rest = [...own.slice(1, 2), ...fresh, ...own.slice(2)].filter((item) => item !== middle).slice(0, 4);
  const beside = rest.length % 2 ? rest.slice(0, -1) : rest;
  // From the middle outwards, one on each side in turn.
  const left = beside.filter((_, at) => at % 2 === 0);
  const right = beside.filter((_, at) => at % 2 === 1);
  return (
    <section className="relative isolate overflow-hidden" aria-labelledby="pro-title" aria-busy={me === null}>
      <div className="mw-pro-glow absolute inset-0 -z-10" aria-hidden="true" />
      <div className="mw-for-visitors mx-auto max-w-3xl px-4 pt-[calc(env(safe-area-inset-top)+1.75rem)] text-center lg:pt-12">
        <p className="mw-sparkle text-xs font-semibold uppercase tracking-[0.2em] text-accent">MrWallpaper Pro</p>
        <h1 id="pro-title" className="mt-4 font-display text-[2.9rem] leading-[0.98] text-fg text-balance sm:text-7xl lg:text-[5.25rem]">
          Every Pro pack. <span className="mw-pro-text block text-balance">New wallpapers first.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-md text-[15px] sm:mt-5 leading-relaxed text-muted text-balance sm:max-w-lg sm:text-lg">
          Our own packs are made only for members. New free wallpapers open here {page.earlyDays} {page.earlyDays === 1 ? "day" : "days"} early.
        </p>
        <div className="mx-auto mt-6 max-w-md sm:mt-7">{join}</div>
      </div>
      <div className="relative mt-8 flex h-[330px] items-start justify-center gap-3 sm:h-[440px] sm:gap-5 lg:mt-11 lg:h-[500px] lg:gap-7" aria-hidden="true">
        {[...left].reverse().map((item, at) => (
          <Screen key={item.id} item={item} far={left.length - at} />
        ))}
        <span {...(middle ? lockedSpot : {})} className="relative z-10 block aspect-[9/19] h-[390px] shrink-0 overflow-hidden rounded-[38px] bg-elevated shadow-[0_40px_90px_-20px_rgb(0_0_0_/_0.8),0_0_80px_-10px_rgb(139_92_246_/_0.55)] ring-[6px] ring-[#1a1a1d] outline outline-1 outline-offset-[6px] outline-white/25 sm:h-[520px] sm:rounded-[48px] lg:h-[590px] lg:rounded-[54px]">
          {middle ? (
            <MarkedPicture item={middle} eager />
          ) : (
            <>
              <BlurredPicture blur={page.free.blur} />
              <img src={freePicture(page.free, "preview")} alt="" fetchPriority="high" onError={(event) => (event.currentTarget.hidden = true)} className="absolute inset-0 size-full object-cover" />
            </>
          )}
          <span className="absolute left-1/2 top-[2.6%] block h-[3.6%] w-[30%] -translate-x-1/2 rounded-full bg-black" />
        </span>
        {right.map((item, at) => (
          <Screen key={item.id} item={item} far={at + 1} />
        ))}
        <span className="absolute inset-x-0 -bottom-px z-20 h-40 bg-gradient-to-t from-bg from-5% via-bg/70 via-35% to-transparent" />
      </div>
    </section>
  );
}

const FAR = ["", "mt-8 sm:mt-10", "mt-16 opacity-80 sm:mt-20"];

function Screen({ item, far }: { item: ProPeek; far: number }) {
  return (
    <span
      {...lockedSpot}
      className={cn("relative block aspect-[9/19] h-[340px] shrink-0 overflow-hidden rounded-[32px] bg-elevated ring-1 ring-white/20 sm:h-[450px] sm:rounded-[40px] lg:h-[510px] lg:rounded-[46px]", FAR[far])}
    >
      <MarkedPicture item={item} eager={far === 1} />
      <LockBadge className="absolute left-1/2 top-4 size-9 -translate-x-1/2 sm:top-6 sm:size-10" />
    </span>
  );
}

function Heading({ id, over, title, text }: { id: string; over: string; title: string; text: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">{over}</p>
      <h2 id={id} className="mt-2 font-display text-4xl leading-[1.04] text-fg text-balance sm:text-5xl">{title}</h2>
      {text ? <p className="mt-3 text-[15px] leading-relaxed text-muted sm:text-base">{text}</p> : null}
    </div>
  );
}

function Perks({ days }: { days: number }) {
  const perks: Array<[LucideIcon, string, string]> = [
    [Layers, "Every pack", "Old and new, for as long as you’re a member"],
    [Clock3, `${days} ${days === 1 ? "day" : "days"} early`, "New wallpapers, before they open to everyone"],
    [NoLimit, "No daily limit", `A free account gets ${FREE_A_DAY} downloads a day`],
    [ImageDown, "Full-size files", "Clean, up to 4K, in every size for your screen"],
  ];
  return (
    <ul className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-[24px] bg-border ring-1 ring-border lg:mt-14 lg:grid-cols-4">
      {perks.map(([Icon, title, text]) => (
        <li key={title} className="bg-surface p-4 sm:p-6">
          <Icon className="size-5 text-accent" strokeWidth={1.8} aria-hidden="true" />
          <p className="mt-3 text-[15px] font-semibold text-fg sm:text-base">{title}</p>
          <p className="mt-1 text-[13px] leading-snug text-muted sm:text-sm">{text}</p>
        </li>
      ))}
    </ul>
  );
}

/* ---- For a member ---- */

function MemberHead({ me }: { me: MyPro | null }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div>
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-accent">
          <BadgeCheck className="size-4" aria-hidden="true" />
          Pro member
        </p>
        <h1 className="mt-2 font-display text-4xl leading-none text-fg sm:text-6xl">Your wallpapers</h1>
      </div>
      <p className="min-h-5 max-w-md text-sm leading-relaxed text-muted sm:text-right">
        {me ? memberLine(me, (at) => day(at, { month: "long", day: "numeric", year: "numeric" })) : ""}
      </p>
    </header>
  );
}

/** What they came for, without the selling: their packs and the new ones, each leading to a wallpaper's own page. */
function MemberShelf({ own, early, me, tile, more }: { own: ProPageData["packs"]; early?: ProPageData["packs"][number]; me: MyPro | null; tile: (item: ProPeek) => ReactNode; more: ReactNode }) {
  const [show, setShow] = useState("all");
  const cards = useMemo(() => new Map((me?.shelf ?? []).map((entry) => [entry.design, galleryCard(entry, me!.pictures[entry.design] ?? "")])), [me]);
  const groups = [...own, ...(early ? [early] : [])];
  const chips = [{ id: "all", label: "All" }, ...groups.map((pack) => ({ id: pack.id, label: pack.title, count: pack.total }))];
  return (
    <>
      <div role="group" aria-label="Show" className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] lg:mx-0 lg:mt-8 lg:px-0 [&::-webkit-scrollbar]:hidden">
        {chips.map(({ id, label, ...chip }) => (
          <button
            key={id}
            type="button"
            aria-pressed={show === id}
            onClick={() => setShow(id)}
            className={cn("h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors", show === id ? "bg-fg text-bg" : "mw-glass-button text-muted hover:text-fg")}
          >
            {label}
            {"count" in chip ? <span className="ml-1.5 opacity-60">{chip.count}</span> : null}
          </button>
        ))}
      </div>
      {groups
        .filter((pack) => show === "all" || show === pack.id)
        .map((pack) => (
          <section key={pack.id} className="mt-8 lg:mt-10" aria-labelledby={`pack-${pack.id}`}>
            <h2 id={`pack-${pack.id}`} className="font-display text-2xl text-fg sm:text-3xl">{pack.title}</h2>
            <p className="mt-1 text-sm text-muted">{pack === early ? "New wallpapers, yours before they open to everyone" : pack.about}</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
              {pack.items.map((item) => {
                const card = cards.get(item.id);
                return card ? <WallpaperCard key={item.id} wallpaper={card} /> : tile(item);
              })}
            </div>
            {pack === early ? more : null}
          </section>
        ))}
    </>
  );
}

function FreeDesign({ item }: { item: ProFree }) {
  const { save, busy, label } = useSave();
  // The last whole day it is free, in Nepal's week.
  const last = item.endsAt - 60_000;
  return (
    <section id="free" className="mt-16 scroll-mt-24 overflow-hidden rounded-[28px] bg-surface ring-1 ring-amber-400/40 lg:mt-24" aria-labelledby="free-title">
      <div className="flex items-stretch sm:items-center">
        <div className="relative w-[36%] shrink-0 self-stretch overflow-hidden sm:w-[200px] lg:w-[230px]">
          <BlurredPicture blur={item.blur} className="absolute inset-0" />
          <img src={freePicture(item, "card")} alt={item.title} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
          <span className="block pt-[140%]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-x-8 gap-y-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-400 [html.light_&]:text-amber-700">Free this week</p>
            <h2 id="free-title" className="mt-2 font-display text-[1.7rem] leading-[1.05] text-fg sm:text-4xl">Try one: {item.title}</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
              <span className="max-sm:hidden">One Pro design opens to everyone each week, no account needed. </span>
              Save it by <LocalDay at={last} weekday="long" month="short" day="numeric" /> and it’s yours to keep.
            </p>
            <p className="mt-1.5 text-xs text-subtle">
              {qualityLabel(item.width, item.height)} · {formatBytes(item.bytes)}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(async () => ({ url: freePicture(item, "full"), filename: item.filename }))}
            className={cn(SECONDARY, "w-full shrink-0 sm:w-fit")}
          >
            <ArrowDownToLine className="size-4" aria-hidden="true" />
            {label ?? "Download free"}
          </button>
        </div>
      </div>
    </section>
  );
}

function Compare({ price, days }: { price: string; days: number }) {
  const rows: Array<[string, string, string]> = [
    ["Free gallery", "Yes", "Yes"],
    ["New wallpapers", "When they open", `${days} ${days === 1 ? "day" : "days"} earlier`],
    ["Pro packs", "One design a week", "All of them"],
    ["Downloads", `${FREE_A_DAY} a day`, "No limit"],
  ];
  return (
    <section className="mw-for-visitors mt-16 lg:mt-24" aria-labelledby="compare-title">
      <h2 id="compare-title" className="font-display text-4xl text-fg sm:text-5xl">Free or Pro</h2>
      <table className="mt-6 w-full table-fixed border-separate border-spacing-0 text-left text-sm sm:text-base">
        <thead>
          <tr>
            <td className="w-[34%]" />
            <th scope="col" className="px-3 pb-3 font-medium text-muted sm:px-5">Free account</th>
            <th scope="col" className="rounded-t-[18px] bg-brand/14 px-3 pb-3 pt-4 font-semibold text-fg sm:px-5">
              Pro <span className="block text-xs font-normal text-muted sm:inline sm:text-sm">{price}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([what, free, pro], index) => (
            <tr key={what}>
              <th scope="row" className="border-t border-border py-3.5 pr-2 font-medium text-fg">{what}</th>
              <td className="border-t border-border px-3 py-3.5 text-muted sm:px-5">{free}</td>
              <td className={cn("border-t border-brand/25 bg-brand/14 px-3 py-3.5 text-fg sm:px-5", index === rows.length - 1 && "rounded-b-[18px]")}>
                <span className="flex items-start gap-2">
                  <Check className="mt-0.5 hidden size-4 shrink-0 text-accent sm:block" strokeWidth={2.6} aria-hidden="true" />
                  {pro}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
    <section className="mw-for-visitors relative isolate mt-16 overflow-hidden rounded-[28px] bg-surface p-5 ring-1 ring-brand/35 sm:p-10 lg:mt-24" aria-labelledby="how-title">
      <div className="mw-pro-glow absolute inset-0 -z-10" aria-hidden="true" />
      <h2 id="how-title" className="font-display text-4xl text-fg sm:text-5xl">Three steps to join</h2>
      <ol className="mt-7 grid gap-5 sm:grid-cols-3 sm:gap-8">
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
      <div className="mx-auto mt-8 max-w-md text-center">{join}</div>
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
    <section className="mx-auto mt-16 max-w-3xl lg:mt-24" aria-labelledby="questions-title">
      <h2 id="questions-title" className="font-display text-4xl text-fg sm:text-5xl">Good to know</h2>
      <div className="mt-4 divide-y divide-border border-y border-border">
        {QUESTIONS.map(([question, answer]) => (
          <details key={question} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              {question}
              <ChevronDown className="size-4 shrink-0 text-subtle transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="pb-5 text-[15px] leading-relaxed text-muted">{answer}</p>
          </details>
        ))}
      </div>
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
