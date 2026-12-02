# Mr Wallpaper — Phase 3 implementation report

- **Branch:** `phase-3-cleanup`, based on `main` at `aba6201`
- **Status:** not merged and not deployed
- **Audit:** [phase-3-audit.md](./phase-3-audit.md)

Approved scope: R1–R7, S1–S5, and the rewarded-ad part of R8 (website ads kept). S6, live wallpapers, was kept. The Track Link removal was added mid-way.

---

## 1. Before and after (measured)

| | Before (`main`) | After (`phase-3-cleanup`) | Change |
|---|---|---|---|
| Main script, loaded on every page | 457,555 B raw / 147,662 B gzip | 423,258 B / 136,591 B | **−34.3 KB raw (−7.5%) / −11.1 KB gzip (−7.5%)** |
| All client JavaScript | 1,271,520 B / 364,672 B gzip, 102 files | 1,225,169 B / 351,985 B gzip, 95 files | −46 KB raw / −12.7 KB gzip, 7 fewer files |
| CSS | 103,036 B / 16,699 B gzip | 95,186 B / 15,773 B gzip | −7.9 KB raw |
| npm dependencies | 52 runtime + 19 dev | 18 runtime + 17 dev | **−36 packages** (91 including their sub-dependencies) |
| Code lines (`src/` + `scripts/`, `.ts/.tsx/.mjs`) | 39,686 | 29,675 | −10,011 |
| `src/` only | — | — | +369 / −6,559 lines |
| `public/` | 18.8 MB | 9.1 MB | −9.7 MB |
| Files tracked in git | 783 | 333 | −450, mostly Grok screenshots, skills and template files |

All sizes come from `npm run vercel-build` output. The whole branch diff against `main` is 495 files changed, +737 and −36,294 lines.

**Not measured**
- **Core Web Vitals, Lighthouse, and real Neon compute or query time.** Database savings below are counted from the code, not observed in production.
- **The Vercel preview.** Only `main` deploys, so there is no preview for this branch.

---

## 2. What was removed or simplified

### R1, R2 — Creator Studio
- **Removed:**
  - The three Studio pages: `/studio/index`, `/studio/submit` and `/studio/apply`
  - `server/enhance.ts`
  - Every Studio server function, which were still live endpoints, including `uploadStudioPlate`
  - The Studio-only types and helpers
- **Kept:**
  - Old `/studio` links still redirect to `/submit`. A new `/studio/*` catch-all covers the child URLs, which would otherwise have become 404s.
  - `/api/studio-original`, because the live `/submit` page uses it.
  - `notify()`, moved to `server/notify.ts`.
- The house-ad creative that linked to `/studio` now points to `/submit`.

### Dead server endpoints found along the way
No page called these, but each was still callable:
- `claimOpsAccess`: the one-time admin claim
- `connectSupabaseStorage`
- `listOpsCreators` and `reviewOpsCreator`
- `getPublicSeo`
- `deleteAccountData`: wiped a signed-in user's data with no confirmation step. Account deletion still works through Better Auth's email-confirmed flow, which is unchanged.

### R3, R4 — Unused components and Supabase
- **Removed:** `rewarded-ad`, `pwa-install-prompt` (a duplicate of `install-app-prompt`), `home-library-showcase`, `creator-card`, `server/wotd.ts`, `lib/trending.ts`, `supabase.active.ts` and `@supabase/supabase-js`.
- **Kept:** `ad-slot.tsx`, so website ads can come back.

### R5 — 36 npm packages
- **Radix UI (22):** accordion, alert-dialog, avatar, checkbox, collapsible, dialog, dropdown-menu, label, popover, progress, radio-group, scroll-area, select, separator, slider, slot, switch, tabs, toggle, toggle-group, tooltip, plus `@hookform/resolvers`
- **Other runtime packages:** `react-hook-form`, `@tanstack/react-query`, `@tanstack/react-table`, `cmdk`, `react-day-picker`, `react-resizable-panels`, `sonner`, `tw-animate-css`, `vaul`, `zustand`, `@supabase/supabase-js`
- **Tooling:** `@tanstack/router-plugin` (`react-start` brings its own), `eslint-plugin-prettier`, `lightningcss`

Before removal, I checked each package against every source, script, config and CSS file.

### R6 — Demo files
- **Removed:** 69 demo JPGs and SVGs from `public/wallpapers`.
- **Kept:**
  - `thumbs/`
  - The 17 full-size images used by the category-cover fallback
  - The four `*-live.jpg` / `*-live.mp4` files. Two removed wallpapers in the production database still point at them, and the admin wallpaper list shows removed items, so deleting them would have broken those thumbnails. Browser testing caught this.

### R7 — Grok App Builder leftovers
- **Template code:** `lib/multiplayer`, `lib/app-data` (and its test), `lib/og`, `lib/og-preview`, the unmounted preview-host bridge, and `server/virtual-grok-og-identity.d.ts`.
- **Template tooling:**
  - `.grok/` (skills, references, brand pipeline, and an `app-env.json` with no `VITE_` keys), `AGENTS.md`, `startup.sh`, `public/__grok/`
  - 20 Grok-only script files and their tests: grok-pwa, brand-check, write-atomic, browser-smoke/guard/verdict, preview, preview-thumbnail, check-auth-invariant, with-app-env and app-env-plugin
- **Grok session output committed to the repo:** `screenshots/` (203 files, 38 MB) and `artifacts/` (16 files).
- **Build:** npm scripts now call `vite` directly. The wrapper added nothing, because `app-env.json` had no `VITE_` keys. `vite.config.ts` no longer loads the dev-only app-env plugin.
- **Kept, because they're part of sign-in:** the Grok sign-in broker (`auth.grok.me`), gate-identity sessions, and the dev-only `/auth/popup` plugin.

### S1 — Pairs and collections
- **Behaviour change:** `/pair/*` and `/collection/*` now 301-redirect to `/wallpapers`. They had been showing auto-generated "suggested duos", not only curated pairs.
- **Removed:**
  - The "Matching set" section on wallpaper pages
  - The collections list on the public home page
  - Collection admin in Settings
  - `pair-card`, `lib/duos`, and every pair, duo and collection query
  - `notifyCollectionDrop`
  - Pair and collection URLs from the sitemap
- **Server work removed:**
  - The duo calculation on every `/app` home-feed load. It was computed but never displayed.
  - The daily "pair" notification insert per signed-in user.
  - The pair lookup and the collection part of the similarity query on every uncached wallpaper page. The collections table is empty, so similar-wallpaper results are unchanged.
  - The sitemap's collections, pairs and `creator_profiles` queries. Creators were never even written into the sitemap.

### S2, S3 — Premium and rewarded-ad downloads (R8 rewarded part)
- **Downloads:** no premium, `needs_premium`, `needs_ad` or `adSessionId` branches. Rows are still written with `download_type 'free'`, `is_premium_user false` and `authorization_id null`. The guest daily limit is unchanged.
- **Removed endpoints:** `createAdSession`, `getPremiumStatus` and `activatePreviewPremium`.
- **Download sheet:** the ad-session state, the premium/ad branches and two unused props are gone.
- **Admin settings removed:** the free-download-mode switch, the rewarded downloads toggle and flag, rewarded eCPM, and the per-network rewarded unit.
- **Kept for future website ads:** the ads on/off switch, AdSense slots, ad networks (banner, feed, anchor), display eCPM, house ads and `ad-slot`.
- **Correction to the audit:** premium checks never queried the database (`isPremiumUser` already returned `false`). S2 is a simplification only, with no query saving.

### S4 — Browser push
- `server/notify.ts` now holds every in-app notification writer: system, taste and Wallpaper of the Day. It writes the same rows with the same dedupe keys.
- **Removed:**
  - `web-push-delivery.ts`: VAPID, payload encryption and sending
  - `web-push-api.ts`: 5 endpoints
  - The "Device notifications" card
  - Push cleanup on sign-out and account deletion
  - The service worker's `push` and `notificationclick` handlers
- **Kept:** the in-app notification list, mark-all-read, and the notifications on/off preference.

### S5 — Text loaded only where it's used
- The legal page text (`src/lib/legal-pages.ts`) and the category editorial copy are now loaded by their route's data loader instead of shipping in the main script.
- The loaders run on the server first, so the text is still in the server-rendered HTML and meta descriptions. Both were checked in the HTML.

### Track Link (campaign-link tracking), added mid-way
There was no separate page or menu entry. The feature lived inside Admin → Analytics, and you confirmed this was the feature you meant.
- **Removed:**
  - The browser `campaign_visit` event, which wrote a database row for every visit arriving with `utm_source`
  - The event from the server's allowed list
  - The "Tracked link clicks" and "Campaign visitors" cards
  - The clicks chart toggle, "Tracked link performance", "Tracked sources" and "Campaign devices"
  - Three admin analytics queries per page load
- **Kept:**
  - The `/wallio` short link, which redirects with UTM tags that GA4 reads natively
  - GA4 and Vercel Analytics
  - `page_view`, search, download, favourite and share tracking
  - The UTM attribution attached to those events
- **Database:** there are no dedicated tables. The 179 historical `campaign_visit` rows (1–5 October) remain in `analytics_events`.

---

## 3. Database query changes (counted from the code, not measured)

| Path | Before | After |
|---|---|---|
| Uncached wallpaper page | Pair lookup (with duo suggestion), plus a similarity query with two collection CTEs | No pair lookup; similarity query without the collection CTEs. The old query was the slowest one observed, at about 96 ms. |
| `/app` home feed | Collections query plus the duo pass, and a daily pair-notification insert per signed-in user | None of these |
| Sitemap rebuild | Collections, pairs and `creator_profiles` queries | Removed: 3 fewer queries |
| Each notification fan-out | Up to 3 push queries per user: flag, preference, subscriptions | 0 |
| Admin Analytics page | 9 queries | 6 queries |
| A visit with UTM tags | 1 insert into `analytics_events` | 0 |
| Download | No change | No change |

Nothing in the database was modified: no tables, columns, rows or migrations.

---

## 4. Verification

| Check | Result |
|---|---|
| `npm run typecheck` | Pass, 0 errors |
| `npm run test:unit` (all `src/**/*.test.ts`) | 50 of 50 pass. The 10 app-data template tests were removed in R7. |
| `npm test` (script tests too) | 24 of 25. The one failure existed before; see §5. |
| ESLint | 7 errors and 17 warnings, down from 13 and 17. All remaining issues were there before. |
| `npm run vercel-build` | Pass |
| Browser test on the local dev server | **70 of 70 checks pass**, see below |

**What the browser test covered**
- **Pages:** 18 public and app pages on desktop (1440×900) and iPhone 13, each checked for HTTP status, visible content and console errors.
- **Layout:** no horizontal overflow on mobile.
- **Navigation:** Explore from `/pfps` goes to `/app/explore`.
- **Downloads:** guest downloads of a wallpaper, a PFP and a banner, and a signed-in download.
- **Accounts:** email sign-up, profile, notifications, favourites, downloads, submit and taste pages, then sign-out.
- **Admin:** an admin account loaded all 9 admin pages: dashboard, analytics, settings, catalogue, submissions, add wallpaper, bulk upload, accounts and reports.
- **Redirects:** checked with curl. `/pair/*` and `/collection/*` → 301 to `/wallpapers`; `/studio`, `/studio/submit` and `/studio/apply` → `/submit`; `/wallio` → `/app?utm_…`.
- **SEO:** `sitemap.xml` and `robots.txt` load, the sitemap has no pair or collection URLs, and the legal and category text plus meta descriptions are in the server HTML.

**Excluded as unrelated to Phase 3**
- Google's tag script is blocked by this sandbox's network.
- `/_vercel/insights/script.js` only exists on Vercel.
- A React dev-mode warning about `defer="true"` on that script, from `__root.tsx`, which this branch doesn't touch.

**Limits of the test**
- It ran against a fresh local database with test content. Production data was not used.
- Signing in with Google couldn't be tested here. Email/password sign-up, sign-in and sign-out were tested.
- To get a fresh local database running, I patched three demo-seed migrations in a throwaway copy of the branch. Those patches were not committed; see §5.

---

## 5. Remaining issues and technical debt

1. **Merging deploys straight to production.** `vercel.json` only deploys `main`, so this branch has no preview. Consider enabling previews for this branch, or check the site right after merging: downloads, Google sign-in, submit, and Admin → Submissions and Settings.
2. **Local development on a fresh database was already broken on `main`.** Seed migrations `0014_trending`, `0018_device` and `0100_clean_imported_wallpaper_metadata` hit foreign-key errors on demo rows that no longer exist. Fixing that means editing migrations, which needs your approval. Production isn't affected, because those migrations already ran there.
3. **A test that failed before this branch** (`migration-plan.test.mjs`): "the auth schema ships outside the globbed directory" checks a Grok template rule that this site has always broken. It isn't run in CI. I'd delete or rewrite it.
4. **Old lint errors:** 7 errors (`prefer-const`, `no-useless-escape`, an empty catch) and 17 warnings, all of which were there before this branch.
5. **Data and tables nothing uses any more** (left in place as instructed):
   - **Tables:** `collections`, `collection_wallpapers`, `wallpaper_pairs`, `push_subscriptions`, `subscriptions`, `download_authorizations`, `ad_impressions`, `search_events`, `creator_profiles`, `reports` (empty)
   - **`app_settings` keys:** `web_push_vapid`, `free_download_mode`, `rewarded_downloads_enabled`, `ads_rewarded_ecpm`
   - **`analytics_events`:** 179 `campaign_visit` rows
6. **Sign-in — correction to the earlier version of this report.** Production sign-in does **not** depend on any Grok service. This was checked read-only:
   - **Production `account` rows:** 64 `google` and 8 `credential` (email/password). There are 0 `grok-google`, `grok-x` or `grok-gate` accounts.
   - **Production Vercel environment (names only):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `VITE_GOOGLE_AUTH_ENABLED` are set. No `GROK_AUTH_*`, `VITE_GROK_AUTH_ENABLED`, `GROK_PREVIEW_CLIENT_SECRET` or `GROK_PROJECT_ID`.
   - **So Google sign-in** goes directly to Google, using your own Google OAuth app through Better Auth's built-in Google provider (callback `/api/auth/callback/google`).
   - **What remains is inactive Grok App Builder code** in `src/lib/auth/`, left untouched because sign-in was not to be changed:
     - the "auth broker" client for `auth.grok.me`, the shared Google/X sign-in service Grok App Builder provides to its apps
     - "gate" identity sessions (`gate.grok.me`), used when an app runs inside Grok's hosting
     - the dev-only `/auth/popup` helper

     None of these can switch on without those environment variables. X sign-in only worked through the broker, so X sign-in isn't available in production; the login page only shows the X button when `VITE_GROK_AUTH_ENABLED` is `true`.
   - **This also changes the earlier `better-auth` 1.7 advice.** The 1.7 breaking change affects the broker's generic-OAuth plugin, which production doesn't use. The upgrade still needs code changes in `src/lib/auth/`, but its risk to Google sign-in is much lower than I first said.
7. **Neon compute** was awake about 70% of the time, and the cause isn't confirmed. Earlier estimate: about 130 CU-hours a month at this rate, against the Free plan's 100 CU-hours. Phase 3 removes per-request queries, but the main cost is wake-ups, so watch the Neon usage page after merging.
8. **A second Neon project** (`mrwallpaper`, in your other organization) has been idle since 12 October.
9. **Small leftovers:**
   - The Settings page still says "Studio files stay in the app database".
   - Download history still labels old "premium" and "rewarded" rows, on purpose.
   - A few unused helper exports remain, in `utils`, `device`, `ads.ecpmToMicros` and the `supabase` stub.
   - Demo content scripts remain: `generate-wallpapers`, `generate-tablet-wallpapers` and `repair-faint-plates`.

## 6. Possible next steps

- Fix the demo-seed migrations so local development works on a fresh database (needs your approval to edit migrations).
- Drop the unused tables and settings keys listed above, once you're comfortable. That would be one migration, after a backup.
- Delete the Grok-only migration test, and fix the 7 old lint errors.
- Find what wakes Neon, using Vercel request logs on a paid plan or a short temporary log line.
- Remove the inactive Grok sign-in code (broker, gate and popup) in a separate, auth-only PR, then do the `better-auth` 1.7 upgrade.
