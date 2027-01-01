import { Clock3, Gift, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DesignLink, freePicture, LocalDay, lockedInsert, type GridInsert } from "@/components/pro-tile";
import type { DeviceType } from "@/lib/device";
import { fileExtension, type EarlyPage } from "@/lib/pro/catalog";
import { PRO_ID } from "@/lib/pro/shelf";
import type { Standing } from "@/lib/pro/standing";
import { mixCards, useMyPro, useShelf } from "@/lib/pro/use-my-pro";
import { breadcrumbJsonLd, categoryPath, pageHead, wallpaperMeta } from "@/lib/seo";
import { openProDesign } from "@/lib/pro-pretend"; // TEST COPY ONLY, never ship
import { openSheet } from "@/lib/sheet-history";
import type { WallpaperCard, WallpaperDetail } from "@/lib/types";
import { useNowAt } from "@/lib/use-now-at";

/**
 * What a wallpaper's page needs to show early access and Pro designs. The page
 * is the same for everyone and may be kept in shared copies: it comes with the
 * locked picture, and a member's own browser puts the clear one in its place.
 */

/**
 * For an early one it is the title and description the page keeps once the
 * wallpaper opens, so Google only has to learn it once. A pack's design never
 * opens, so search engines are kept out of it.
 */
export function designHead(page: EarlyPage) {
  if (!page.category) {
    return pageHead({
      title: `${page.title}, a Pro wallpaper | MrWallpaper`,
      description: `${page.title} is part of ${page.pack}, a pack in MrWallpaper Pro.`,
      path: page.path,
      image: page.marked ?? undefined,
      imageAlt: page.alt,
      noindex: true,
    });
  }
  const meta = wallpaperMeta({
    title: page.title,
    categoryName: page.category.name,
    deviceType: page.device as DeviceType,
    description: page.about,
    seoTitle: page.seoTitle,
    primaryKeyword: page.keyword,
  });
  return pageHead({
    ...meta,
    path: page.path,
    image: page.marked ?? undefined,
    imageAlt: page.alt,
    jsonLd: [
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: page.category.name, path: categoryPath(page.category.slug) },
        { name: page.title, path: page.path },
      ]),
    ],
  });
}

export type DesignView = {
  page: EarlyPage;
  /** They may have the clear picture and the file. */
  yours: boolean;
  /** With Pro, and not only for its free week. */
  member: boolean;
  /** Free for everyone this week. */
  free: boolean;
  standing: Standing;
  refresh: () => void;
  payload: { wallpaper: WallpaperDetail; related: WallpaperCard[]; neighbors: { previous: WallpaperCard | null; next: WallpaperCard | null } };
  label: ReactNode;
  /** Takes the place of the phone's download bar. */
  bar: ReactNode;
  more: { title: string; subtitle: string; items: WallpaperCard[]; inserts?: GridInsert[]; link?: { href: string; label: string } };
};

/** The larger picture, once it is here and can take the small one's place without a blink. */
function useSharp(address: () => Promise<string | null>, yours: boolean): string | null {
  const [sharp, setSharp] = useState<string | null>(null);
  useEffect(() => {
    if (!yours) return;
    let gone = false;
    void address()
      .then(async (src) => {
        if (!src || gone) return;
        const picture = new Image();
        picture.src = src;
        await picture.decode();
        if (!gone) setSharp(src);
      })
      // The small clear one stays.
      .catch(() => undefined);
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yours]);
  return yours ? sharp : null;
}

export function useDesign(page: EarlyPage, related: WallpaperCard[]): DesignView {
  const { standing, failed, refresh } = useMyPro();
  const shelf = useShelf();
  const now = useNowAt(page.free?.endsAt ?? page.opensAt);
  const free = page.free && page.free.endsAt > now ? page.free : null;
  const mine = standing === "member" && !page.opening ? shelf.card(page.id) : null;
  const yours = free !== null || mine !== null;
  const card = mine?.thumbnailUrl || (free ? freePicture(free, "card") : null);
  const sharp = useSharp(async () => {
    if (free) return freePicture(free, "preview");
    const file = await openProDesign({ data: { id: page.id } });
    return file.ok ? file.preview : null;
  }, yours);

  const payload = useMemo((): DesignView["payload"] => {
    const all = mine ? shelf.find({}) : [];
    const at = all.findIndex(({ id }) => id === mine?.id);
    return {
      wallpaper: {
        id: mine?.id ?? PRO_ID + page.id,
        slug: page.path.replace(/^\/wallpaper\//, ""),
        title: page.title,
        description: page.about,
        categoryId: page.category?.id ?? "",
        categoryName: page.category?.name ?? page.pack,
        categorySlug: page.category?.slug ?? "",
        accessType: "premium",
        // Nothing but the marked picture is in the page that everyone gets.
        thumbnailUrl: card ?? page.marked ?? "",
        previewUrl: sharp ?? card ?? page.marked ?? page.blur,
        previewWidth: page.width,
        previewHeight: page.height,
        downloadCount: 0,
        favoriteCount: 0,
        isFavorite: false,
        isLive: false,
        deviceType: page.device as DeviceType,
        width: page.width,
        height: page.height,
        altText: page.alt,
        fileSizeBytes: page.bytes,
        format: fileExtension(page.mime),
        tags: [],
        videoUrl: null,
        seoTitle: null,
        seoDescription: null,
        primaryKeyword: null,
        canonicalPath: null,
        robots: "",
        publishedAt: new Date(page.addedAt).toISOString(),
      },
      related: [],
      neighbors: { previous: all[at - 1] ?? null, next: at < 0 ? null : (all[at + 1] ?? null) },
    };
  }, [page, mine, shelf, card, sharp]);

  const more = useMemo((): DesignView["more"] => {
    if (!page.category) {
      const pack = { title: `More from ${page.pack}`, subtitle: page.about || "In the same pack", link: { href: "/pro", label: "See all of Pro" } };
      const cards = page.others.flatMap(({ id }) => shelf.card(id) ?? []);
      return cards.length > 0 ? { ...pack, items: cards } : { ...pack, items: [], inserts: page.others.map((item) => lockedInsert(item, page, 0, page.freeOther)) };
    }
    const name = page.category.name.toLowerCase();
    if (!mine) return { title: "Free to download now", subtitle: `More ${name} wallpapers`, items: related };
    const others = shelf.find({ category: page.category.slug }).filter(({ id }) => id !== mine.id);
    return {
      title: "Similar wallpapers",
      subtitle: `More ${name} wallpapers`,
      items: mixCards(related, others, { places: [1, 4, 7, 10], rest: true }).slice(0, 12),
    };
  }, [page, mine, shelf, related]);

  const early = page.kind === "early";
  return {
    page,
    yours,
    member: mine !== null,
    free: free !== null,
    // Pro was seen here before, but nothing shows it now.
    standing: failed && !yours && standing === "member" ? "unsure" : standing,
    refresh,
    payload,
    label: (
      <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#cdb9ff] px-3 py-1 text-xs font-semibold text-[#2e1065]">
        {early ? <Clock3 className="size-3.5" aria-hidden="true" /> : free ? <Gift className="size-3.5" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
        {early ? "Early access" : free ? "Free this week" : "Pro"}
      </p>
    ),
    bar: page.opening ? null : (
      <div className="mw-for-visitors mw-glass mw-glass-nav fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 lg:hidden">
        <button type="button" onClick={() => openSheet(page.id)} className={`${JOIN} mx-auto flex w-full max-w-md`}>
          <Sparkles className="size-4" aria-hidden="true" />
          {early ? "Get it today with Pro" : "Get it with Pro"}
        </button>
      </div>
    ),
    more,
  };
}

const JOIN =
  "mw-chrome-btn min-h-12 items-center justify-center gap-2 rounded-[14px] px-6 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]";
const BOX = "mt-6 rounded-[20px] bg-elevated p-5 ring-1 ring-brand/40";
const NOTE = "mt-4 text-sm leading-relaxed text-muted";

/** Under the title, with the phone's own button in the bar below: when it opens to everyone, and for someone without Pro the way to have it now. */
export function DesignNote({ design: { page, yours, free, standing, refresh } }: { design: DesignView }) {
  if (page.opening) {
    return (
      <div className={BOX}>
        <p className="text-[15px] leading-relaxed text-fg">It’s opening to everyone right now. Refresh this page in a minute to download it.</p>
      </div>
    );
  }
  if (yours) {
    if (free && page.free) {
      return (
        <p className={NOTE}>
          A Pro design, free for everyone until <LocalDay at={page.free.endsAt - 60_000} weekday="long" month="long" day="numeric" />.
        </p>
      );
    }
    return page.opensAt ? (
      <p className={NOTE}>
        Yours now. It opens to everyone on <LocalDay at={page.opensAt} weekday="long" month="long" day="numeric" />.
      </p>
    ) : null;
  }
  if (standing === "unsure") {
    return (
      <div className={BOX}>
        <p className="text-[15px] leading-relaxed text-fg">We couldn’t check whether you have Pro just now.</p>
        <button type="button" onClick={refresh} className="mw-glass-button mt-4 inline-flex min-h-12 items-center rounded-[14px] px-5 text-[15px] font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className={`mw-for-visitors ${BOX}`}>
      <p className="text-lg font-medium text-fg">
        {page.opensAt ? (
          <>
            Free for everyone on <LocalDay at={page.opensAt} weekday="long" month="long" day="numeric" />
          </>
        ) : (
          "Only in MrWallpaper Pro"
        )}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {page.opensAt
          ? `Pro members have it now, with every pack and unlimited downloads. It’s ${page.price}.`
          : `Members get the clean, full-size file, with every other pack, new wallpapers early and unlimited downloads. It’s ${page.price}.`}
      </p>
      <DesignLink item={page} offer={page} className={`${JOIN} mt-4 hidden w-fit lg:inline-flex`}>
        <Sparkles className="size-4" aria-hidden="true" />
        {page.opensAt ? "Get it today with Pro" : "Get it with Pro"}
      </DesignLink>
    </div>
  );
}
