import { Sparkles } from "lucide-react";
import { useState } from "react";
import { OpensLine } from "@/components/pro-tile";
import { Button } from "@/components/ui/button";
import { knownName } from "@/lib/pro/known-names";
import { MARK_VERSION } from "@/lib/pro/mark";
import { addDesign, earlyPictures, prepareDesign, type PreparedDesign } from "@/lib/pro/prepare";
import { getProCandidate, removeProItem, saveProPack, type ProPicks } from "@/lib/server/pro";
import { cn } from "@/lib/utils";

const NEW_PACK = "new";
const packId = () => crypto.randomUUID().replaceAll("-", "").slice(0, 16);

/** The chosen pack's id, made first when it is a new one. */
async function packFor(choice: string): Promise<string> {
  if (choice !== NEW_PACK) return choice;
  const id = packId();
  await saveProPack({ data: { id, title: "New pack", about: "", published: false } });
  return id;
}

export const firstPack = (picks: ProPicks): string => picks.packs[0]?.id ?? NEW_PACK;

/** Puts a file straight into a pack, so it never appears in the free gallery. */
export async function addFileToPro(file: File, title: string, choice: string): Promise<boolean> {
  const design = await prepareDesign(file);
  if (typeof design === "string") return false;
  return addDesign(await packFor(choice), { ...design, title: title.trim() || design.title });
}

export function PackChoice({ picks, value, onChange, disabled }: { picks: ProPicks; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <select
      aria-label="Pro pack"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className="h-11 min-w-0 rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
    >
      {picks.packs.map((pack) => (
        <option key={pack.id} value={pack.id}>
          {pack.title}
        </option>
      ))}
      <option value={NEW_PACK}>A new pack</option>
    </select>
  );
}

function ProToggle({ on, disabled, onClick, label, children = "Pro" }: { on: boolean; disabled?: boolean; onClick: () => void; label: string; children?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 items-center gap-2 rounded-full pl-4 pr-3 text-sm font-medium shadow-[var(--shadow-border)] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
        on ? "bg-[#cdb9ff] text-[#2e1065]" : "bg-surface text-fg",
      )}
    >
      <Sparkles className="size-4" aria-hidden="true" />
      {children}
      <span className={cn("relative h-5 w-9 rounded-full transition-colors", on ? "bg-[#6d28d9]" : "bg-fg/25")} aria-hidden="true">
        <span className={cn("absolute left-0.5 top-0.5 size-4 rounded-full bg-white transition-transform", on && "translate-x-4")} />
      </span>
    </button>
  );
}

/** Asks for early access on an upload. The server gives it only while Pro is open; otherwise everyone gets it at once. */
export async function askForEarly(form: FormData, preview: Blob): Promise<void> {
  const { marked, blur } = await earlyPictures(preview);
  form.set("early", "1");
  form.set("marked", marked, "marked.jpg");
  form.set("mark", String(MARK_VERSION));
  form.set("blur", blur);
}

const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

/** Why a wallpaper may be better off free from the start. The choice stays with the admin. */
export function NameHint({ words }: { words: string[] }) {
  const name = knownName(...words);
  return name ? (
    <p className="text-xs leading-snug text-warn">Mentions “{name}”. Characters, brands and famous people are safer without early access.</p>
  ) : null;
}

/** Early access for one picture of a batch. */
export function EarlySwitch({ on, title, words, earlyDays, disabled, onChange }: { on: boolean; title: string; words: string[]; earlyDays: number; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <ProToggle on={on} disabled={disabled} onClick={() => onChange(!on)} label={`${title || "This wallpaper"}: early access`}>
        Early access
      </ProToggle>
      <div className="min-w-0 flex-1 basis-52">
        {on ? <NameHint words={words} /> : null}
        <p className="text-xs leading-snug text-muted">{on ? `Members now, everyone in ${days(earlyDays)}.` : "Everyone gets it right away."}</p>
      </div>
    </div>
  );
}

export type Audience = "everyone" | "early" | "pro";

/** Who gets a new upload. */
export function AudienceChoice({
  picks,
  value,
  onChange,
  disabled,
}: {
  picks: ProPicks;
  value: Audience;
  onChange: (value: Audience) => void;
  disabled?: boolean;
}) {
  const choices = [
    { value: "everyone", name: "Everyone", line: "Free in the gallery, like always." },
    {
      value: "early",
      name: "Early access",
      line: picks.open ? `Members now, everyone else in ${days(picks.earlyDays)}.` : "Works once Pro is open.",
    },
    { value: "pro", name: "Pro only", line: "Stays in a members’ pack." },
  ] as const;
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-sm text-muted">Who gets it?</legend>
      <div className="mt-2 grid gap-2 sm:auto-cols-fr sm:grid-flow-col">
        {choices.map((choice) => {
            const closed = choice.value === "early" && !picks.open;
            return (
              <label
                key={choice.value}
                className={cn(
                  "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-surface px-3.5 py-3 ring-1 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  value === choice.value ? "ring-[#a78bfa]" : "ring-border hover:ring-fg/25",
                  closed && "cursor-not-allowed opacity-60",
                )}
              >
                <input
                  type="radio"
                  name="audience"
                  className="mt-0.5 size-4 accent-[#a78bfa]"
                  checked={value === choice.value}
                  disabled={closed}
                  onChange={() => onChange(choice.value)}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-fg">{choice.name}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted">{choice.line}</span>
                </span>
              </label>
            );
          })}
      </div>
    </fieldset>
  );
}

async function makePro(wallpaperId: string, choice: string): Promise<string | null> {
  const found = await getProCandidate({ data: { wallpaperId } });
  if (!found.ok) return found.message;
  const original = await fetch(found.original);
  if (!original.ok) return "Its full-size file didn’t open. Please try again.";
  const design: PreparedDesign | string = await prepareDesign(new File([await original.blob()], "original"));
  if (typeof design === "string") return design === "size" ? "Its file is over 15 MB, which is too big for a pack." : "This browser can’t open its file.";
  return (await addDesign(await packFor(choice), { ...design, title: found.title }, wallpaperId)) ? null : "That didn’t save. Please try again.";
}

/** Free or Pro, for a wallpaper that is already on the site. */
export function ProSwitch({
  wallpaperId,
  title,
  picks,
  onChanged,
}: {
  wallpaperId: string;
  title: string;
  picks: ProPicks;
  onChanged: () => Promise<void> | void;
}) {
  const now = picks.picked[wallpaperId];
  const [choosing, setChoosing] = useState(false);
  const [choice, setChoice] = useState(() => firstPack(picks));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function work(job: () => Promise<string | null>) {
    setBusy(true);
    setNote(null);
    const problem = await job().catch(() => "That didn’t save. Please try again.");
    if (problem) setNote(problem);
    else {
      setChoosing(false);
      await onChanged();
    }
    setBusy(false);
  }

  function flip() {
    setNote(null);
    if (!now) return setChoosing((open) => !open);
    const question = now.opensAt
      ? `Open “${title}” to everyone now?`
      : now.moved
        ? `Make “${title}” free again? It goes back to the free gallery, with its old page.`
        : null;
    if (question && !window.confirm(question)) return;
    void work(async () => {
      await removeProItem({ data: { id: now.itemId } });
      return null;
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <ProToggle on={Boolean(now) || choosing} disabled={busy} onClick={flip} label={`${title}: Pro`} />
        {now ? (
          <span className="text-xs text-muted">
            {now.opensAt ? (
              <>
                Early access. <OpensLine at={now.opensAt} />.
              </>
            ) : (
              <>
                In {now.pack}. {now.moved ? "Members only." : "Still free until that pack is open."}
              </>
            )}
          </span>
        ) : null}
      </div>
      {choosing && !now ? (
        <div className="grid max-w-md gap-3 rounded-xl bg-surface/60 p-3 ring-1 ring-border">
          <p className="text-sm leading-relaxed text-muted">
            Only for your own originals: no brands, characters or famous people. Members get the full-size file; everyone else sees a small marked
            preview. People who already saved it keep it.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <PackChoice picks={picks} value={choice} onChange={setChoice} disabled={busy} />
            <Button disabled={busy} onClick={() => void work(() => makePro(wallpaperId, choice))}>
              {busy ? "Moving…" : "Make it Pro"}
            </Button>
          </div>
        </div>
      ) : null}
      {note ? (
        <p role="alert" className="text-sm text-danger">
          {note}
        </p>
      ) : null}
    </div>
  );
}
