import { pendingMigrations } from "../../scripts/migration-plan.mjs";
import { isReadOnlyStatement, snapshotEligible } from "./catalog-snapshot-policy.ts";

/** Active database backend — R2 storage settings included. */
export type DbSource = "neon" | "pglite";

// An empty/whitespace DATABASE_URL (an easy misconfig in deploy UIs) must mean
// "unset" — otherwise production would silently run on the PGLite fallback.
const rawDatabaseUrl =
  typeof process !== "undefined" ? process.env.DATABASE_URL : undefined;

export function normalizeDatabaseUrl(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(
    /([?&]sslmode=)(prefer|require|verify-ca)(?=(&|$))/i,
    "$1verify-full",
  );
}

/**
 * Runtime connections must use Neon's transaction pooler. A serverless function
 * opens a fresh socket on every cold start, and a direct endpoint turns each one
 * into a separate Postgres backend — which keeps the compute awake longer and
 * burns Free-plan compute hours. The pooled host multiplexes them instead.
 *
 * Migrations still need the direct endpoint (see scripts/migrate.mjs); only the
 * request path is rewritten here.
 */
export function normalizeRuntimeDatabaseUrl(value: string | undefined): string | undefined {
  const normalized = normalizeDatabaseUrl(value);
  if (!normalized) return undefined;
  try {
    const url = new URL(normalized);
    const labels = url.hostname.split(".");
    if (
      url.hostname.endsWith(".neon.tech") &&
      labels[0]?.startsWith("ep-") &&
      !labels[0].endsWith("-pooler")
    ) {
      labels[0] = `${labels[0]}-pooler`;
      url.hostname = labels.join(".");
    }
    return url.toString();
  } catch {
    return normalized;
  }
}

const databaseUrl = normalizeRuntimeDatabaseUrl(rawDatabaseUrl);

/** `CATALOG_SNAPSHOT=off` sends every read to Neon again (kill switch). */
const snapshotDisabled = /^(off|0|false)$/i.test(
  (typeof process !== "undefined" ? process.env.CATALOG_SNAPSHOT : "")?.trim() ?? "",
);

/**
 * Active backend: real **Neon** when `DATABASE_URL` is set (deployed / configured
 * sandbox), otherwise a local embedded **PGLite** (Postgres compiled to WASM) so
 * the app has a working database even with nothing configured — the live preview
 * included. Swap in Neon later by just setting `DATABASE_URL`; no code changes.
 */
export const dbSource: DbSource =
  databaseUrl || (typeof __DEPLOY_TARGET__ !== "undefined" && __DEPLOY_TARGET__ === "cloudflare") ? "neon" : "pglite";

/**
 * Minimal shared SQL surface, satisfied by both Neon and PGLite. Both the
 * tagged-template and `.query()` forms resolve to an array of row objects:
 *
 *   const sql = await getSql();
 *   const rows = await sql`select * from todos where id = ${id}`; // parameterized
 *   const rows2 = await sql.query("select * from todos where id = $1", [id]);
 */
export interface Sql {
  <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T[]>;
  query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<T[]>;
}

/**
 * Init state lives on globalThis as promises: dev HMR creates new instances of
 * this module, and two instances racing module-level state would open a second
 * pool or run two concurrent PGLite migration passes (whose duplicate
 * `_migrations` insert rejects — and would get memoized, poisoning every later
 * `getSql()`). A failed init clears its slot so the next call retries.
 */
const globalRef = globalThis as typeof globalThis & {
  __pgSqlPromise__?: Promise<Sql>;
  __pgliteInstance__?: Promise<import("@electric-sql/pglite").PGlite>;
  __pgliteMigrateChain__?: Promise<void>;
};

/**
 * Result-type parity: Postgres sends every value as text plus a type OID — the
 * JS value is the DRIVER's parsing choice, and pg and PGLite disagree (pg:
 * int8 -> string, date -> local-midnight Date; PGLite: int8 -> BigInt, which
 * JSON.stringify rejects, date -> UTC Date). Normalize both so preview and
 * production return identical, JSON-safe shapes:
 *   int8/bigint (incl. count(*)) -> number (past 2^53 loses precision — cast
 *                                   `::text` if you ever need huge integers)
 *   date                         -> 'YYYY-MM-DD' string
 *   interval                     -> Postgres interval text
 * numeric already comes back as a string on both (arbitrary precision).
 */
const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_INTERVAL = 1186;
const identity = (v: string) => v;

type Run = <T>(text: string, params: unknown[]) => Promise<T[]>;

/** Wrap a query runner in the tagged-template + `.query()` `Sql` surface. */
function toSql(run: Run): Sql {
  const sql = (async <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T[]> => {
    // Rebuild with $1, $2, … placeholders so values stay parameterized.
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run<T>(text, values);
  }) as unknown as Sql;
  sql.query = <T = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    run<T>(text, params);
  return sql;
}

/**
 * Diagnostic: log what reaches Postgres after this instance has been idle.
 *
 * Neon suspends after ~5 minutes without queries, and every wake costs compute
 * time. One line per instance on its first query, or after 4+ idle minutes,
 * shows which requests wake the database (`[db-wake] GET /wallpaper/x bot`).
 * Only the method, path (no query string) and a bot/browser class are logged —
 * never the user agent, cookies or user ids.
 */
const WAKE_IDLE_MS = 4 * 60_000;
const wakeGlobal = globalThis as typeof globalThis & { __mrwallpaperLastQueryAt__?: number };
const BOT_AGENT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|python|curl|wget|httpclient/i;

function noteQueryForWakeLog(): void {
  const now = Date.now();
  const last = wakeGlobal.__mrwallpaperLastQueryAt__;
  wakeGlobal.__mrwallpaperLastQueryAt__ = now;
  if (last !== undefined && now - last < WAKE_IDLE_MS) return;
  const idle = last === undefined ? "cold" : `${Math.round((now - last) / 1000)}s`;
  void import("@tanstack/react-start/server")
    .then(({ getRequest }) => {
      const request = getRequest();
      const { pathname } = new URL(request.url);
      const agent = BOT_AGENT.test(request.headers.get("user-agent") ?? "") ? "bot" : "browser";
      console.info(`[db-wake] ${request.method} ${pathname} ${agent} idle=${idle}`);
    })
    .catch(() => console.info(`[db-wake] (no request context) idle=${idle}`));
}

/**
 * Cloudflare Workers: a socket opened in one request can't be used by another,
 * so a process-wide pool breaks. Each query opens a client through the
 * HYPERDRIVE binding (pooled next to Neon, so connecting is cheap) and closes it.
 * Without the binding it falls back to DATABASE_URL directly.
 */
function createWorkersSql(): Promise<Sql> {
  // Keep only the finished client: a promise still pending from another request
  // can't be awaited here once that request has ended.
  if (workersSqlReady) return Promise.resolve(workersSqlReady);
  return (async () => {
    const { Client, types } = await import("pg");
    types.setTypeParser(OID_INT8, Number);
    types.setTypeParser(OID_DATE, identity);
    types.setTypeParser(OID_INTERVAL, identity);
    let connectionString = databaseUrl;
    try {
      const { env } = (await import(/* @vite-ignore */ "cloudflare:workers")) as {
        env: { HYPERDRIVE?: { connectionString: string } };
      };
      if (env.HYPERDRIVE?.connectionString) connectionString = env.HYPERDRIVE.connectionString;
    } catch {
      // Not on Workers: keep DATABASE_URL.
    }
    if (!connectionString) throw new Error("No HYPERDRIVE binding or DATABASE_URL on this Worker");
    return toSql(async <T>(text: string, params: unknown[]) => {
      noteQueryForWakeLog();
      // Without a query limit a stuck connection held a request for 10 minutes.
      const client = new Client({ connectionString, connectionTimeoutMillis: 10_000, query_timeout: 30_000 });
      await client.connect();
      try {
        const res = await client.query(text, params);
        return res.rows as T[];
      } finally {
        client.end().catch(() => {});
      }
    });
  })().then((sql) => (workersSqlReady = sql));
}
let workersSqlReady: Sql | null = null;

function createNeonSql(): Promise<Sql> {
  if (__DEPLOY_TARGET__ === "cloudflare") return createWorkersSql();
  globalRef.__pgSqlPromise__ ??= (async () => {
    // Regular Postgres driver: node-postgres (`pg`) — works directly with Neon's
    // pooled endpoint. One pool per process; warm serverless instances reuse it.
    const { Pool, types } = await import("pg");
    types.setTypeParser(OID_INT8, Number);
    types.setTypeParser(OID_DATE, identity);
    types.setTypeParser(OID_INTERVAL, identity);
    const pool = new Pool({
      connectionString: databaseUrl,
      // Vercel functions can fan out under crawler bursts. Keep each warm
      // instance deliberately small and release idle sockets quickly.
      max: 3,
      min: 0,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    });
    return toSql(async <T>(text: string, params: unknown[]) => {
      noteQueryForWakeLog();
      const res = await pool.query(text, params);
      return res.rows as T[];
    });
  })().catch((err) => {
    globalRef.__pgSqlPromise__ = undefined;
    throw err;
  });
  return globalRef.__pgSqlPromise__;
}

async function createPgliteSql(): Promise<Sql> {
  // Embedded Postgres, imported on demand so it never loads on the Neon path.
  // One in-memory instance per process, shared across HMR module instances, so
  // data survives source edits (it resets on dev-server restart).
  globalRef.__pgliteInstance__ ??= (async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const pg = new PGlite({
      parsers: {
        [OID_INT8]: Number,
        [OID_DATE]: identity,
        [OID_INTERVAL]: identity,
      },
    });
    await pg.waitReady;
    await pg.exec(
      "create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    return pg;
  })().catch((err) => {
    globalRef.__pgliteInstance__ = undefined;
    throw err;
  });
  const pg = await globalRef.__pgliteInstance__;

  // Apply migrations/ (the single schema source) so preview matches production.
  // SQL is inlined by the bundler via import.meta.glob (no runtime fs); applied
  // files are tracked in _migrations. Includes 0018_device.sql. The glob does not descend, so the opt-in
  // auth schema under migrations/auth/ stays out. Runs once per module instance
  // — so an HMR reload after adding a migration file (including 0017_supabase.sql) applies it live — with
  // passes serialized on a global chain so concurrent callers never
  // double-apply. 0016_premium_off.sql is included in the glob.
  const migrate = async (): Promise<void> => {
    const migrations = import.meta.glob("/migrations/*.sql", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>;
    const doneRows = await pg.query<{ name: string }>(
      "select name from _migrations",
    );
    const done = doneRows.rows.map((r) => r.name);
    for (const { name, path } of pendingMigrations(Object.keys(migrations), done)) {
      // Apply + record atomically (parity with scripts/migrate.mjs) so a failed
      // statement can't leave a file half-applied but untracked.
      await pg.transaction(async (tx) => {
        await tx.exec(migrations[path]);
        await tx.query("insert into _migrations (name) values ($1)", [name]);
      });
    }
  };
  const pass = (globalRef.__pgliteMigrateChain__ ?? Promise.resolve())
    .catch(() => undefined) // an earlier failed pass must not wedge the chain
    .then(migrate);
  globalRef.__pgliteMigrateChain__ = pass;
  await pass;

  return toSql(async <T>(text: string, params: unknown[]) => {
    const result = await pg.query<T>(text, params);
    return result.rows;
  });
}

let sqlPromise: Promise<Sql> | null = null;

async function createSql(): Promise<Sql> {
  if (typeof window !== "undefined") {
    throw new Error(
      "@/lib/db is server-only — call getSql() from a createServerFn handler " +
        "or a server route loader, never from client code.",
    );
  }
  return dbSource === "neon" ? createNeonSql() : createPgliteSql();
}

/**
 * The live database itself (Neon, or local PGLite), never the catalog snapshot.
 * Use for anything that must see the latest data, such as building the snapshot.
 */
export function getLiveSql(): Promise<Sql> {
  if (dbSource !== "neon") {
    sqlPromise ??= createSql().catch((err) => {
      sqlPromise = null; // don't memoize failures — let the next call retry
      throw err;
    });
    return sqlPromise;
  }
  // Workers: share only the finished client, never a promise still pending from
  // another request (it can't be awaited here once that request has ended).
  if (liveSqlReady) return Promise.resolve(liveSqlReady);
  return createSql().then((sql) => (liveSqlReady = sql));
}
let liveSqlReady: Sql | null = null;

type RequestModule = typeof import("@tanstack/react-start/server");
let requestModuleReady: RequestModule | null = null;

/** Per request: the snapshot database to use, or null for Neon. */
const snapshotForRequest = new WeakMap<Request, Promise<unknown>>();

/**
 * The catalog snapshot (see src/lib/server/catalog-snapshot.ts) for this query,
 * or null when it must go to Neon: not a guest read, not a read-only statement,
 * no snapshot available, or outside a request.
 */
async function snapshotFor(text: string): Promise<import("@electric-sql/pglite").PGlite | null> {
  if (!isReadOnlyStatement(text)) return null;
  const mod =
    requestModuleReady ??
    (await import("@tanstack/react-start/server").catch(() => null));
  if (mod) requestModuleReady = mod;
  let request: Request | undefined;
  try {
    request = mod?.getRequest();
  } catch {
    return null;
  }
  if (!request) return null;
  let pending = snapshotForRequest.get(request);
  if (!pending) {
    const eligible = snapshotEligible({
      method: request.method,
      url: request.url,
      cookie: request.headers.get("cookie"),
      authorization: request.headers.get("authorization"),
    });
    pending = eligible
      ? import("./server/catalog-snapshot")
          // A page render checks for a newer copy first, so a CDN refill after
          // a publish never re-renders from the old one.
          .then((m) => m.catalogSnapshotDb(!new URL(request.url).pathname.startsWith("/_serverFn/")))
          .catch(() => null)
      : Promise.resolve(null);
    snapshotForRequest.set(request, pending);
  }
  return (await pending) as import("@electric-sql/pglite").PGlite | null;
}

/** Neon, with guest reads answered from the catalog snapshot when possible. */
function withCatalogSnapshot(live: Sql): Sql {
  return toSql(async <T>(text: string, params: unknown[]) => {
    const snapshot = await snapshotFor(text).catch(() => null);
    if (snapshot) {
      try {
        return (await snapshot.query<T>(text, params)).rows;
      } catch (err) {
        // A table the snapshot does not hold, or anything else: Neon answers.
        console.warn(
          `[snapshot] fell back to Neon: ${err instanceof Error ? err.message : String(err)} :: ${text.replace(/\s+/g, " ").slice(0, 100)}`,
        );
      }
    }
    return live.query<T>(text, params);
  });
}

let routedReady: Sql | null = null;

/**
 * Get the shared, **server-only** SQL client. Neon when `DATABASE_URL` is set,
 * otherwise the local PGLite fallback. Memoized — safe to call per request.
 *
 * On Neon, read-only statements from guest requests are answered from the
 * catalog snapshot so crawlers and visitors do not wake the database; writes,
 * signed-in visitors and admin always reach Neon. Use `getLiveSql()` to bypass.
 *
 * Schema comes from `migrations/*.sql`, auto-applied before the first query on
 * both backends — define tables there, never inline in server functions.
 */
export function getSql(): Promise<Sql> {
  if (dbSource !== "neon" || snapshotDisabled) return getLiveSql();
  if (routedReady) return Promise.resolve(routedReady);
  return getLiveSql()
    .then(withCatalogSnapshot)
    .then((sql) => (routedReady = sql));
}

/**
 * The shared PGLite instance (preview only), with `migrations/*.sql` applied.
 * Lets Better Auth persist to the SAME embedded DB as app data in preview (via a
 * Kysely dialect). Throws when `DATABASE_URL` is set (that path uses Neon).
 */
export async function getPglite(): Promise<import("@electric-sql/pglite").PGlite> {
  if (dbSource !== "pglite") {
    throw new Error("getPglite() is only available on the PGLite fallback (no DATABASE_URL)");
  }
  await getSql();
  const pg = await globalRef.__pgliteInstance__;
  if (!pg) throw new Error("PGLite instance failed to initialize");
  return pg;
}

/**
 * Finish DB bootstrap before the server handles traffic.
 *
 * - **PGLite** (preview / no `DATABASE_URL`): open the in-memory DB and apply
 *   `migrations/*.sql`. Idempotent — concurrent callers share one promise.
 * - **Neon**: no-op (pool is created lazily on first query).
 *
 * Vite `configureServer` awaits this at dev startup; production imports of this
 * module kick it off immediately (see bottom of file).
 */
export function ensureDbReady(): Promise<void> {
  if (dbSource !== "pglite") return Promise.resolve();
  return getSql().then(() => undefined);
}

// Server-only eager start: kick PGLite bootstrap as soon as this module loads in
// Node. Client bundles never hit this path (`getSql` throws in the browser).
const globalBoot = globalThis as typeof globalThis & {
  __pgBootstrapPromise__?: Promise<void>;
};
if (typeof window === "undefined" && dbSource === "pglite") {
  globalBoot.__pgBootstrapPromise__ ??= ensureDbReady().catch((err) => {
    globalBoot.__pgBootstrapPromise__ = undefined;
    console.error("[db] PGLite bootstrap failed:", err);
    throw err;
  });
}
