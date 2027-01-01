// TEST COPY ONLY. Never ship: the two admin pages with made-up people, no sign-in and no real data.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { DailyLimit } from "@/components/daily-limit";
import { drawMarked } from "@/lib/pro/mark";
import { OpsBulkUploadPage } from "@/routes/ops/bulk-upload";
import { useLog } from "@/lib/upload-sample-actions";
import { AudienceChoice, type Audience } from "@/components/ops/pro-switch";
import { CatalogRow } from "@/routes/ops/wallpapers";
import { ProAdminView, type Run } from "@/components/ops/pro-admin";
import { ProPreviewView } from "@/components/ops/pro-preview-view";
import { useSample } from "@/lib/pro-sample-actions";
import { UserRow } from "@/components/ops/user-row";
import packs from "@/lib/pro-demo-data.json";
import { proPageData } from "@/lib/pro/catalog";
import type { ProPicks } from "@/lib/server/pro";
import type { OpsUserRow, OpsWallpaperRow } from "@/lib/types";

export const Route = createFileRoute("/pro-admin-sample")({
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  validateSearch: (search: Record<string, unknown>): { start?: number; view?: string; closed?: number } => ({ closed: Number(search.closed) === 1 ? 1 : undefined, start: search.start === 1 ? 1 : undefined, view: typeof search.view === "string" ? search.view : undefined }),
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
  ["s4", "Mint Marbles", "mintmarbles7", "removed"],
].map(([id, title, art, status]) => ({
  id, title, slug: id, categoryName: "Abstract", accessType: status === "removed" ? "premium" : "free", status, thumbnailUrl: `/pro-samples/${art}-card.jpg`,
  downloadCount: 128, favoriteCount: 9, deviceType: "phone", contentType: "wallpaper", seoTitle: "", seoDescription: "", altText: "", canonicalPath: "", robots: "index",
})) as OpsWallpaperRow[];
const picks: ProPicks = {
  open: true,
  earlyDays: 3,
  earlyAll: true,
  packs: packs.map(({ id, title, published }) => ({ id, title, published })),
  picked: { s2: { itemId: "x", pack: "Soft Colour", moved: false, opensAt: null }, s3: { itemId: "y", pack: "Night Shapes", moved: true, opensAt: null }, s4: { itemId: "z", pack: "Early access", moved: true, opensAt: Date.now() + 2 * 86_400_000 } },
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

function Bulk() {
  const log = useLog();
  const add = async () => {
    const files = new DataTransfer();
    for (const name of ["violetdunes01", "moonorbs0004", "nightsilk003", "sunsetrings5", "auroraline02"]) {
      files.items.add(new File([await (await fetch(`/pro-samples/${name}-preview.jpg`)).blob()], `${name}.jpg`, { type: "image/jpeg" }));
    }
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  return (
    <main className="px-4 py-8">
      <button type="button" onClick={() => void add()} className="mb-4 text-sm text-fg underline">Test: add five made-up pictures</button>
      <OpsBulkUploadPage />
      <pre className="mt-6 whitespace-pre-wrap text-xs text-muted">{log.join("\n")}</pre>
    </main>
  );
}

function Uploading() {
  const [audience, setAudience] = useState<Audience>("early");
  return (
    <section className="max-w-3xl rounded-2xl bg-elevated p-5">
      <AudienceChoice picks={picks} value={audience} onChange={setAudience} />
    </section>
  );
}

function Sample() {
  const { view } = Route.useSearch();
  const data = useSample();
  const [note, setNote] = useState<string | null>(null);
  const nothing = () => setNote("This is a sample, so nothing is saved.");
  // The same queue as on the real page.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const run: Run = (work, done) => {
    const turn = queue.current.then(async () => {
      const result = await work();
      setNote(result.ok ? (done ?? null) : (result.message ?? null));
    });
    queue.current = turn;
    return turn;
  };
  if (view === "bulk") return <Bulk />;
  if (view === "preview") {
    const page = proPageData({ ...data.catalog, open: true }, Date.now());
    if (!page) return <p className="p-8 text-fg">Switch a pack on first.</p>;
    const files = Object.fromEntries(
      data.catalog.packs.flatMap((pack) => pack.items).map((item) => {
        const preview = `/pro-samples/${item.id}-preview.jpg`;
        return [item.id, { ok: true as const, card: data.pictures[item.id]!, preview, url: preview, filename: `${item.id}.jpg` }];
      }),
    );
    const free = files[page.free.id]!;
    return <ProPreviewView preview={{ page: { ...page, free: { ...page.free, links: { card: free.card, preview: free.preview, full: free.url } } }, files }} />;
  }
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
        <h2 className="font-display text-2xl text-fg">Add wallpaper</h2>
        <Uploading />
        <RealMark />
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-8">
      <ProAdminView data={data} note={note} setNote={setNote} run={run} reload={() => undefined} />
      <Link to="/pro-admin-sample" search={{ view: "preview" }} className="text-sm text-fg underline">Test: the preview of these made-up packs</Link>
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
