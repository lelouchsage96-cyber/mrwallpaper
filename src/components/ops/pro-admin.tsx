import { Check, CircleAlert, Gift, ImagePlus, Link2, LockOpen, Plus, Trash2, Undo2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";
import { OpensLine } from "@/components/pro-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { qualityLabel } from "@/lib/download-sizes";
import { EARLY_DAYS, EARLY_PACK, priceLabel, weekNumber, weekStart, type ProItem, type ProPack } from "@/lib/pro/catalog";
import { addDesign, prepareDesign } from "@/lib/pro/prepare";
import { removeProItem, renameProItem, saveProPack, saveProSettings, setWeeklyFree, type ProAdmin } from "@/lib/server/pro";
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-fg">Pro</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Members-only packs, paid for on Patreon. {data.members === 1 ? "1 person has" : `${data.members} people have`} Pro now.
        </p>
      </div>
      {note ? <p role="status" className="rounded-xl bg-brand/12 px-4 py-3 text-sm text-fg ring-1 ring-brand/35">{note}</p> : null}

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
          <Button
            variant={catalog.open ? "secondary" : "primary"}
            disabled={!catalog.open && !ready}
            onClick={() => {
              if (catalog.open && !window.confirm("Close Pro? The Pro page disappears for everyone, members included, until you open it again.")) return;
              void run(() => saveProSettings({ data: { open: !catalog.open } }), catalog.open ? "Pro is closed." : "Pro is open.");
            }}
          >
            {catalog.open ? "Close Pro" : "Open Pro"}
          </Button>
        </div>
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

      <EarlyAccess key={catalog.earlyDays} items={early?.items ?? []} days={catalog.earlyDays ?? EARLY_DAYS} open={catalog.open} data={data} run={run} />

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
        packs.map((pack) => <PackEditor key={pack.id} pack={pack} data={data} run={run} onNote={setNote} onAdded={reload} />)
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
function EarlyAccess({ items, days, open, data, run }: { items: ProItem[]; days: number; open: boolean; data: ProAdmin; run: Run }) {
  const [value, setValue] = useState(String(days));
  const next = Number(value);
  const valid = Number.isInteger(next) && next >= 1 && next <= 30;
  return (
    <section className={card} aria-label="Early access">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-xl">
          <h2 className="font-sans text-base font-medium tracking-normal text-fg">Early access</h2>
          <p className="mt-0.5 text-sm text-muted">
            Members get a new wallpaper first, and it opens to everyone by itself after these days. Choose it under “Who gets it?” when you upload
            {open ? "." : ", once Pro is open."}
          </p>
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
          {items.map((item) => (
            <DesignTile key={item.id} item={item} picture={data.pictures[item.id]} free={false} published={false} run={run} />
          ))}
        </ul>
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
}: {
  pack: ProPack;
  data: ProAdmin;
  run: Run;
  onNote: (note: string) => void;
  onAdded: () => void;
}) {
  const [title, setTitle] = useState(pack.title);
  const [about, setAbout] = useState(pack.about);
  const [adding, setAdding] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const save = (published = pack.published) =>
    run(() => saveProPack({ data: { id: pack.id, title: title.trim() || pack.title, about, published } }));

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
          <Input value={title} maxLength={60} onChange={(event) => setTitle(event.target.value)} onBlur={() => title.trim() && title !== pack.title && void save()} className="bg-surface" />
        </label>
        <label className="grid gap-1.5 text-sm text-muted">
          One line about it
          <Input value={about} maxLength={200} onChange={(event) => setAbout(event.target.value)} onBlur={() => about !== pack.about && void save()} className="bg-surface" />
        </label>
        <label className="flex h-11 items-center gap-2 rounded-md bg-surface px-3 text-sm text-fg">
          <input type="checkbox" className="size-4" checked={pack.published} onChange={(event) => void save(event.target.checked)} />
          Switched on
        </label>
      </div>
      {pack.published && pack.items.length === 0 ? (
        <p className="mt-3 text-sm text-warn">It’s switched on, and it shows once you add a design below.</p>
      ) : null}
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {pack.items.map((item) => (
          <DesignTile key={item.id} item={item} picture={data.pictures[item.id]} free={data.freeId === item.id} published={pack.published} run={run} />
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

function DesignTile({ item, picture, free, published, run }: { item: ProItem; picture?: string; free: boolean; published: boolean; run: Run }) {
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
        defaultValue={item.title}
        aria-label="Design name"
        maxLength={80}
        onBlur={(event) => {
          const title = event.target.value.trim();
          if (title && title !== item.title) void run(() => renameProItem({ data: { id: item.id, title } }));
        }}
        className="mt-1.5 w-full truncate rounded bg-transparent py-1 text-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted hover:text-fg"
        >
          <Gift className="size-3.5" aria-hidden="true" />
          Make it this week’s free one
        </button>
      ) : null}
    </li>
  );
}
