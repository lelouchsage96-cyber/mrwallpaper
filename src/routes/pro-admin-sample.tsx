// TEST COPY ONLY. Never ship: the two admin pages with made-up people, no sign-in and no real data.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { DailyLimit } from "@/components/daily-limit";
import { drawMarked } from "@/lib/pro/mark";
import { CatalogRow } from "@/routes/ops/wallpapers";
import { ProAdminView } from "@/components/ops/pro-admin";
import { UserRow } from "@/components/ops/user-row";
import packs from "@/lib/pro-demo-data.json";
import { EMPTY_CATALOG, weekNumber } from "@/lib/pro/catalog";
import type { ProAdmin, ProPicks } from "@/lib/server/pro";
import type { OpsUserRow, OpsWallpaperRow } from "@/lib/types";

export const Route = createFileRoute("/pro-admin-sample")({
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  validateSearch: (search: Record<string, unknown>): { start?: number; view?: string } => ({ start: search.start === 1 ? 1 : undefined, view: typeof search.view === "string" ? search.view : undefined }),
  component: Sample,
});

const people = [
  { userId: "a", name: "Sample Admin", email: "admin@example.com", role: "admin", status: "active" },
  { userId: "b", name: "Sample Member", email: "member@example.com", role: "user", status: "active" },
  { userId: "c", name: "Sample Moderator", email: "moderator@example.com", role: "moderator", status: "active" },
  { userId: "d", name: "Sample Visitor", email: "visitor@example.com", role: "user", status: "active" },
] as OpsUserRow[];
const pro = {
  b: { userId: "b", until: null, gift: false },
  c: { userId: "c", until: 1800000000000, gift: false },
  a: { userId: "a", until: null, gift: true },
} as const;

const catalogRows = [
  ["s1", "Sunset Rings", "sunsetrings5", "approved"],
  ["s2", "Peach Silk", "peachsilk008", "approved"],
  ["s3", "Aurora Line", "auroraline02", "removed"],
].map(([id, title, art, status]) => ({
  id, title, slug: id, categoryName: "Abstract", accessType: status === "removed" ? "premium" : "free", status, thumbnailUrl: `/pro-samples/${art}-card.jpg`,
  downloadCount: 128, favoriteCount: 9, deviceType: "phone", contentType: "wallpaper", seoTitle: "", seoDescription: "", altText: "", canonicalPath: "", robots: "index",
})) as OpsWallpaperRow[];
const picks: ProPicks = {
  open: true,
  packs: packs.map(({ id, title, published }) => ({ id, title, published })),
  picked: { s2: { itemId: "x", pack: "Soft Colour", moved: false }, s3: { itemId: "y", pack: "Night Shapes", moved: true } },
};

/** The mark as the admin's own browser draws it, from a sample picture. */
function RealMark() {
  const [made, setMade] = useState<{ url: string; text: string } | null>(null);
  useEffect(() => {
    void (async () => {
      const source = await createImageBitmap(await (await fetch("/pro-samples/violetdunes01-preview.jpg")).blob());
      const blob = await drawMarked(source);
      const size = await createImageBitmap(blob);
      setMade({ url: URL.createObjectURL(blob), text: `${size.width} x ${size.height}, ${Math.round(blob.size / 1024)} KB` });
    })();
  }, []);
  return made ? <figure id="real-mark"><img src={made.url} alt="" className="w-72 rounded-xl" /><figcaption>{made.text}</figcaption></figure> : null;
}

function Sample() {
  const { start } = Route.useSearch();
  const [note, setNote] = useState<string | null>(null);
  const items = packs.flatMap((pack) => pack.items);
  const data: ProAdmin = start
    ? { catalog: EMPTY_CATALOG, pictures: {}, freeId: null, keysSet: false, connected: false, messages: false, lastCheck: null, members: 0 }
    : {
        catalog: {
          ...EMPTY_CATALOG,
          open: true,
          joinUrl: "https://www.patreon.com/",
          campaignId: "1",
          tiers: [{ id: "10", title: "Pro", amountCents: 300 }],
          proTierIds: ["10"],
          weekly: { week: weekNumber(Date.now()), itemId: items[0]!.id },
          packs,
        },
        pictures: Object.fromEntries(items.map((item) => [item.id, `/pro-samples/${item.id}-card.jpg`])),
        freeId: items[0]!.id,
        keysSet: true,
        connected: true,
        messages: true,
        lastCheck: Date.now() - 3_600_000,
        members: 3,
      };
  const view = Route.useSearch().view;
  const nothing = () => setNote("This is a sample, so nothing is saved.");
  if (view === "limit") {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
        <div className="mw-backdrop absolute inset-0 bg-bg/70" />
        <div className="mw-sheet relative z-10 w-full max-w-md rounded-t-[24px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-border)] sm:rounded-[24px] sm:pb-6">
          <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />
          <h2 className="font-display text-2xl text-fg">Download wallpaper</h2>
          <DailyLimit daily={10} again={Date.now() + 5 * 3_600_000} onClose={() => undefined} />
        </div>
      </div>
    );
  }
  if (view === "wallpapers") {
    return (
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <h1 className="font-display text-4xl text-fg">Wallpapers</h1>
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-elevated">
          {catalogRows.map((w) => <CatalogRow key={w.id} w={w} picks={picks} onPicked={() => undefined} onPatch={() => undefined} onPlace={() => undefined} />)}
        </ul>
        <RealMark />
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-8">
      <ProAdminView data={data} note={note} setNote={setNote} run={async () => nothing()} reload={nothing} />
      <section>
        <h2 className="mb-4 font-display text-4xl text-fg">Users</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-elevated">
          {people.map((user) => (
            <UserRow key={user.userId} user={user} pro={pro[user.userId as keyof typeof pro]} onGift={async () => nothing()} mockups={false} onRole={nothing} onStatus={nothing} onMockups={async () => nothing()} />
          ))}
        </ul>
      </section>
    </main>
  );
}
