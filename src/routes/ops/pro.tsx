import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ErrorState } from "@/components/empty-state";
import { ProAdminView } from "@/components/ops/pro-admin";
import { getProAdmin, type ProAdmin } from "@/lib/server/pro";

export const Route = createFileRoute("/ops/pro")({
  validateSearch: (search: Record<string, unknown>): { patreon?: string } => ({
    patreon: typeof search.patreon === "string" && /^[a-z]{1,10}$/.test(search.patreon) ? search.patreon : undefined,
  }),
  component: OpsProPage,
});

const RESULTS: Record<string, string> = {
  ok: "Patreon is connected. It now tells your site by itself when someone joins or cancels.",
  daily: "Patreon is connected, but it didn’t agree to send messages at once. The site checks everyone once a day instead. Connect again to retry.",
  no: "Nothing was connected.",
  again: "That took too long. Press Connect once more.",
  keys: "The two Patreon keys aren’t in Cloudflare yet.",
  same: "Both keys in Cloudflare hold the same value. Paste the Client ID in one and the Client secret in the other, then press Deploy.",
  chars: "One of the keys in Cloudflare has a space or a character that doesn’t belong. Copy both again from Patreon, then press Deploy.",
  short: "One of the keys in Cloudflare looks cut short. Copy both again from Patreon, whole, then press Deploy.",
  refused: "Patreon doesn’t know these two keys. Copy both again from Patreon’s client page, check they aren’t swapped, then press Deploy.",
  error: "Patreon didn’t answer. Check the two keys in Cloudflare, then try again.",
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function OpsProPage() {
  const { patreon } = Route.useSearch();
  const [data, setData] = useState<ProAdmin | null>(null);
  const [error, setError] = useState(false);
  const [note, setNote] = useState<string | null>(patreon ? (RESULTS[patreon] ?? null) : null);

  async function load() {
    setError(false);
    try {
      // Right after a site update the first answer can fail, so ask twice before saying so.
      setData(await getProAdmin().catch(() => wait(1_200).then(() => getProAdmin())));
    } catch {
      setError(true);
    }
  }
  useEffect(() => void load(), []);

  // One save at a time: a name and a tick made right after it arrive in that order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  function run(work: () => Promise<{ ok: boolean; message?: string }>, done?: string): Promise<void> {
    const turn = queue.current.then(() => save(work, done));
    queue.current = turn;
    return turn;
  }

  async function save(work: () => Promise<{ ok: boolean; message?: string }>, done?: string) {
    try {
      const result = await work();
      setNote(result.ok ? (done ?? null) : (result.message ?? "That didn’t save. Please try again."));
      if (result.ok) await load();
    } catch {
      setNote("That didn’t save. Please try again.");
    }
  }

  if (error) return <ErrorState onRetry={() => void load()} />;
  if (!data) return <div className="h-48 animate-pulse rounded-xl bg-elevated" />;

  return <ProAdminView data={data} note={note} setNote={setNote} run={run} reload={() => void load()} />;
}
