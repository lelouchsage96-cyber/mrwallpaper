import { createFileRoute, Link } from "@tanstack/react-router";
import { format } from "date-fns";
import {
  CheckCircle2,
  Download,
  Flag,
  Heart,
  Image,
  Inbox,
  MessageSquarePlus,
  SearchX,
  Users,
  Eye,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DownloadChart } from "@/components/ops/download-chart";
import { StatCard } from "@/components/ops/stat-card";
import { OpsThumb } from "@/components/ops/thumb";
import { ErrorState } from "@/components/empty-state";
import { getOpsOverview } from "@/lib/server/ops";
import { getOpsAnalytics, getOpsTodayStats, type TodayStats } from "@/lib/server/ops-analytics";
import type { OpsOverview } from "@/lib/types";
import { formatCount } from "@/lib/utils";

export const Route = createFileRoute("/ops/")({ component: OpsOverviewPage });

function OpsOverviewPage() {
  const [data, setData] = useState<OpsOverview | null>(null);
  const [error, setError] = useState(false);
  // Searches that found nothing: what visitors want but the catalog lacks.
  // Admin only; for moderators the request is refused and the card stays hidden.
  const [missedSearches, setMissedSearches] = useState<Array<{ query: string; searches: number }> | null>(null);
  // Today's visitors and top wallpapers. Admin only; hidden if refused.
  const [today, setToday] = useState<TodayStats | null>(null);

  function load() {
    setError(false);
    void getOpsOverview().then(setData).catch(() => setError(true));
    void getOpsAnalytics({ data: { days: 30 } })
      .then((a) => setMissedSearches(a.missedSearches))
      .catch(() => setMissedSearches(null));
    void getOpsTodayStats()
      .then(setToday)
      .catch(() => setToday(null));
  }

  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorState onRetry={load} />;
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl bg-elevated" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-elevated" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl bg-elevated" />
      </div>
    );
  }

  const needsAttention = data.pendingSubmissions + data.pending + data.openReports + (data.openRequests ?? 0);

  return (
    <div className="space-y-8 mw-enter">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-widest text-subtle uppercase">MrWallpaper Admin</p>
          <h1 className="mt-1 font-display text-4xl text-fg">Dashboard</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            What needs you today, and how the site is doing.
          </p>
        </div>
        <p className="text-sm text-muted">{format(new Date(), "EEEE, d MMM")}</p>
      </div>

      <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-widest text-subtle uppercase">Inbox</p>
            <h2 className="mt-1 font-display text-2xl text-fg">Needs attention</h2>
          </div>
          {needsAttention === 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-2 text-xs text-muted">
              <CheckCircle2 className="size-3.5" />
              All clear
            </span>
          ) : (
            <span className="rounded-full bg-surface px-3 py-2 text-xs tabular-nums text-muted">
              {needsAttention} items
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Link to="/ops/creators" className="flex items-center gap-3 rounded-lg bg-surface p-4 transition-colors hover:bg-bg">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-elevated text-fg">
              <Inbox className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">Submissions</span>
              <span className="text-xs text-muted">{formatCount(data.pendingSubmissions)} waiting</span>
            </span>
          </Link>
          <Link to="/ops/wallpapers" className="flex items-center gap-3 rounded-lg bg-surface p-4 transition-colors hover:bg-bg">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-elevated text-fg">
              <Image className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">Drafts & pending</span>
              <span className="text-xs text-muted">{formatCount(data.pending)} wallpapers</span>
            </span>
          </Link>
          <Link to="/ops/reports" className="flex items-center gap-3 rounded-lg bg-surface p-4 transition-colors hover:bg-bg">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-elevated text-fg">
              <Flag className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">Reports</span>
              <span className="text-xs text-muted">{formatCount(data.openReports)} open</span>
            </span>
          </Link>
          <Link to="/ops/requests" className="flex items-center gap-3 rounded-lg bg-surface p-4 transition-colors hover:bg-bg">
            <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-elevated text-fg">
              <MessageSquarePlus className="size-4" />
              {data.openRequests > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-surface" aria-hidden />
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">Requests & feedback</span>
              <span className="text-xs text-muted">{formatCount(data.openRequests ?? 0)} new</span>
            </span>
          </Link>
        </div>
      </section>

      {today ? <TodayBox stats={today} /> : null}

      <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatCard
          label="Wallpapers"
          value={data.wallpapers}
          hint={`${formatCount(data.approved)} published`}
          to="/ops/wallpapers"
          icon={<Image className="size-4" />}
        />
        <StatCard
          label="Downloads today"
          value={data.downloadsToday}
          delta={data.downloadsToday - data.downloadsYesterday}
          icon={<Download className="size-4" />}
        />
        <StatCard
          label="Users"
          value={data.users}
          to="/ops/users"
          icon={<Users className="size-4" />}
        />
        <StatCard
          label="Favorites"
          value={data.favorites}
          icon={<Heart className="size-4" />}
        />
      </section>

      {missedSearches ? (
        <section className="rounded-xl bg-elevated p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium tracking-widest text-subtle uppercase">Ideas for new uploads</p>
              <h2 className="mt-1 font-display text-2xl text-fg">Searched for, but not found</h2>
              <p className="mt-1 text-sm text-muted">Last 30 days. Adding these gives visitors what they came for.</p>
            </div>
            <SearchX className="size-5 shrink-0 text-muted" />
          </div>
          {missedSearches.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Every search found something.</p>
          ) : (
            <ul className="mt-4 flex flex-wrap gap-2">
              {missedSearches.slice(0, 12).map((row) => (
                <li
                  key={row.query}
                  className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm text-fg"
                >
                  {row.query}
                  <span className="text-xs tabular-nums text-muted">{formatCount(row.searches)}×</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className="rounded-xl bg-elevated p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-fg">Downloads</h2>
            <p className="mt-1 text-sm text-muted">Last 14 days</p>
          </div>
          <div className="flex items-center gap-3">
            <p className="text-sm tabular-nums text-muted">{formatCount(data.downloadsAll)} total</p>
            <Link to="/ops/analytics" className="text-sm text-fg hover:text-muted">
              Analytics
            </Link>
          </div>
        </div>
        <div className="mt-4">
          <DownloadChart series={data.series} />
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="font-display text-xl text-fg">Top wallpapers</h2>
            <p className="mt-1 text-sm text-muted">Your most-downloaded wallpapers.</p>
          </div>
          <Link to="/ops/wallpapers" className="text-sm text-muted hover:text-fg">
            Manage catalog
          </Link>
        </div>
        {data.topWallpapers.length === 0 ? (
          <p className="rounded-xl bg-elevated px-4 py-8 text-center text-sm text-muted">
            No wallpaper activity yet.
          </p>
        ) : (
          <ol className="divide-y divide-border overflow-hidden rounded-xl bg-elevated">
            {data.topWallpapers.slice(0, 8).map((w, i) => (
              <li key={w.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                <span className="w-5 text-center text-xs tabular-nums text-subtle">{i + 1}</span>
                <OpsThumb src={w.thumbnailUrl} alt={w.title} id={w.id} size="sm" />
                <Link to="/wallpaper/$id" params={{ id: w.id }} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-fg">{w.title}</span>
                  <span className="text-xs text-muted">{formatCount(w.downloadCount)} downloads</span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function TodayBox({ stats }: { stats: TodayStats }) {
  const diff = stats.visitorsToday - stats.visitorsYesterday;
  return (
    <section className="relative overflow-hidden rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-[radial-gradient(circle,rgba(150,90,255,0.28),transparent_70%)]"
      />
      <div className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest text-subtle uppercase">Today</p>
          <h2 className="mt-1 font-display text-2xl text-fg">Visitors and top wallpapers</h2>
          <p className="mt-1 text-sm text-muted">Nepal time, counted without cookies or personal details.</p>
        </div>
        <Eye className="size-5 shrink-0 text-muted" />
      </div>

      <div className="relative mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-surface p-4">
          <p className="text-xs text-muted">Visitors today</p>
          <p className="mt-1 font-display text-3xl tabular-nums text-fg">{formatCount(stats.visitorsToday)}</p>
          {diff !== 0 ? (
            <p className={diff > 0 ? "mt-1 text-xs tabular-nums text-success" : "mt-1 text-xs tabular-nums text-danger"}>
              {diff > 0 ? "+" : ""}
              {diff} vs yesterday
            </p>
          ) : (
            <p className="mt-1 text-xs text-muted">Same as yesterday</p>
          )}
        </div>
        <div className="rounded-lg bg-surface p-4">
          <p className="text-xs text-muted">Yesterday</p>
          <p className="mt-1 font-display text-3xl tabular-nums text-fg">{formatCount(stats.visitorsYesterday)}</p>
          <p className="mt-1 text-xs text-muted">visitors</p>
        </div>
        <div className="rounded-lg bg-surface p-4">
          <p className="text-xs text-muted">7-day average</p>
          <p className="mt-1 font-display text-3xl tabular-nums text-fg">{formatCount(stats.visitorsWeekAverage)}</p>
          <p className="mt-1 text-xs text-muted">a day</p>
        </div>
      </div>

      <div className="relative mt-5">
        <p className="text-sm font-medium text-fg">Top wallpapers today</p>
        {stats.topToday.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No downloads, saves or shares yet today.</p>
        ) : (
          <ol className="mt-2 divide-y divide-border overflow-hidden rounded-lg bg-surface">
            {stats.topToday.map((w, i) => (
              <li key={w.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                <span className="w-5 text-center text-xs tabular-nums text-subtle">{i + 1}</span>
                <OpsThumb src={w.thumbnailUrl} alt={w.title} id={w.id} size="sm" />
                <Link to="/wallpaper/$id" params={{ id: w.slug }} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-fg">{w.title}</span>
                  <span className="text-xs tabular-nums text-muted">
                    {formatCount(w.downloads)} downloads
                    {w.saves ? ` · ${formatCount(w.saves)} saves` : ""}
                    {w.shares ? ` · ${formatCount(w.shares)} shares` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
