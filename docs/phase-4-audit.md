# Mr Wallpaper — Phase 4 audit: technical cleanup and reliability

Audit only: nothing in the app, database or settings has changed. Each proposed change below waits for approval.

- **Branch:** `phase-4-reliability`, from `main` at `3562cce` (Phase 3 merged)
- **Date:** 2 December 2026

**How this was checked**
- **Code:** read-only inspection of the repo.
- **Production database:** read-only `SELECT` queries against Neon project `mr-wallpapers`.
- **Neon usage:** read through the Neon API.
- **`better-auth` upgrade:** a trial install of 1.7.29 in a throwaway copy, since deleted.

---

## Summary: what matters most

| # | Finding | Severity |
|---|---|---|
| 5a | **Neon compute will likely run out this month.** About 6.65 CU-hours have been used in 37 hours, which projects to **about 132 CU-hours a month** (estimate). On the Free plan, running out **suspends the database until 1 January**, which would take the site down. | **High** |
| 3a | **Migrations are not applied by deploys.** Vercel runs `npm run vercel-build`, which has no migrate step. `scripts/migrate.mjs` claims otherwise. All 39 migrations are applied in production, but by hand, and that process isn't documented. | Medium |
| 3b | **A fresh database cannot be created from the repo.** 3 seed and data-fix migrations fail on an empty database, so local development is broken. | Medium |
| 1 | **About 1,100 lines of inactive Grok sign-in code** still sit in the sign-in path. | Medium (maintenance and security surface) |
| 4 | **`better-auth` is stuck on 1.6.** The 1.7 blockers are entirely in that Grok code. | Low–medium (3 low/critical advisories, none exploitable in this app's configuration) |
| 2 | **10 unused tables, some still wired into code** (joins, account deletion, admin counts). | Low |

---

## 1. Inactive Grok integration and sign-in code

**Production doesn't use any of it.**
- **Accounts:** 64 `google` and 8 `credential` accounts, and 0 Grok accounts.
- **Settings:** no Grok environment variables are set.
- **Sessions:** every live session is a regular browser: 2 Android, 2 desktop, 1 iOS.

| Item | Where | What it does | Active in production? |
|---|---|---|---|
| Grok auth-broker OAuth (`genericOAuth`, providers `grok-google` and `grok-x`) | `src/lib/auth/server.ts` (lines 43–46, 78–115, 136); `providers.ts`; `preview.ts` | Sign-in through `auth.grok.me` | No. It needs `GROK_AUTH_CLIENT_*` or `GROK_PREVIEW_CLIENT_SECRET`. |
| Broker sign-in in the browser | `src/lib/auth/client.ts` (`genericOAuthClient`, `signIn()`, popup helpers, `inLivePreview`) | The X and Grok-Google buttons, popup sign-in | No. The buttons only show when `VITE_GROK_AUTH_ENABLED=true` (`src/routes/login.tsx:97,124–132`). |
| Popup sign-in route | `src/lib/auth/popup.server.ts` (178 lines) and the `authPopupPlugin` in `vite.config.ts` | `/auth/popup`, dev server only | No. It is dev-only and calls the broker. |
| Grok "gate" identity | `src/lib/auth/gate-identity.server.ts` (178), `gate-session.server.ts` (284), `gate-identity.test.ts` (326) | Signs in Grok-hosted viewers from an `x-grok-identity` header | No. It needs `GROK_PROJECT_ID`. The plugin is still registered (`server.ts:192`), and `verify.server.ts:64–78` still looks for the header. |
| Bearer-token sessions | `bearer()` plugin (`server.ts:195`), `getBearerToken` (16 references in 7 files), `scripts/sign-out-plan.mjs` | Cookie-less sessions for Grok's sandbox iframe | No. The token is only set on `*.grok-sandbox.com`. |
| Grok preview trusted origins and secret | `server.ts:25–32, 53–76` | Lets `*.grok-sandbox.com` sign in | No. `BETTER_AUTH_URL` is set, so this branch isn't used. |
| Unused gate components | `src/lib/auth/gates.tsx` (89 lines) | `SignedIn`, `SignedOut`, `UserButton` | Imported nowhere |

**Keep:** `isolation.server.ts`. It's a general Fetch-Metadata defence against cross-site requests, not Grok-specific.

**Small side effect today:** any request carrying an `x-grok-identity` header forces a Better Auth session lookup (`verify.server.ts`), even without a cookie.

**Removal is about 1,100 lines.** It changes nothing for production users. Do it as its own sign-in-only PR, then test Google and email sign-in, sign-out and account deletion.

## 2. Unused database tables and their dependencies

| Table | Rows | Still referenced in code | Must change before dropping |
|---|---|---|---|
| `collections`, `collection_wallpapers` | 0, 0 | Account deletion only (no) | — |
| `wallpaper_pairs` | 0 | No | — |
| `push_subscriptions` | 0 | Account deletion | Remove from `account-cleanup.server.ts` |
| `subscriptions` | 0 | Admin overview `premiumSubs` (`ops.ts:187`), users list (`ops.ts:935`), account deletion | Remove those queries and the type fields |
| `download_authorizations` | 0 | Account deletion | Remove from account deletion |
| `search_events` | 0 | Account deletion | Remove from account deletion |
| `creator_profiles` | 0 | **Left-joined on wallpaper detail queries** (`queries.ts:244, 596`), account deletion | Remove the joins and the `creator_name` / `creator_slug` fields |
| `wallpaper_views` | 1,330 (no writes since 21 Nov) | Account deletion only | Remove from account deletion; optionally export the rows first |

**Keep:**
- `ad_impressions`, for future website ads.
- `reports`, which backs the "Report" feature.
- `ai_generation_events`, which caps AI SEO generation.
- The Better Auth tables (`user`, `session`, `account`, `verification`).

**Foreign keys:** `download_authorizations`, `wallpaper_views` and `wallpaper_pairs` → `wallpapers`, and `collection_wallpapers` → `collections` and `wallpapers`. Dropping the child tables first is safe. No views, triggers or functions depend on them.

**Required order:**
1. Ship code that no longer reads or writes these tables.
2. Take a Neon backup branch.
3. Apply one drop migration by hand (see 3a).

If step 1 is skipped, **account deletion would break**, because it runs `delete from` on 14 tables (`src/lib/auth/account-cleanup.server.ts:30–45`).

**Also unused in `app_settings`:** `web_push_vapid`, `free_download_mode`, `rewarded_downloads_enabled`, `ads_rewarded_ecpm`, and stale keys inside `feature_flags`.

**Never called:** `prune_old_analytics_events()` (migration 0106) exists, but nothing calls it, so `analytics_events` grows without limit. It's 6 MB today; the storage limit is 1 GB.

## 3. Fresh-database and local-development problems

- **3a. Production migrations are manual and undocumented.**
  - Vercel runs `npm run vercel-build`, which is `vite build && node scripts/patch-ssr-exports.mjs` with no migrate step.
  - `npm run build` does migrate, but Vercel doesn't use it.
  - `scripts/migrate.mjs`'s header says it "Runs during `npm run build` — on every Vercel deploy", which isn't true.
  - Production has all 39 files applied, the last recorded today, so someone or something ran them by hand.

  Risk: a future migration could be merged and never applied, or code could ship before its migration.
- **3b. A fresh database fails at three seed or data-fix migrations,** confirmed on `main` with the local PGLite database:
  - `0014_trending.sql` inserts demo `wallpaper_views` for demo wallpapers that no longer exist (FK error).
  - `0018_device.sql` inserts `wallpaper_tags` for tag IDs that don't exist (FK error).
  - `0100_clean_imported_wallpaper_metadata.sql` tags production-only wallpaper IDs (FK error).

  These files are already recorded as applied in production. Guarding their inserts (for example with `where exists`) changes nothing in production and fixes fresh databases.
- **3c. Even with those fixed, a fresh local database is empty.** `0099` removes the demo content, so there's nothing to browse locally. A small local-only seed, outside `migrations/`, would help.
- **3d. Housekeeping:**
  - `migrations/auth/0001_auth.sql` is an identical copy of `migrations/0001_auth.sql`.
  - The leftover Grok template test `migration-plan.test.mjs` fails because of that layout.
- **3e. Undocumented setup:**
  - No `README`.
  - No `.nvmrc` or `engines` field, although CI uses Node 24.
  - The local admin setup (`OPS_ADMIN_EMAIL` plus the claim button in `src/lib/server/ops-claim.ts`) isn't written down anywhere.
- **3f. Nothing in CI applies the migrations to a fresh database,** so 3b went unnoticed.

## 4. `better-auth`: current version and a safe upgrade path

- **Installed:** 1.6.35 (`"better-auth": "~1.6.30"`), the last 1.6 release.
- **Latest stable:** 1.7.29 (`latest`). 1.8 is still beta.
- **Advisories:** 3 open, all fixed in 1.7.x.
  - **"Device login approval" (critical):** affects only the device-authorization plugin, which this app doesn't use.
  - **Rate-limit races (2, low).**
- **Trial install of 1.7.29** (throwaway copy):
  - The type check gave exactly 3 errors:
    - `genericOAuthClient` is gone (`client.ts`)
    - `signInWithOAuth2` is gone (`popup.server.ts`)
    - a follow-on typing error in `profile.tsx`
  - After removing just the Grok broker client and the popup, the only error left is in the broker `signIn()` (`authClient.signIn.oauth2`).
  - **Every 1.7 breaking change found here sits in the inactive Grok code.**
- **Database schema:** the auth tables 1.6.35 and 1.7.29 expect are **identical** for this configuration, so no migration is needed.
- **Google sign-in:** uses the built-in `socialProviders.google` with callback `/api/auth/callback/google`, which is unchanged in 1.7.
- **Still to check during the upgrade:**
  - `gate-session.server.ts` uses lower-level `better-auth` APIs; it goes away with item 1.
  - The `bearer()` plugin's behaviour.
  - The cookie-cache format, which may sign users out once after the upgrade. This is unconfirmed; test it.

**Safe path:**
1. Remove the Grok code (item 1).
2. Bump to `~1.7.29` in its own PR.
3. Test locally: email sign-up, sign-in, sign-out, reset, delete, and the Google redirect (using a dummy client, as in the PR #102 review).
4. Merge, then do a real Google sign-in right away.

## 5. Neon compute and data transfer

**Usage since 1 December** (Neon API, project `mr-wallpapers`, Free plan):

| Metric | So far (about 37.4 h) | Projected for the month | Free limit |
|---|---|---|---|
| Compute | 23,930 CU-seconds = **6.65 CU-hours** | **about 132 CU-hours** | 100 CU-hours (Neon's docs) |
| Active time | 93,356 s = **25.9 h (69% of elapsed)** | — | — |
| Average compute size | about 0.26 CU (almost always the 0.25 minimum) | — | — |
| Data transfer | 90.2 MB | about 1.8 GB | 5 GB |

All figures are estimates from the current rate. My own read-only audit queries today add a little.

**Conclusion:** the cost is **time awake, not query load.** Queries are fast (about 1 ms on average), and each wake keeps the database on for at least 5 minutes. Data transfer isn't a problem.

**Inefficiencies found:**

| # | Finding | Evidence | Expected effect of fixing |
|---|---|---|---|
| 5a | **Public pages are cached for only 1 hour at the edge** (`s-maxage=3600, stale-while-revalidate=86400`). With about 1,500 crawlable URLs (1,076 wallpapers plus categories, PFPs and banners), the edge keeps refreshing expired pages in the background, and each refresh wakes Neon. | `src/lib/cache-headers.ts`; all public routes | Probably the largest lever, but unmeasured. A 24h cache with refresh-on-publish should cut background wakes by about 24×. |
| 5b | **The 23 public `GET` server functions have no edge caching.** They're used for in-app navigation on the catalogue, categories, wallpapers and search. Only a per-instance in-memory cache (`cachedPublicRead`) helps, and it's lost on cold starts. | `api.ts:105`, `search-v2.ts:22`; no `Cache-Control` set by app code | Fewer wakes from real users browsing |
| 5c | `creator_profiles` (empty) is left-joined into wallpaper detail and card queries | `queries.ts:244, 596` | Small query saving |
| 5d | **Admin uploads read every wallpaper's title and keyword** for SEO-conflict checks | `pg_stat_statements`: 19,508 rows over 18 calls (about 1,080 rows each) | Less admin-time data transfer; uploads are rare |
| 5e | Every admin request runs `insert into profiles … on conflict` plus a role lookup | `ops.ts:102–134`; 59 inserts in 20 minutes | Minor |
| 5f | `analytics_events` is never pruned | Item 2 | Storage only |
| 5g | Usage dashboards are limited: Neon consumption history needs a paid plan, and Vercel logs on Hobby keep only 1 hour | — | The exact cause of each wake can't be pinned down without temporary logging |

**Neon settings (unchanged):** autoscaling 0.25–2 CU, and suspend after the default 5 minutes. The Free plan can't shorten that.

---

## Proposed Phase 4 plan (awaiting approval)

Each stage is its own PR, nothing is merged without your approval, and nothing is deployed directly.

| Stage | What | Risk | Production effect |
|---|---|---|---|
| **A (urgent)** | **Neon wake-ups:** longer edge cache for public pages (for example `s-maxage=86400, stale-while-revalidate=604800`) with refresh when content is published; `Cache-Control` on public `GET` server functions; drop the `creator_profiles` joins | Low–medium: new uploads could take longer to appear unless refresh-on-publish works | Fewer database wakes. The saving has to be measured after deploy. |
| B | **Remove the inactive Grok sign-in code** (about 1,100 lines) | Medium: sign-in code | None, if done right. Test sign-in fully. |
| C | **`better-auth` 1.7.29**, after B | Medium | Clears the 3 advisories |
| D | **Local development and migrations:** guard 0014/0018/0100 for fresh databases; drop the duplicate auth migration and the template test; add a local seed, a README, `.nvmrc` and a "fresh database" CI job; correct `migrate.mjs`; document how to apply migrations in production | Low: those migrations are already applied in production | None |
| E | **Drop unused tables:** code first (account deletion, `subscriptions` queries), then a Neon backup branch, then a drop migration applied by hand with your approval | Medium: irreversible without the backup | Less clutter, slightly smaller backups |
| F | **Small database items:** schedule `prune_old_analytics_events` (for example from an admin action, since there's no cron), and make the upload SEO check lighter | Low | Minor |

**Decisions needed:**
1. Approve, reorder or skip stages A–F.
2. **Stage A edge cache:** is a 24-hour delay for new wallpapers to appear on cached public pages acceptable as a fallback, if refresh-on-publish isn't possible on the Hobby plan?
3. **Stage E:** keep a CSV export of the 1,330 `wallpaper_views` rows before dropping it, or drop it outright?
4. **Neon plan:** if Stage A can't bring usage under 100 CU-hours, would you accept moving to Neon's paid Launch plan (pay-as-you-go; check current rates on Neon's pricing page) as a safety net, or should I keep everything on Free?
