import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Download,
  ExternalLink,
  Heart,
  PenLine,
  Search,
  SearchX,
  Share2,
  ShoppingBag,
  Smartphone,
  TrendingUp,
  Waypoints,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ErrorState } from "@/components/empty-state";
import { getOpsAnalytics, type AnalyticsOverview } from "@/lib/server/ops-analytics";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ops/analytics")({ component: OpsAnalyticsPage });

type Days = 7 | 30 | 90;

function n(value: number) {
  return new Intl.NumberFormat("en-US", {
    notation: value >= 10_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

function MetricCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-elevated p-4 shadow-[var(--shadow-border)]">
      <div className="flex items-center justify-between gap-3 text-muted">
        <p className="text-xs font-medium tracking-wide uppercase">{label}</p>
        <span className="grid size-9 place-items-center rounded-lg bg-surface text-fg">{icon}</span>
      </div>
      <p className="mt-4 font-display text-3xl text-fg">{typeof value === "number" ? n(value) : value}</p>
      {hint ? <p className="mt-1 text-xs text-subtle">{hint}</p> : null}
    </div>
  );
}

const PLACEMENT_LABELS: Record<string, string> = {
  header: "Homepage header",
  download_sheet: "After a download",
  footer_fourthwall: "Site footer",
  complete_the_look: "Complete the look (wallpaper page)",
};

const MAKER_MODE_LABELS: Record<string, string> = {
  verse: "Bible verse",
  quote: "Quote",
  name: "Name",
};

const MAKER_ENTRY_LABELS: Record<string, string> = {
  direct: "Direct or a shared link",
  wallpaper_page: "Card on a wallpaper page",
  home: "Home page tile",
  download_sheet: "After a download",
  "home-shortcut": "Home page shortcut",
  fab: "Floating Make button",
  item_page: "Wallpaper and PFP menu",
  banner_page: "Banner page",
  footer: "Site footer",
  profile: "Profile page",
};

const DEVICE_LABELS: Record<string, string> = {
  mobile: "Phones",
  tablet: "Tablets",
  desktop: "Computers",
};

function sourceLabel(source: string) {
  if (source === "direct") return "Direct or unknown";
  return source.replace(/^www\./, "");
}

/** A ranked list with a proportional bar under each row, so shares read at a glance. */
function BarList({
  rows,
  unit,
  empty,
}: {
  rows: Array<{ label: string; value: number }>;
  unit: string;
  empty: string;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (!total) return <p className="mt-4 text-sm text-muted">{empty}</p>;
  return (
    <ul className="mt-4 space-y-3">
      {rows.map((row) => {
        const pct = (row.value / total) * 100;
        return (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-fg">{row.label}</span>
              <span className="shrink-0 tabular-nums text-muted">
                {n(row.value)} {unit} · {pct < 1 ? "<1" : Math.round(pct)}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface">
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, pct)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function OpsAnalyticsPage() {
  const [days, setDays] = useState<Days>(30);
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    void getOpsAnalytics({ data: { days } })
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days, reloadKey]);

  const dailySeries = useMemo(() => {
    const values = new Map((data?.daily ?? []).map((row) => [row.day, row.downloads]));
    const today = new Date();
    const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

    return Array.from({ length: days }, (_, index) => {
      const timestamp = end - (days - 1 - index) * 86_400_000;
      const day = new Date(timestamp).toISOString().slice(0, 10);
      return { day, value: values.get(day) ?? 0 };
    });
  }, [data?.daily, days]);

  const maxDaily = useMemo(
    () => Math.max(1, ...dailySeries.map((row) => row.value)),
    [dailySeries],
  );

  return (
    <div className="space-y-8 mw-enter">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-medium tracking-widest text-subtle uppercase">Analytics</p>
          <h1 className="mt-1 font-display text-4xl text-fg">Performance</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            What visitors do on your site: downloads, searches, favorites, shares and shop clicks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://analytics.google.com/analytics/web/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-elevated px-4 text-sm text-fg transition-colors hover:bg-surface"
          >
            Google Analytics
            <ExternalLink className="size-4" />
          </a>
          <div className="flex gap-1 rounded-full bg-elevated p-1">
            {([7, 30, 90] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setDays(value)}
                className={cn(
                  "h-9 rounded-full px-4 text-sm transition-colors",
                  days === value ? "bg-fg text-bg" : "text-muted hover:text-fg",
                )}
              >
                {value}d
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="text-xs text-subtle">
        Page views and visitor counts are in Google Analytics. This page counts actions only.
      </p>

      {error ? (
        <ErrorState onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading && !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-elevated" />)}
        </div>
      ) : data ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <MetricCard
              label="Downloads"
              value={data.metrics.downloads}
              hint="Successful download actions"
              icon={<Download className="size-4" />}
            />
            <MetricCard
              label="Net favorites"
              value={data.metrics.netFavorites}
              hint={`${n(data.metrics.favorites)} added · ${n(data.metrics.favoriteRemoves)} removed`}
              icon={<Heart className="size-4" />}
            />
            <MetricCard
              label="Shares"
              value={data.metrics.shares}
              hint="Shared or copied links"
              icon={<Share2 className="size-4" />}
            />
            <MetricCard
              label="Shop clicks"
              value={data.metrics.shopClicks}
              hint="Visits sent to your Fourthwall shop"
              icon={<ShoppingBag className="size-4" />}
            />
            <MetricCard
              label="Searches"
              value={data.metrics.searches}
              hint={data.metrics.searches ? `${data.metrics.searchMissRate.toFixed(1)}% returned no results` : "Search tracking starts with this release"}
              icon={<Search className="size-4" />}
            />
          </section>

          <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-medium tracking-widest text-subtle uppercase">Activity trend</p>
                <h2 className="mt-1 font-display text-2xl text-fg">Downloads</h2>
              </div>
            </div>
            {dailySeries.some((row) => row.value > 0) ? (
              <div className="mt-6 flex h-40 items-end gap-1" aria-label="Analytics activity chart">
                {dailySeries.map((row) => (
                  <div
                    key={row.day}
                    className="group relative flex h-full min-w-0 flex-1 items-end"
                    title={`${row.day}: ${row.value} downloads`}
                  >
                    <div
                      className={cn(
                        "w-full rounded-t-sm transition-colors",
                        row.value > 0 ? "bg-fg/70 group-hover:bg-fg" : "bg-border/70",
                      )}
                      style={{ height: row.value > 0 ? `${Math.max(4, (row.value / maxDaily) * 100)}%` : "2px" }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted">Activity will appear here after the first downloads.</p>
            )}
          </section>

          <div className="grid gap-5 lg:grid-cols-3">
            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <div className="flex items-center gap-2">
                <Waypoints className="size-4 text-muted" />
                <p className="text-xs font-medium tracking-widest text-subtle uppercase">Traffic</p>
              </div>
              <h2 className="mt-1 font-display text-2xl text-fg">Where downloads come from</h2>
              <BarList
                rows={data.downloadSources.map((r) => ({ label: sourceLabel(r.source), value: r.downloads }))}
                unit="↓"
                empty="Sources will appear after the first downloads."
              />
            </section>

            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <div className="flex items-center gap-2">
                <Smartphone className="size-4 text-muted" />
                <p className="text-xs font-medium tracking-widest text-subtle uppercase">Devices</p>
              </div>
              <h2 className="mt-1 font-display text-2xl text-fg">What people download on</h2>
              <BarList
                rows={data.downloadDevices.map((r) => ({ label: DEVICE_LABELS[r.device] ?? r.device, value: r.downloads }))}
                unit="↓"
                empty="Devices will appear after the first downloads."
              />
            </section>

            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <div className="flex items-center gap-2">
                <ShoppingBag className="size-4 text-muted" />
                <p className="text-xs font-medium tracking-widest text-subtle uppercase">Merch</p>
              </div>
              <h2 className="mt-1 font-display text-2xl text-fg">Which shop link gets clicked</h2>
              <BarList
                rows={data.shopClicksByPlacement.map((r) => ({ label: PLACEMENT_LABELS[r.placement] ?? r.placement, value: r.clicks }))}
                unit="clicks"
                empty="Shop clicks are counted here from this release on."
              />
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <div className="flex items-center gap-2">
                <PenLine className="size-4 text-muted" />
                <p className="text-xs font-medium tracking-widest text-subtle uppercase">Wallpaper maker</p>
              </div>
              <h2 className="mt-1 font-display text-2xl text-fg">
                {data.makerDownloads.total.toLocaleString()} made with “Make your own”
              </h2>
              <BarList
                rows={data.makerDownloads.byMode.map((r) => ({ label: MAKER_MODE_LABELS[r.mode] ?? r.mode, value: r.downloads }))}
                unit="↓"
                empty="Wallpapers made at /create will be counted here."
              />
            </section>

            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <div className="flex items-center gap-2">
                <PenLine className="size-4 text-muted" />
                <p className="text-xs font-medium tracking-widest text-subtle uppercase">Wallpaper maker</p>
              </div>
              <h2 className="mt-1 font-display text-2xl text-fg">Which link brought makers in</h2>
              <BarList
                rows={data.makerDownloads.byEntry.map((r) => ({ label: MAKER_ENTRY_LABELS[r.entry] ?? r.entry, value: r.downloads }))}
                unit="↓"
                empty="Shows which promo link led to each wallpaper made."
              />
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <p className="text-xs font-medium tracking-widest text-subtle uppercase">Content</p>
              <h2 className="mt-1 font-display text-2xl text-fg">Top downloaded wallpapers</h2>
              {data.topWallpapers.length ? (
                <div className="mt-4 divide-y divide-border">
                  {data.topWallpapers.map((item, index) => (
                    <Link
                      key={item.id}
                      to={item.path}
                      className="flex items-center gap-3 py-3"
                    >
                      <span className="w-6 text-xs text-subtle">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-fg">{item.title}</span>
                      <span className="shrink-0 text-xs text-muted">
                        {n(item.downloads)} ↓ · {n(item.favorites)} ♥ · {n(item.shares)} shares
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-muted">No download activity yet.</p>
              )}
            </section>

            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <p className="text-xs font-medium tracking-widest text-subtle uppercase">Search demand</p>
              <h2 className="mt-1 font-display text-2xl text-fg">Most searched terms</h2>
              <div className="mt-4 space-y-3">
                {data.topSearches.length ? data.topSearches.map((item) => (
                  <div key={item.query} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-fg">{item.query}</span>
                    <span className="shrink-0 text-muted">{n(item.searches)} searches</span>
                  </div>
                )) : (
                  <p className="text-sm text-muted">Search-volume tracking starts with this release.</p>
                )}
              </div>
              <div className="mt-6 border-t border-border pt-5">
                <div className="flex items-center gap-2">
                  <SearchX className="size-4 text-muted" />
                  <p className="text-xs font-medium tracking-widest text-subtle uppercase">No-result searches</p>
                </div>
                <div className="mt-3 space-y-3">
                  {data.missedSearches.length ? data.missedSearches.map((item) => (
                    <div key={item.query} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-fg">{item.query}</span>
                      <span className="shrink-0 text-muted">{n(item.searches)} misses</span>
                    </div>
                  )) : (
                    <p className="text-sm text-muted">No zero-result searches in this period.</p>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-xl bg-elevated p-5 shadow-[var(--shadow-border)]">
              <div className="flex items-center gap-2">
                <TrendingUp className="size-4 text-muted" />
                <p className="text-xs font-medium tracking-widest text-subtle uppercase">Category performance</p>
              </div>
              <h2 className="mt-1 font-display text-2xl text-fg">Top categories by action</h2>
              <div className="mt-4 space-y-3">
                {data.topCategories.length ? data.topCategories.map((item) => (
                  <div key={item.category} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate capitalize text-fg">{item.category.replaceAll("-", " ")}</span>
                    <span className="shrink-0 text-muted">
                      {n(item.downloads)} ↓ · {n(item.favorites)} ♥ · {n(item.shares)} ↗
                    </span>
                  </div>
                )) : (
                  <p className="text-sm text-muted">Category actions will appear after downloads, favorites, or shares.</p>
                )}
              </div>
            </section>
          </div>

          <p className="text-xs leading-relaxed text-subtle">
            Raw IP addresses are not stored, and browsers with Do Not Track enabled are excluded.
          </p>
        </>
      ) : null}
    </div>
  );
}
