import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { EmptyState, ErrorState } from "@/components/empty-state";
import { listOpsRequests, updateRequestOps } from "@/lib/server/ops";
import type { OpsRequestRow } from "@/lib/types";
import { cn, formatDate } from "@/lib/utils";

export const Route = createFileRoute("/ops/requests")({ component: OpsRequestsPage });

type Filter = "open" | "done" | "dismissed" | "all";
type Kind = "all" | "request" | "feedback";

function OpsRequestsPage() {
  const [items, setItems] = useState<OpsRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>("open");
  const [kind, setKind] = useState<Kind>("all");

  function load() {
    setLoading(true);
    setError(false);
    void listOpsRequests()
      .then((r) => setItems(r.items))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function setStatus(id: string, status: "open" | "done" | "dismissed") {
    const before = items;
    setItems((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    try {
      await updateRequestOps({ data: { id, status } });
    } catch {
      setItems(before);
    }
  }

  const open = items.filter((r) => r.status === "open");
  // What people ask for most, from open requests that named a type.
  const topTopics = useMemo(() => {
    const counts = new Map<string, { label: string; n: number }>();
    for (const r of open) {
      if (r.kind !== "request" || !r.topic) continue;
      const key = r.topic.toLowerCase();
      const hit = counts.get(key) ?? { label: r.topic, n: 0 };
      hit.n += 1;
      counts.set(key, hit);
    }
    return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  }, [items]);

  const visible = items.filter(
    (r) => (filter === "all" || r.status === filter) && (kind === "all" || r.kind === kind),
  );

  const chip = (active: boolean) =>
    cn("h-9 shrink-0 rounded-full px-4 text-sm", active ? "bg-fg text-bg" : "bg-elevated text-muted");

  return (
    <div>
      <h1 className="font-display text-4xl text-fg">Requests</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">
        Wallpaper requests and feedback from the Request a wallpaper page. Mark each one done or dismiss it.
      </p>

      {error ? (
        <div className="mt-5">
          <ErrorState onRetry={load} />
        </div>
      ) : loading ? (
        <div className="mt-5 h-40 animate-pulse rounded-xl bg-elevated" />
      ) : items.length === 0 ? (
        <EmptyState title="No requests yet." />
      ) : (
        <div className="mt-5 space-y-5">
          {topTopics.length > 0 ? (
            <section className="rounded-xl bg-surface p-4">
              <h2 className="text-sm font-medium text-fg">Most asked for</h2>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {topTopics.map((t) => (
                  <span key={t.label} className="rounded-full bg-elevated px-3 py-1.5 text-xs text-fg">
                    {t.label} <span className="text-muted">· {t.n}</span>
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <div className="flex gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(
              [
                ["open", `Open · ${open.length}`],
                ["done", "Done"],
                ["dismissed", "Dismissed"],
                ["all", "All"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setFilter(id)} className={chip(filter === id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(
              [
                ["all", "Everything"],
                ["request", "Requests"],
                ["feedback", "Feedback"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setKind(id)} className={chip(kind === id)}>
                {label}
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <p className="text-sm text-muted">Nothing here.</p>
          ) : (
            <ul className="space-y-2.5">
              {visible.map((r) => (
                <li key={r.id} className="rounded-xl bg-surface p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="rounded-full bg-elevated px-2.5 py-1 font-medium text-fg">
                      {r.kind === "request" ? "Request" : "Feedback"}
                    </span>
                    {r.topic ? <span className="text-fg">{r.topic}</span> : null}
                    <span>{formatDate(r.createdAt)}</span>
                    {r.status !== "open" ? <span className="capitalize">· {r.status}</span> : null}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-fg">{r.message}</p>
                  {r.email ? <p className="mt-2 break-all text-xs text-muted">Reply to: {r.email}</p> : null}
                  <div className="mt-3 flex gap-2">
                    {r.status === "open" ? (
                      <>
                        <button type="button" onClick={() => void setStatus(r.id, "done")} className={chip(false)}>
                          Done
                        </button>
                        <button type="button" onClick={() => void setStatus(r.id, "dismissed")} className={chip(false)}>
                          Dismiss
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => void setStatus(r.id, "open")} className={chip(false)}>
                        Reopen
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
