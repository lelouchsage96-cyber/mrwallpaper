# Mr Wallpaper — Phase 3 audit: feature cleanup and simplification

Audit only. Nothing has been deleted or changed yet. Every removal below waits for approval.

- **Branch:** `phase-3-cleanup`, from `main` at `aba6201`
- **Date:** 2 December 2026

## How this was measured

| Source | What it gave |
|---|---|
| Static import graph of `src/` and `server/` | Files that nothing imports, and files reachable from no page |
| Production build with source maps | Size of the script every visitor downloads, and what is inside it |
| Neon project `mr-wallpapers` (read-only SQL) | Row counts, table sizes, scan counters, compute active time |
| `npm` dependency scan | Packages listed in `package.json` that no file imports |
| ESLint and TypeScript | A baseline, so later changes can be told apart from existing issues |

**Baseline**
- TypeScript: 0 errors.
- ESLint: 13 errors and 17 warnings, all pre-existing. Six are in `public/sw.js`; the rest are `prefer-const` and similar.
- Production build: passes.

**What could not be measured**
- **What wakes the database.** Vercel's free plan keeps only one hour of logs, and only console output, so request-level traffic couldn't be traced.
- **Core Web Vitals and Lighthouse scores.** These weren't run, because the sandbox can't open `vercel.app` in a browser.

Anything in this report marked *estimate* is not measured.

---

## 1. Features identified

| Feature | Where | Status | Evidence |
|---|---|---|---|
| Homepage and app home | `/`, `/app` | **A — Essential** | Main entry points |
| Wallpaper catalogue, categories, tags | `/wallpapers`, `/wallpapers/$slug` | **A** | 1,076 wallpapers live |
| Wallpaper detail and download | `/wallpaper/$id`, `download-sheet` | **A** | 209 downloads in the last 30 days |
| Search, with ranked search and typo fixing | `smart-search`, `search-v2` | **A** | 190 searches and 63 zero-result searches in 30 days |
| Explore | `/app/explore` | **A** | Main browsing page |
| PFPs | `/pfps`, `/pfp/$id` | **A** | 80 live PFPs |
| TikTok banners | `/banners`, `/banner/$id` | **A** | 12 live banners |
| Sign-in (email/password, Google, X) | `better-auth` | **A** | 71 users |
| Profile and settings | `/app/profile` | **A** | — |
| Wallpaper submission | `/submit` | **A** | 2 submissions, last on 4 November |
| Admin approval queue | `/ops/creators`, labelled "Submissions" | **A** | Approves the submissions above |
| Admin upload, bulk upload, R2 import, editing | `/ops/*` | **A** | Content management |
| SEO: sitemap, robots, metadata, redirects | `seo.ts`, `sitemap.xml`, `seo_redirects` | **A** | — |
| Google Analytics and Vercel Analytics | `__root.tsx` | **A** | — |
| First-party analytics and admin dashboard | `/api/analytics`, `/ops/analytics` | **B — Useful** | About 425 events in 30 days; already limited to sparse events |
| Favorites | `/app/favorites` | **B** | 57 favorites |
| Taste onboarding | `/app/taste`, `user_tastes` | **B** | 38 users chose tastes |
| In-app notifications | `/app/notifications` | **B** | 647 notifications for 55 users |
| Device preview on wallpaper pages | `device-preview.tsx` | **B** | Shows the wallpaper on a phone mock |
| Download history | `/app/downloads` | **B** | — |
| PWA install and update prompts | `install-app-prompt`, `app-update-prompt` | **B** | — |
| Ko-fi support links | `brand.support.kofi` | **B** | Current monetization |
| Legacy URL redirects (`/studio`, `/creators`, `/settings`, `/app/fresh`, …) | 11 small route files | **B** | Cheap, and they keep old links working |
| Creator Studio (`/studio/*`) | 4 routes, `server/studio.ts` | **D — Unnecessary** | Unreachable, see §2 |
| Web push notifications | `web-push-*` | **D or E** | 0 push subscribers |
| Wallpaper pairs ("duos") | `/pair/$slug`, `duos.ts` | **D or E** | 0 pairs, yet looked up on every wallpaper page |
| Collections | `/collection/$slug` | **D or E** | 0 collections, yet joined into every "similar wallpapers" query |
| Ads and rewarded ads | `ads.ts`, `ad-slot`, `rewarded-ad` | **D** | Ads switched off; 0 ad impressions ever recorded |
| Premium subscriptions | 22 files | **C — Redundant** | Switched off; 0 subscriptions; all 1,168 wallpapers are free |
| Reports (flagging wallpapers) | `/ops/reports` | **D?** | 0 reports ever kept |
| Live wallpapers | `live-photo.ts` | **C** | Hidden by migration 0013; 2 mp4 files remain |
| Supabase storage | `supabase.active.ts` | **D** | Paused; all media is on R2 (`cdn.mrwallpaper.org`) |
| Grok App Builder template code | `multiplayer/`, `app-data/`, `og-preview/`, preview bridge | **D** | Not imported by any page |

---

## 2. Recommended for removal

Each row lists its evidence and risk. The **Approve?** column is for you to fill in.

| # | What | Evidence it's unused | Risk | Approve? |
|---|---|---|---|---|
| R1 | **Creator Studio pages:** `/studio/index`, `/studio/submit`, `/studio/apply`, plus `server/enhance.ts` (~1,129 lines) | `studio.tsx` redirects every `/studio/*` URL to `/submit`, so these pages can never render. `creator_profiles` has 0 rows. | Low. Keep `studio.tsx` so old links still redirect. | |
| R2 | **Studio server functions** in `server/studio.ts`, all except `notify()`, which `ops.ts` uses (~650 lines), plus `/api/studio-original` | Only the dead pages above call them. **They're still live endpoints**, so this is security surface, including `uploadStudioPlate`. | Low. Removing them shrinks the attack surface. | |
| R3 | **Unused components:** `ad-slot`, `rewarded-ad`, `pwa-install-prompt` (a duplicate of `install-app-prompt`), `home-library-showcase`, `creator-card`. **Unused lib files:** `server/wotd.ts`, `lib/trending.ts` (~520 lines) | Nothing imports them. | Very low | |
| R4 | **Supabase:** `supabase.active.ts` and the `@supabase/supabase-js` package | Not imported. All 2,332 image assets are on `cdn.mrwallpaper.org`. | Low. Reconnecting would mean restoring it from git history. | |
| R5 | **29 unused npm packages** (§4) | None is imported anywhere. | Very low. Build time and lockfile only. | |
| R6 | **Demo images:** the full-size JPGs in `public/wallpapers` (~17 MB: 46 JPGs plus 39 demo SVGs). Keep `public/wallpapers/thumbs` (868 KB). | 0 live wallpapers use local files. The category-cover fallback (`media.ts`) still points at 16 thumbnails, so `thumbs/` stays. | Low. Deploy size only; visitors never download these. | |
| R7 | **Template leftovers:** `lib/multiplayer/` (579 lines), `lib/app-data/` (444 lines and its test), `lib/og-preview/chunk-*`, `lib/og/public-host.ts` | No page imports them. | **Your call.** These come from the Grok App Builder template. Remove them only if you no longer build this site in Grok; leave `preview-host-bridge` either way. | |
| R8 | **Ads code:** `ads.ts` and the ads settings in `/ops/settings`, `ad_impressions` reads (~200 lines plus the settings UI) | Ads are off (migration 0012), with 0 impressions ever. | Medium. Your brief lists "existing monetization" as essential. Ko-fi stays either way. **Remove only if you don't plan to bring ads back.** | |

**Not proposed for removal:**
- **Database tables.** Your brief forbids it. Unused tables are listed in §6 for a later, separate decision.
- **Legacy redirects.** They're cheap and keep old links and SEO working.

---

## 3. Recommended for simplification

| # | What | Today | Proposal | Benefit | Risk |
|---|---|---|---|---|---|
| S1 | **Pairs and collections lookups on wallpaper pages** | Each wallpaper page that misses the cache queries `wallpaper_pairs` (0 rows; 70,066 table scans so far). The "similar wallpapers" query joins `collection_wallpapers` (0 rows; 583,085 table scans). That similar query is the slowest seen, at about 96 ms. | Remove the pairs lookup and the collection part of the similarity query. Either keep the `/pair` and `/collection` pages (they'd 404 as they do now) or remove them too, along with their sitemap and nav entries. | Fewer and lighter queries per uncached wallpaper page; the saving per page is an *estimate*. | Low while both tables are empty. If you plan to use pairs or collections, say so and I'll keep them. |
| S2 | **Premium remnants** | Premium is off, but the download path and types still check for premium. For example, `isPremiumUser()` queries `subscriptions` during downloads. | Remove the premium checks and `needs_premium` branches; treat everything as free. Leave the table alone. | One less database query per download; simpler download code. | Low to medium: it touches the download flow, so downloads get tested end to end. |
| S3 | **Rewarded-download unlock** (`download_authorizations`, 0 rows ever) | Code paths for "watch an ad to unlock" | Remove along with S2 and R8. | Simpler downloads | Low |
| S4 | **Web push** (433 + 136 lines, VAPID) | 0 push subscribers. In-app notifications work without it. | Remove the browser-push sending and subscribing; keep in-app notifications. | Less code; no push work when you upload | Low. The notifications page keeps working. |
| S5 | **Text bundled into every page** | The legal terms and privacy policy (13 KB) and long category descriptions (13 KB) ship in the main script on every page. Only `/legal/*` and category pages use them. | Load them lazily on those routes only. | About **26 KB less JavaScript per visit** (measured raw size; roughly 8–9 KB compressed, an estimate). | Low. The text must still render on the server for SEO, which will be checked. |
| S6 | **Live wallpapers** | Hidden since migration 0013, but `live-photo.ts` is still in the download sheet | Keep, unless you never plan to show them again. | Small | — |

Things that look duplicated but aren't, so they're **not** proposed:
- **Two search functions.** `searchWallpapers` (plain browsing) and `searchWallpapersV2` (ranked search) are deliberately split.
- **Admin upload, bulk upload and R2 import.** These are three distinct workflows.

---

## 4. Unused dependencies

None of these is imported by any file in `src/`, `server/`, `scripts/` or the config files. Removing them doesn't change what visitors download, because the bundler already drops unimported code. It does shorten install and build time and remove security-advisory noise.

**Runtime (29):**
- **Radix UI (22):** `@radix-ui/react-accordion`, `alert-dialog`, `avatar`, `checkbox`, `collapsible`, `dialog`, `dropdown-menu`, `label`, `popover`, `progress`, `radio-group`, `scroll-area`, `select`, `separator`, `slider`, `slot`, `switch`, `tabs`, `toggle`, `toggle-group`, `tooltip`
- **Others:** `@hookform/resolvers`, `react-hook-form`, `@tanstack/react-query`, `@tanstack/react-table`, `cmdk`, `react-day-picker`, `react-resizable-panels`, `sonner`, `tw-animate-css`, `vaul`, `zustand`
- `@supabase/supabase-js`, with R4

**Probably safe, low value:**
- `@tanstack/router-plugin` isn't imported directly; `@tanstack/react-start` brings in its own copy.
- `eslint-plugin-prettier` isn't used by the ESLint config.
- `lightningcss` isn't imported anywhere.

I'd remove these too, but each gets a build check first.

**Not touched:**
- **`better-auth` 1.7:** see the earlier decision; it would break Google/X sign-in.
- **No blind updates.** Everything else is already current within its version ranges after PR #101.

---

## 5. Performance bottlenecks

| Area | Finding | Measured or estimate |
|---|---|---|
| **Main script** | `index-*.js` is **458 KB raw / 148 KB gzip** and loads on every page. Of that, React DOM is 174 KB, the TanStack router about 90 KB, `tailwind-merge` 26 KB and `seroval` 25 KB; all of these are needed. App code inside it includes the full UI text (17 KB), legal text (13 KB) and category descriptions (13 KB). | Measured, from source maps |
| **Admin script** | `ops-*.js` is 403 KB, mostly `recharts`. It loads only on `/ops`. | Measured; no visitor impact |
| **Total JavaScript** | 102 files, 1.27 MB raw / 365 KB gzip across the whole site. Visitors download only what their page needs. | Measured |
| **CSS** | One file, 103 KB raw / 17 KB gzip | Measured |
| **Third-party scripts** | Google tag (async) and Vercel Insights (deferred). Neither is a duplicate; both stay. | Observed |
| **Page caching** | Public pages are already edge-cached (`s-maxage=3600, stale-while-revalidate=86400`), and robots.txt blocks crawlers from search and filter URLs. | Observed. Already good. |
| **Images** | Served from R2 through `cdn.mrwallpaper.org`, with Vercel image optimization (WebP; 480, 1080 and 1440 widths). No problem found. | Observed |

---

## 6. Database (Neon) findings

The database is small: about **20 MB** across 33 tables, with 1,168 wallpapers.

**Compute.** The project has been active **83,136 seconds (about 23 hours)** since the usage period started on 1 December, roughly 70% of the elapsed time. Your recent traffic of about 7 downloads and 6 searches a day doesn't explain that. Likely causes, not confirmed for lack of logs:
- Crawlers hitting wallpaper pages that aren't in the edge cache yet. There are about 1,200 wallpaper pages plus tag and category pages, and each page stays cached for one hour.
- Each wake keeps Neon on for at least 5 minutes.
- *Estimate:* at the minimum compute size (0.25 CU), 23 hours is about 6 CU-hours in 1.4 days, which projects to roughly 130 CU-hours a month. That would be above the Free plan's 100 CU-hours. Please check the Neon console's usage page to confirm.

**Unused tables.** These are evidence only; deleting them needs your explicit approval:

| Table | Rows | Notes |
|---|---|---|
| `collections`, `collection_wallpapers` | 0, 0 | Still scanned on every similarity query (S1) |
| `wallpaper_pairs` | 0 | Still scanned on every wallpaper page (S1) |
| `push_subscriptions` | 0 | Web push (S4) |
| `subscriptions` | 0 | Premium (S2) |
| `download_authorizations` | 0 | Rewarded unlock (S3) |
| `ad_impressions` | 0 | Ads (R8) |
| `search_events` | 0 | Replaced by `analytics_events` |
| `creator_profiles` | 0 | Studio (R1) |
| `reports` | 0 | Flagging |

**Other notes**
- `wallpaper_views` gets about 7 inserts a day. That's fine.
- `analytics_events` is the largest table, at 6 MB and 11,753 rows. Consider a retention policy, such as deleting events older than 12 months. That would be a later decision; it isn't part of this phase.
- There's a second Neon project, `mrwallpaper`, in your other Neon organization. It has been idle since 12 October. If it's unused, delete it yourself in the Neon console; I won't touch it.

---

## 7. Files and routes affected, if everything is approved

**Deleted**
- `src/routes/studio/{index,submit,apply}.tsx`
- `src/routes/api/studio-original.ts`
- `src/lib/server/enhance.ts`
- `src/components/{ad-slot,rewarded-ad,pwa-install-prompt,home-library-showcase,creator-card}.tsx`
- `src/lib/server/{wotd,supabase.active}.ts`
- `src/lib/trending.ts`
- If R7 is approved: `src/lib/multiplayer/`, `src/lib/app-data/`, `src/lib/og-preview/`, `src/lib/og/public-host.ts`
- If R8 is approved: the ads modules
- If S4 is approved: `src/lib/server/web-push-*.ts`
- If S1 removes the pages: `src/routes/pair.$slug.tsx`, `src/routes/collection.$slug.tsx`, `src/lib/duos.ts`
- `public/wallpapers/*.jpg`; `thumbs/` is kept

**Edited**
- `src/lib/server/studio.ts`: keep only `notify()`
- `src/lib/server/queries.ts` and `api.ts`: pairs and collections lookups, premium checks
- `src/components/download-sheet.tsx`: premium and rewarded branches
- `src/routes/ops/settings.tsx`: ads and premium settings
- `src/routes/app/notifications.tsx` and `app/profile.tsx`: push toggle
- `src/routes/legal.$slug.tsx` and `wallpapers.$slug.tsx`: lazy-loaded text
- `src/routes/sitemap[.]xml.ts`: if pair and collection pages go
- `package.json` and `package-lock.json`

**Not touched**
- Database schema and data
- Migrations
- Sign-in configuration
- `public/__grok/`, `server/` and the PWA scripts

*Estimate:* roughly 4,000–5,500 lines removed if everything is approved. This will be measured afterwards.

---

## 8. Risks and expected benefits

| | Benefit | Risk and mitigation |
|---|---|---|
| Dead pages and endpoints (R1–R3) | Less code, and smaller attack surface: the studio upload endpoints go away | Very low. The import graph proves nothing uses them, and the build and type check will confirm. |
| Dependencies (R5) | Faster installs and builds, fewer advisories | Very low. Clean install, build and tests in CI. |
| Database query trimming (S1–S3) | Fewer queries per uncached wallpaper page and per download | Low. Downloads and wallpaper pages get tested end to end on the preview. |
| Lazy text (S5) | About 26 KB less JavaScript per visit (measured raw) | Low. The server-rendered HTML is checked to confirm the text is still there for SEO. |
| Web push (S4) | Less code | Low. In-app notifications stay. |
| Ads (R8) and template code (R7) | Less code | These are business and tooling decisions for you. |

**Testing plan after implementation**
1. ESLint, with no new errors over the baseline
2. TypeScript check and unit tests
3. Production build
4. Route checks on the Vercel preview: home, catalogue, category, wallpaper, download, PFP, banner, search, submit, admin approval, login, sitemap and robots
5. Bundle measured again with source maps
6. Query counts compared using Neon statistics

Per your brief, **nothing will be deployed**. I'll open a PR, and you decide when to merge.

---

## Decisions needed

1. Approve or skip each of **R1–R8** and **S1–S6**.
2. **S1:** remove the `/pair` and `/collection` pages too, or keep the pages and remove only the per-page lookups?
3. **R8:** remove the ads code, or keep it for a possible return of ads?
4. **R7:** do you still build this site in Grok App Builder?
