# Wallio Social Automation — Implementation Plan

Status: design baseline only. No production code, database changes, credentials, or deployments have been made.

## Confirmed product decisions

- Brand/account: Wallio on Threads and X.
- Initial volume: 8 posts per platform per day (16 combined).
- Publishing: automatic after a post is accepted into the queue.
- Website links on X: maximum one per day.
- AI generation: use the user's Claude Pro subscription only; no Anthropic API key or API spend.
- Infrastructure: existing Mr Wallpaper Vercel + Neon project.
- Production changes: require explicit user approval before merge, migration, credential changes, or deployment.

## Verified repository baseline

Repository: `lelouchsage96-cyber/mrwallpaper`

- Default branch: `main`; inspected head at planning time: `8673b073f6da42ae7c2e19cae8e4445c4ab986de`.
- App uses TanStack Start + Vite with Nitro's Vercel preset.
- Server routes use TanStack file routes and Web `Request`/`Response` handlers.
- `src/lib/db.ts` exports server-only `getSql()` / `getLiveSql()`; runtime Neon connections are rewritten to the transaction pooler.
- SQL migrations live in `migrations/*.sql`; `scripts/migrate.mjs` applies them transactionally.
- Existing auth helpers include `requireUserId`; admin authorization is based on the `profiles` table.
- `vercel.json` currently has no cron configuration.
- The initial inspection found no existing Threads/X publishing implementation.
- `package.json` does not currently include the Model Context Protocol SDK.

## Key constraint: Claude Pro is not an Anthropic API key

The Vercel backend must not attempt to call Anthropic using a Claude Pro subscription. That is unsupported and would require separate API billing.

Instead, use Claude Cowork scheduled tasks (included on eligible paid Claude plans) plus a private remote MCP connector hosted by this application:

1. Claude Cowork creates a batch of platform-specific posts.
2. Claude calls a narrowly scoped remote MCP tool to submit the batch to the Wallio queue.
3. The application validates and stores the posts in Neon.
4. The scheduler publishes due posts through the official Threads and X APIs.
5. Publishing outcomes are recorded in Neon.

This permits unattended generation using the user's Pro plan, subject to Cowork usage limits, without Anthropic API charges. It does not make Pro usage unlimited.

## Proposed architecture

### A. Remote MCP connector

Expose a public HTTPS Streamable HTTP MCP endpoint, for example `/api/mcp/wallio`.

Only expose:
- `enqueue_wallio_posts`: validate and enqueue a bounded batch of text posts for the configured Wallio accounts.
- `get_wallio_queue_status`: return counts and the next scheduled slots; never return tokens.

Do not expose publish, delete, token-read, arbitrary SQL, or settings-write tools.

Authenticate Claude's connector with a dedicated high-entropy bearer secret stored as a Vercel environment variable and configured as a request header in Claude's custom connector. Compare secrets safely, rate-limit requests, enforce a small request body limit, and never log credentials. Store only a hash if the key is persisted in the database. A later OAuth-based connector can replace this if needed.

Claude Pro setup: Customize → Connectors → Add custom connector → provide the deployed MCP URL → configure the bearer header. Then enable this connector for the scheduled Cowork content task and allow only the two queue tools.

### B. Queue and publishing tables

Proposed migration (do not apply until separately approved):
- `social_accounts`: platform, account label, encrypted access/refresh tokens, token expiry, status, and timestamps.
- `social_posts`: platform, body, canonical content hash, scheduled time, status, optional source batch, provider post ID, attempt count, and timestamps.
- `social_publish_events`: append-only attempt/result/error metadata with secrets and raw token data excluded.
- `social_automation_settings`: per-platform enabled flag, daily cap, timezone, link cap, and emergency pause.

Use constraints and indexes for idempotency, due-post lookup, per-platform daily caps, and safe queue claims. Avoid storing raw access tokens. Encrypt tokens at rest with AES-GCM using a dedicated Vercel secret; implement token rotation and expiry handling.

### C. Scheduler and publisher

- Prefer a Vercel Cron route only after confirming the connected Vercel plan supports the required frequency.
- If the current Vercel plan does not support a sufficiently frequent schedule, evaluate GitHub Actions as a lightweight trigger. Do not add another paid scheduler.
- Claim posts transactionally with row locking / `SKIP LOCKED` so concurrent invocations cannot publish the same row.
- Start with one post per platform per slot and spread 8 daily slots across the user's `Asia/Kathmandu` timezone.
- Respect platform rate limits and retry-after responses.
- Do not blindly retry timeouts after an external create request. Mark ambiguous outcomes as `unknown` and reconcile before retrying to avoid duplicates.
- Stop sending immediately when the global or per-platform pause is enabled.

### D. Official platform adapters

Threads:
- Use the official Threads API and the account's authorized publishing scopes.
- Complete OAuth and token refresh; store tokens encrypted.
- Publish text-only posts in the first release.

X:
- Use the official X API create-post endpoint with user authorization.
- Verify developer access, write permissions, and current billing before activation.
- X API charges are separate from Claude Pro and may apply per post or request under the selected X plan. Do not activate or incur charges without user confirmation.
- Keep URL-bearing posts to at most one per day, including retries and edits.

### E. Content quality and safety

Validate every submitted batch:
- 8 posts/day/platform at launch; hard daily cap.
- Platform-specific character limits.
- No duplicate normalized text or near-duplicate content within a configurable window.
- No fabricated news, fake engagement, follow/unfollow automation, spam, or repetitive engagement bait.
- No more than one X post containing a URL per Nepal calendar day.
- Add UTM-tagged Mr Wallpaper links only when useful and allowed by the daily link cap.
- Keep the content engine text-only initially; no scraping/downloading other creators' images.
- Use a rolling content mix (motivation, relatable observations, wallpaper/aesthetic culture, questions, occasional site promotion).

## Rollout plan

### Phase 0 — completed
- Read-only repository inspection and architecture design.
- This document records the design; it changes no runtime behavior.

### Phase 1 — build isolated foundation (next)
- Add the MCP endpoint and input validation on a feature branch.
- Add queue schema and unit tests on the feature branch only.
- Add a dry-run queue status / enqueue test; no external publishing.
- Open a draft PR. Do not merge or deploy.

### Phase 2 — platform authorization
- User creates/configures Meta Threads and X developer apps.
- Complete OAuth for both accounts.
- Confirm current X API plan and any charges.
- Add secrets only through Vercel environment settings; never through GitHub source or chat.

### Phase 3 — publisher
- Add official Threads and X adapters, encrypted token storage, scheduler, idempotency, rate-limit handling, logs, and emergency pause.
- Start with dry-run mode.

### Phase 4 — controlled launch
- User approves migration and deployment.
- Verify one test post on each platform.
- Enable 2 posts/platform/day for initial observation, then raise to 8 if successful.
- Monitor failures, duplicates, daily caps, and actual platform charges.

## Required environment variables (names only; values must be entered by the user)

- `WALLIO_MCP_API_KEY`
- `SOCIAL_TOKEN_ENCRYPTION_KEY`
- Platform OAuth client IDs/secrets for Threads and X, if OAuth is implemented in-app.
- No `ANTHROPIC_API_KEY` is required or expected.

## Open prerequisites

1. Confirm the Vercel project plan and available cron frequency.
2. Confirm the X developer product/billing required for post creation.
3. User completes the official OAuth flows for Threads and X.
4. User adds generated secrets directly in Vercel.

## Non-goals for first release

- Auto-following, auto-liking, auto-replying, or mass engagement.
- Automated scraping of Pinterest or other creators' copyrighted images.
- Media uploads, video, threads/replies, quote-posts, or analytics optimization.
- Any production migration, deployment, or account publishing before explicit approval.
