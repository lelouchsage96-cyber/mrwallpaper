/**
 * Building and restoring the catalog snapshot (see ./catalog-snapshot.ts).
 *
 * No app imports, so it can be tested directly with a PGLite stand-in for Neon.
 */
import type { PGlite } from "@electric-sql/pglite";

export const META_TABLE = "_catalog_snapshot";

const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_INTERVAL = 1186;
const identity = (v: string) => v;
/** Same result parsing as the Neon path in src/lib/db.ts. */
export const SNAPSHOT_PARSERS = { [OID_INT8]: Number, [OID_DATE]: identity, [OID_INTERVAL]: identity };

/** The query surface the builder needs from the live database. */
export type SourceSql = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

type TableSpec = {
  name: string;
  /** Rows to copy; the table keeps its full column list. */
  select: string;
  /** Trim or drop rows before they leave Neon. */
  map?: (row: Record<string, unknown>) => Record<string, unknown> | null;
};

const SECRET_SETTING = /^r2_|secret|vapid|token|password|private|api_?key|credential/i;

export const SNAPSHOT_TABLES: TableSpec[] = [
  { name: "categories", select: "select * from categories" },
  {
    name: "wallpapers",
    select: "select * from wallpapers",
    map: (row) => {
      if (row.status === "approved") return { ...row, sha256: null, source_sha256: null };
      // Enough to answer "removed" or "not found" for an old URL, nothing more.
      return {
        id: row.id,
        slug: row.slug,
        status: row.status,
        canonical_path: row.canonical_path,
        category_id: row.category_id,
        title: "",
        created_at: row.created_at,
      };
    },
  },
  {
    name: "wallpaper_assets",
    select: `select a.* from wallpaper_assets a join wallpapers w on w.id = a.wallpaper_id where w.status = 'approved'`,
  },
  {
    name: "wallpaper_tags",
    select: `select wt.* from wallpaper_tags wt join wallpapers w on w.id = wt.wallpaper_id where w.status = 'approved'`,
  },
  {
    name: "tags",
    select: `select t.* from tags t where exists (
               select 1 from wallpaper_tags wt join wallpapers w on w.id = wt.wallpaper_id
               where wt.tag_id = t.id and w.status = 'approved')`,
  },
  // Only what trending needs: which wallpaper, and when. No user ids.
  {
    name: "downloads",
    select: `select id, wallpaper_id, downloaded_at from downloads where downloaded_at > now() - interval '35 days'`,
  },
  { name: "featured_wallpapers", select: "select * from featured_wallpapers" },
  { name: "seo_redirects", select: "select * from seo_redirects" },
  {
    name: "app_settings",
    select: "select * from app_settings",
    map: (row) => (SECRET_SETTING.test(String(row.key)) ? null : row),
  },
];

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * Read the public catalog from `source` and return it as a gzipped PGLite data
 * directory, with the source's column types and indexes.
 */
export async function buildSnapshot(
  source: SourceSql,
  reason: string,
): Promise<{ bytes: Buffer; counts: Record<string, number>; readMs: number }> {
  const started = Date.now();
  const names = SNAPSHOT_TABLES.map((t) => t.name);
  const columns = await source.query<{ table_name: string; column_name: string; column_type: string }>(
    `select c.relname as table_name, a.attname as column_name,
            format_type(a.atttypid, a.atttypmod) as column_type
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname = any($1)
       and a.attnum > 0 and not a.attisdropped
     order by c.relname, a.attnum`,
    [names],
  );
  const indexes = await source.query<{ indexdef: string }>(
    `select indexdef from pg_indexes where schemaname = 'public' and tablename = any($1)`,
    [names],
  );
  const data: Record<string, Record<string, unknown>[]> = {};
  for (const table of SNAPSHOT_TABLES) {
    const rows = await source.query<Record<string, unknown>>(table.select);
    data[table.name] = table.map
      ? rows.map(table.map).filter((r): r is Record<string, unknown> => r !== null)
      : rows;
  }
  const readMs = Date.now() - started;

  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  try {
    await pg.waitReady;
    for (const table of SNAPSHOT_TABLES) {
      const cols = columns.filter((c) => c.table_name === table.name);
      if (cols.length === 0) throw new Error(`table ${table.name} not found`);
      await pg.exec(
        `create table ${quoteIdent(table.name)} (${cols
          .map((c) => `${quoteIdent(c.column_name)} ${c.column_type}`)
          .join(", ")})`,
      );
    }
    for (const table of SNAPSHOT_TABLES) {
      const rows = data[table.name] ?? [];
      for (let i = 0; i < rows.length; i += 2000) {
        await pg.query(
          `insert into ${quoteIdent(table.name)}
           select * from json_populate_recordset(null::${quoteIdent(table.name)}, $1::json)`,
          [JSON.stringify(rows.slice(i, i + 2000))],
        );
      }
    }
    // Same indexes as production, so the same SQL plans sensibly. An index the
    // WASM build cannot create (an extension operator class) is skipped.
    for (const { indexdef } of indexes) {
      try {
        await pg.exec(indexdef);
      } catch (err) {
        console.warn(`[snapshot] skipped index: ${indexdef.slice(0, 120)}`, err instanceof Error ? err.message : err);
      }
    }
    await pg.exec(`create table ${META_TABLE} (built_at timestamptz not null, reason text)`);
    await pg.query(`insert into ${META_TABLE} values (now(), $1)`, [reason]);
    await pg.exec("analyze");
    const dump = await pg.dumpDataDir("gzip");
    const counts = Object.fromEntries(SNAPSHOT_TABLES.map((t) => [t.name, data[t.name]?.length ?? 0]));
    return { bytes: Buffer.from(await dump.arrayBuffer()), counts, readMs };
  } finally {
    await pg.close().catch(() => undefined);
  }
}

/** Open a snapshot built by `buildSnapshot`. */
export async function restoreSnapshot(bytes: Uint8Array): Promise<{ pg: PGlite; builtAt: number }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite({ loadDataDir: new Blob([new Uint8Array(bytes)]), parsers: SNAPSHOT_PARSERS });
  try {
    await pg.waitReady;
    const meta = await pg.query<{ built_at: Date | string }>(`select built_at from ${META_TABLE} limit 1`);
    return { pg, builtAt: new Date(meta.rows[0]?.built_at ?? 0).getTime() };
  } catch (err) {
    await pg.close().catch(() => undefined);
    throw err;
  }
}
