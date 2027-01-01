import { Check, CircleAlert, Eye, Gift, ImagePlus, Link2, LockOpen, Plus, Sparkles, Trash2, Undo2 } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OpensLine } from "@/components/pro-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { qualityLabel } from "@/lib/download-sizes";
import { EARLY_DAYS, EARLY_PACK, priceLabel, weekNumber, weekStart, type ProItem, type ProPack } from "@/lib/pro/catalog";
import { MARK_VERSION } from "@/lib/pro/mark";
import { addDesign } from "@/lib/pro-sample-actions";
import { markFrom, prepareDesign, smallPicture } from "@/lib/pro/prepare";
import { inOwnWords, toShow, type PackNames } from "@/lib/pro/naming";
import { markProItem, putBackProNames, removeProItem, renameProItem, saveProPack, saveProSettings, setWeeklyFree, writeProNames, type ProAdmin } from "@/lib/pro-sample-actions"; // TEST COPY ONLY, never ship
import { cn } from "@/lib/utils";

const newId = () => crypto.randomUUID().replaceAll("-", "").slice(0, 16);
const card = "rounded-xl bg-elevated p-4 sm:p-5";

export type Run = (work: () => Promise<{ ok: boolean; message?: string }>, done?: string) => Promise<void>;

/** The admin's Pro page: opening it, Patreon, and the packs. */
export function ProAdminView({
  data,
  note,
  setNote,
  run,
  reload,
}: {
  data: ProAdmin;
  note: string | null;
  setNote: (note: string) => void;
  run: Run;
  reload: () => void;
}) {
  const { catalog } = data;
  const early = catalog.packs.find((pack) => pack.id === EARLY_PACK);
  const packs = [...catalog.packs].filter((pack) => pack !== early).sort((a, b) => b.createdAt - a.createdAt);
  const shown = packs.filter((pack) => pack.published && pack.items.length > 0);
  const ready = data.connected && Boolean(catalog.joinUrl) && shown.length > 0;

  // Designs without the small marked picture, or with one drawn an older way, get it here, the first time this page is opened.
  const bare = catalog.packs.flatMap((pack) => pack.items).filter((item) => (!item.marked || item.mark !== MARK_VERSION) && data.pictures[item.id]);
  const marking = useRef(false);
  /** Packs OpenAI is looking at now. */
  const [writing, setWriting] = useState(0);
  const navigate = useNavigate();
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (marking.current || bare.length === 0) return;
    marking.current = true;
    void (async () => {
      for (const [index, item] of bare.entries()) {
        setLeft(bare.length - index);
        try {
          const form = new FormData();
          form.set("id", item.id);
          form.set("marked", await markFrom(data.pictures[item.id]!));
          form.set("mark", String(MARK_VERSION));
          await markProItem({ data: form });
        } catch {
          // It keeps its blurred picture, and the next visit to this page tries again.
        }
      }
      setLeft(0);
      reload();
    })();
  }, [bare.length]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-fg">Pro</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Members-only packs, paid for on Patreon. {data.members === 1 ? "1 person has" : `${data.members} people have`} Pro now.
        </p>
      </div>
      {note ? <p role="status" className="sticky top-3 z-20 rounded-xl bg-surface px-4 py-3 text-sm text-fg shadow-[0_12px_30px_-8px_rgb(0_0_0_/_0.8)] ring-1 ring-brand/60">{note}</p> : null}
      {left > 0 ? (
        <p role="status" className="rounded-xl bg-elevated px-4 py-3 text-sm text-muted">
          Making the small previews that visitors see: {left} to go. Keep this page open for a moment.
        </p>
      ) : null}

      <section className={card} aria-label="Before you open Pro">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-sans text-base font-medium tracking-normal text-fg">{catalog.open ? "Pro is open" : "Pro is closed"}</h2>
            <p className="mt-0.5 text-sm text-muted">
              {catalog.open
                ? "Visitors see the Pro page, a few locked designs in the gallery and the week’s free one."
                : "Visitors see nothing of it until you open it."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {shown.length > 0 ? (
              <Link
                to="/pro-preview"
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  // A name typed a moment ago is saved first, so the preview has it.
                  void run(async () => ({ ok: true })).then(() => navigate({ to: "/pro-preview" }));
                }}
                className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-surface px-5 text-sm font-medium text-fg shadow-[var(--shadow-border)] hover:bg-bg">
                <Eye className="size-4" aria-hidden="true" />
                See it as a visitor
              </Link>
            ) : null}
            <Button
              variant={catalog.open ? "secondary" : "primary"}
              disabled={!catalog.open && (!ready || left > 0)}
              onClick={() => {
                const question = catalog.open
                  ? `Close Pro? The Pro page disappears for everyone, members included, until you open it again.${early?.items.length ? ` The ${early.items.length} early access ${early.items.length === 1 ? "wallpaper opens" : "wallpapers open"} to everyone now.` : ""}`
                  : "Open Pro to everyone? Visitors see it within a minute.";
                if (!window.confirm(question)) return;
                void run(() => saveProSettings({ data: { open: !catalog.open } }), catalog.open ? "Pro is closed." : "Pro is open.");
              }}
            >
              {catalog.open ? "Close Pro" : "Open Pro"}
            </Button>
          </div>
        </div>
        {writing > 0 ? <p className="mt-3 text-sm text-warn">OpenAI is still writing. Wait until its names appear below, and the preview shows them too.</p> : null}
        {catalog.open ? null : (
          <ul className="mt-4 grid gap-2 text-sm">
            <Step done={data.keysSet}>Put the two Patreon keys in Cloudflare</Step>
            <Step done={data.connected}>Connect your Patreon page</Step>
            <Step done={shown.length > 0}>Add designs to one pack and switch it on</Step>
          </ul>
        )}
      </section>

      <section className={card} aria-label="Patreon">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-sans text-base font-medium tracking-normal text-fg">Patreon</h2>
            <p className="mt-0.5 text-sm text-muted">
              {!data.keysSet
                ? "Add the two keys in Cloudflare first."
                : !data.connected
                  ? "Connect the Patreon account that owns your page."
                  : data.messages
                    ? "Connected. Joining and cancelling reach your site at once."
                    : "Connected. Joining and cancelling reach your site once a day."}
            </p>
          </div>
          {data.keysSet ? (
            <a
              href="/auth/patreon/start?as=owner"
              className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-surface px-4 text-sm font-medium text-fg ring-1 ring-border"
            >
              <Link2 className="size-4" aria-hidden="true" />
              {data.connected ? "Connect again" : "Connect my page"}
            </a>
          ) : null}
        </div>
        {catalog.tiers.length > 0 ? (
          <fieldset className="mt-4">
            <legend className="text-sm text-muted">Which tiers include Pro?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {catalog.tiers.map((tier) => (
                <label key={tier.id} className="flex min-h-11 items-center gap-2 rounded-md bg-surface px-3 text-sm text-fg">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={catalog.proTierIds.includes(tier.id)}
                    onChange={(event) =>
                      void run(() =>
                        saveProSettings({
                          data: {
                            proTierIds: event.target.checked
                              ? [...catalog.proTierIds, tier.id]
                              : catalog.proTierIds.filter((id) => id !== tier.id),
                          },
                        }),
                      )
                    }
                  />
                  {tier.title} · {priceLabel(tier.amountCents)}
                </label>
              ))}
            </div>
            {catalog.proTierIds.length === 0 ? <p className="mt-2 text-xs text-warn">None picked, so every paid tier unlocks Pro.</p> : null}
          </fieldset>
        ) : null}
        <SettingsForm
          key={`${catalog.price}|${catalog.joinUrl}`}
          price={catalog.price}
          joinUrl={catalog.joinUrl}
          onSave={(value) => void run(() => saveProSettings({ data: value }), "Saved.")}
        />
      </section>

      <EarlyAccess key={catalog.earlyDays} items={early?.items ?? []} days={catalog.earlyDays ?? EARLY_DAYS} all={catalog.earlyAll ?? true} open={catalog.open} data={data} run={run} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl text-fg">Packs</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            Only your own designs: no brands, characters or famous people. The week’s free design changes every Monday, by itself or by your pick. To
            use a wallpaper that’s already on the site, flip its Pro switch under{" "}
            <Link to="/ops/wallpapers" className="text-fg underline underline-offset-4">
              Wallpapers
            </Link>
            .
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void run(() => saveProPack({ data: { id: newId(), title: "New pack", about: "", published: false } }), "Pack added. Give it a name and add designs.")}
        >
          <Plus className="size-4" aria-hidden="true" />
          New pack
        </Button>
      </div>
      {packs.length === 0 ? (
        <p className="rounded-xl bg-elevated px-4 py-10 text-center text-sm text-muted">No packs yet. Start with one of about eight designs.</p>
      ) : (
        packs.map((pack) => <PackEditor key={pack.id} pack={pack} data={data} run={run} onNote={setNote} onAdded={reload} onWriting={(on) => setWriting((count) => count + (on ? 1 : -1))} />)
      )}
    </div>
  );
}

function Step({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 text-fg">
      {done ? (
        <Check className="size-4 text-success" aria-label="Done" />
      ) : (
        <CircleAlert className="size-4 text-warn" aria-label="Still to do" />
      )}
      {children}
    </li>
  );
}

/** The wallpapers members have to themselves for now, and for how long. */
function EarlyAccess({ items, days, all, open, data, run }: { items: ProItem[]; days: number; all: boolean; open: boolean; data: ProAdmin; run: Run }) {
  const [value, setValue] = useState(String(days));
  const next = Number(value);
  const valid = Number.isInteger(next) && next >= 1 && next <= 30;
  const [every, setEvery] = useState(false);
  const newest = [...items].sort((a, b) => b.addedAt - a.addedAt);
  const shown = every ? newest : newest.slice(0, 12);
  return (
    <section className={card} aria-label="Early access">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-xl">
          <h2 className="font-sans text-base font-medium tracking-normal text-fg">Early access</h2>
          <p className="mt-0.5 text-sm text-muted">
            Members get your new free wallpapers first, and each one opens to everyone by itself after these days. Packs are never part of it: they stay with members. Any upload can be left out.
            {open ? "" : " It starts when you open Pro; until then everyone gets them right away."}
          </p>
          <label className="mt-3 flex w-fit min-h-11 items-center gap-2 rounded-md bg-surface px-3 text-sm text-fg">
            <input
              type="checkbox"
              className="size-4"
              checked={all}
              onChange={(event) => {
                const on = event.target.checked;
                void run(() => saveProSettings({ data: { earlyAll: on } }), on ? "New uploads go to members first." : "New uploads go to everyone, unless you choose early access for one.");
              }}
            />
            Every new upload
          </label>
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) void run(() => saveProSettings({ data: { earlyDays: next } }), `New early ones open after ${next} ${next === 1 ? "day" : "days"}.`);
          }}
        >
          <label className="grid gap-1.5 text-sm text-muted">
            Days
            <Input type="number" min={1} max={30} value={value} onChange={(event) => setValue(event.target.value)} className="w-20 bg-surface" />
          </label>
          <Button type="submit" variant="secondary" disabled={!valid || next === days}>
            Save
          </Button>
        </form>
      </div>
      {items.length > 0 ? (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {shown.map((item) => (
            <DesignTile key={item.id} item={item} picture={data.pictures[item.id]} free={false} published={false} run={run} />
          ))}
        </ul>
      ) : null}
      {shown.length < items.length ? (
        <Button type="button" variant="secondary" className="mt-4" onClick={() => setEvery(true)}>
          Show all {items.length}
        </Button>
      ) : null}
    </section>
  );
}

function SettingsForm({ price, joinUrl, onSave }: { price: string; joinUrl: string; onSave: (value: { price: string; joinUrl: string }) => void }) {
  const [value, setValue] = useState({ price, joinUrl });
  const changed = value.price !== price || value.joinUrl !== joinUrl;
  return (
    <form
      className="mt-4 grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
      }}
    >
      <label className="grid gap-1.5 text-sm text-muted">
        Price shown
        <Input value={value.price} maxLength={40} onChange={(event) => setValue({ ...value, price: event.target.value })} className="bg-surface" />
      </label>
      <label className="grid gap-1.5 text-sm text-muted">
        Your Patreon page, where people join
        <Input
          value={value.joinUrl}
          type="url"
          placeholder="https://www.patreon.com/…"
          onChange={(event) => setValue({ ...value, joinUrl: event.target.value })}
          className="bg-surface"
        />
      </label>
      <Button type="submit" variant="secondary" disabled={!changed}>
        Save
      </Button>
    </form>
  );
}

function PackEditor({
  pack,
  data,
  run,
  onNote,
  onAdded,
  onWriting,
}: {
  pack: ProPack;
  data: ProAdmin;
  run: Run;
  onNote: (note: string) => void;
  onAdded: () => void;
  onWriting: (on: boolean) => void;
}) {
  const [title, setTitle] = useState(pack.title);
  const [about, setAbout] = useState(pack.about);
  useEffect(() => setTitle(pack.title), [pack.title]);
  useEffect(() => setAbout(pack.about), [pack.about]);
  const [adding, setAdding] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  /** The box as it was just clicked, until the save has landed. */
  const [wanted, setWanted] = useState<boolean | null>(null);
  /** What OpenAI wrote on this visit, to point it out. It is saved already. */
  const [fresh, setFresh] = useState<PackNames["designs"]>({});
  const own = inOwnWords(pack);
  const renamed = own.title !== pack.title || own.about !== pack.about || own.items.some((item, index) => item.title !== pack.items[index]!.title);
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const seen = useRef<string[]>([]);

  async function write() {
    setWriting(true);
    onWriting(true);
    setProblem(null);
    try {
      const pictures = Object.fromEntries(
        await Promise.all(toShow(own.items).map(async (item) => [item.id, await smallPicture(data.pictures[item.id]!)] as const)),
      );
      const written = await writeProNames({ data: { id: pack.id, pictures, not: seen.current.slice(-10) } });
      if (!written.ok) return setProblem(written.message);
      seen.current.push(written.names.title);
      setFresh(written.names.designs);
      await run(async () => ({ ok: true }), "The new names are saved.");
    } catch {
      setProblem("That didn’t work. Check your connection, then press the button once more.");
    } finally {
      setWriting(false);
      onWriting(false);
    }
  }
  const putBack = () => {
    setFresh({});
    void run(() => putBackProNames({ data: { id: pack.id } }), "Your own names are back.");
  };

  const save = (change: { title?: string; about?: string; published?: boolean }, done?: string) =>
    run(() => saveProPack({ data: { id: pack.id, ...change } }), done);

  async function add(files: File[]) {
    const failed: string[] = [];
    for (const [index, file] of files.entries()) {
      setAdding(`Adding ${index + 1} of ${files.length}…`);
      const design = await prepareDesign(file).catch(() => "type" as const);
      if (typeof design === "string") {
        failed.push(design === "size" ? `${file.name} is over 15 MB` : `${file.name} isn’t a picture this browser can open`);
        continue;
      }
      if (!(await addDesign(pack.id, design))) failed.push(`${file.name} didn’t upload`);
    }
    setAdding(null);
    onNote(failed.length > 0 ? `${files.length - failed.length} added. ${failed.join(". ")}.` : `${files.length} added.`);
    onAdded();
  }

  return (
    <section className={card} aria-label={pack.title}>
      <div className="grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm text-muted">
          Pack name
          <Input value={title} maxLength={60} onChange={(event) => setTitle(event.target.value)} onBlur={() => title.trim() && title.trim() !== pack.title && void save({ title: title.trim() })} className="bg-surface" />
        </label>
        <label className="grid gap-1.5 text-sm text-muted">
          One line about it
          <Input value={about} maxLength={200} onChange={(event) => setAbout(event.target.value)} onBlur={() => about.trim() !== pack.about && void save({ about: about.trim() })} className="bg-surface" />
        </label>
        <label className="flex h-11 items-center gap-2 rounded-md bg-surface px-3 text-sm text-fg">
          <input type="checkbox" className="size-4" checked={wanted ?? pack.published} onChange={(event) => {
              const on = event.target.checked;
              const others = data.catalog.packs.some((other) => other.id !== pack.id && other.id !== EARLY_PACK && other.published && other.items.length > 0);
              if (!on && data.catalog.open && !others && !window.confirm("This is your only pack that’s on. Without it the Pro page disappears, and early access wallpapers open to everyone now. Switch it off?")) return;
              const name = `“${title.trim() || pack.title}”`;
              setWanted(on);
              void save({ published: on }, !on ? `${name} is switched off.` : pack.items.length > 0 ? `${name} is switched on.` : undefined).then(() => setWanted(null));
            }}
          />
          Switched on
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" variant="secondary" disabled={writing || pack.items.length === 0} onClick={() => void write()}>
          <Sparkles className="size-4" aria-hidden="true" />
          {writing ? "Looking at your designs…" : renamed ? "Write new ones" : "Write it with OpenAI"}
        </Button>
        {renamed ? (
          <Button type="button" variant="ghost" disabled={writing} onClick={putBack}>
            <Undo2 className="size-4" aria-hidden="true" />
            Put mine back
          </Button>
        ) : null}
        <p role="status" className={cn("min-w-0 flex-1 basis-56 text-sm", problem ? "text-warn" : "text-muted")}>
          {problem ??
            (renamed
              ? "OpenAI’s names are saved. Type over any of them to change it."
              : pack.items.length === 0
                ? "Add a design below and OpenAI can write the name and the line."
                : "It looks at your designs and writes the name, the line and a name for each design, and saves them.")}
        </p>
      </div>
      {pack.published && pack.items.length === 0 ? (
        <p className="mt-3 text-sm text-warn">It’s switched on, and it shows once you add a design below.</p>
      ) : null}
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {pack.items.map((item) => (
          <DesignTile key={item.id} item={item} picture={data.pictures[item.id]} free={data.freeId === item.id} published={pack.published} run={run} fresh={fresh[item.id] === item.title} />
        ))}
        <li>
          <button
            type="button"
            disabled={adding !== null}
            onClick={() => picker.current?.click()}
            className="grid aspect-[9/16] w-full place-content-center justify-items-center gap-2 rounded-xl border border-dashed border-fg/25 px-3 text-center text-sm text-muted transition-colors hover:border-fg/45 hover:text-fg disabled:opacity-60"
          >
            <ImagePlus className="size-6" aria-hidden="true" />
            {adding ?? "Add designs"}
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length > 0) void add(files);
            }}
          />
        </li>
      </ul>
    </section>
  );
}

function DesignTile({ item, picture, free, published, run, fresh }: {
  item: ProItem;
  picture?: string;
  free: boolean;
  published: boolean;
  run: Run;
  /** OpenAI just gave it this name. */
  fresh?: boolean;
}) {
  const until = new Date(weekStart(weekNumber(Date.now()) + 1) - 60_000).toLocaleDateString("en-US", { weekday: "long" });
  return (
    <li className="min-w-0">
      <div className={cn("relative overflow-hidden rounded-xl bg-surface", free && "ring-2 ring-amber-400")}>
        <img src={picture} alt="" loading="lazy" className="aspect-[9/16] w-full object-cover" style={{ background: `center / cover url(${item.blur})` }} />
        {free ? <span className="absolute left-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-semibold text-black">Free until {until}</span> : null}
        <button
          type="button"
          aria-label={item.opensAt ? `Open ${item.title} to everyone now` : item.from ? `Make ${item.title} free again` : `Delete ${item.title}`}
          onClick={() => {
            const question = item.opensAt
              ? `Open “${item.title}” to everyone now?`
              : item.from
              ? `Make “${item.title}” free again? It goes back to the free gallery, with its old page.`
              : `Delete “${item.title}” from Pro? Its files are deleted for good.`;
            if (window.confirm(question)) void run(() => removeProItem({ data: { id: item.id } }), item.opensAt ? "Open to everyone." : item.from ? "Free again." : "Deleted.");
          }}
          className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-black/55 text-white"
        >
          {item.opensAt ? <LockOpen className="size-4" aria-hidden="true" /> : item.from ? <Undo2 className="size-4" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
        </button>
      </div>
      <input
        key={item.title}
        defaultValue={item.title}
        aria-label="Design name"
        maxLength={80}
        onBlur={(event) => {
          const title = event.target.value.trim();
          if (title && title !== item.title) void run(() => renameProItem({ data: { id: item.id, title } }));
        }}
        className={cn("mt-1.5 w-full truncate rounded py-1 text-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring", fresh ? "bg-brand/12 px-2" : "bg-transparent")}
      />
      <p className="text-xs text-subtle">
        {qualityLabel(item.width, item.height)}
        {item.opensAt ? (
          <>
            {" · "}
            <OpensLine at={item.opensAt} />
          </>
        ) : item.from ? (item.from.moved ? " · From your free gallery" : " · Still free until this opens") : ""}
      </p>
      {published && !free ? (
        <button
          type="button"
          onClick={() => void run(() => setWeeklyFree({ data: { id: item.id } }), `“${item.title}” is free until ${until}.`)}
          className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-left text-xs font-medium text-muted hover:text-fg"
        >
          <Gift className="size-3.5 shrink-0" aria-hidden="true" />
          Make it this week’s free one
        </button>
      ) : null}
    </li>
  );
}
