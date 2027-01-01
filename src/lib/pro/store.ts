import { EMPTY_CATALOG, type ProCatalog } from "./catalog.ts";
import { newMember, type ProMember, type StaffRole } from "./member.ts";
import { seal, unseal } from "./secrets.ts";

/**
 * Pro's own shelf in the site's private bucket. The bucket has no public
 * address, and nothing here touches the database.
 *
 *   catalog.json              packs, settings and the week's pick
 *   items/<id>/<kind>         full, preview and card pictures
 *   gallery/<wallpaper>/<n>   files of a wallpaper that moved here, to put it back
 *   members/<site user>.json  who has Pro
 *   patreon/<patreon user>    which site account that person connected
 *   opening                   when early wallpapers last started to open
 *   saved/<site user>.json    designs they put on their boards
 *   owner                     the site's own Patreon keys, locked
 */

export type StoredObject = {
  etag: string;
  size: number;
  httpMetadata?: PutOptions["httpMetadata"];
  body: ReadableStream<Uint8Array>;
  text(): Promise<string>;
};
export type PutOptions = {
  onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
  httpMetadata?: { contentType?: string; cacheControl?: string };
  customMetadata?: Record<string, string>;
};
export type ProBucket = {
  get(key: string): Promise<StoredObject | null>;
  put(key: string, value: string | ArrayBuffer | Uint8Array, options?: PutOptions): Promise<{ etag: string } | null>;
  delete(key: string | string[]): Promise<void>;
  list(options: { prefix: string; cursor?: string; include?: string[] }): Promise<{
    objects: Array<{ key: string; customMetadata?: Record<string, string> }>;
    truncated: boolean;
    cursor?: string;
  }>;
};

export type FileKind = "full" | "preview" | "card";
export const FILE_KINDS: readonly FileKind[] = ["full", "preview", "card"];

/** The site's own Patreon connection. Kept locked with the site's secret. */
export type OwnerKeys = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  campaignId: string;
  webhookSecret: string | null;
  connectedAt: number;
};

/** By board id, the newest first. */
export type SavedDesigns = Record<string, string[]>;

const ATTEMPTS = 10;

const SAFE_ID = /^[\w-]{1,128}$/;
const safe = (id: string): string => {
  if (!SAFE_ID.test(id)) throw new Error("pro: bad id");
  return id;
};

/** The storage now and then answers with a passing internal error, which must not cost anyone a picture. */
export async function steadyGet(bucket: ProBucket, key: string, pause = 150): Promise<StoredObject | null> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await bucket.get(key);
    } catch (error) {
      if (attempt === 4) throw error;
      // Not all at the same moment again: a page asks for several pictures at once.
      await new Promise((resolve) => setTimeout(resolve, pause * attempt * (0.6 + Math.random() * 0.8)));
    }
  }
}

export class ProStore {
  private readonly bucket: ProBucket;
  private readonly secret: string;
  private readonly root: string;

  private readonly pause: number;

  constructor(bucket: ProBucket, secret: string, root = "pro", pause = 300) {
    this.bucket = bucket;
    this.secret = secret;
    this.root = root;
    this.pause = pause;
  }

  private key(path: string): string {
    return `${this.root}/${path}`;
  }

  private get(key: string): Promise<StoredObject | null> {
    return steadyGet(this.bucket, key, this.pause / 2);
  }

  /** The same shelf for files that aren't designs. */
  shelf(): ProBucket {
    const at = (key: string) => this.key(key);
    const { bucket } = this;
    return {
      get: (key) => this.get(at(key)),
      put: (key, value, options) => bucket.put(at(key), value, options),
      delete: (key) => bucket.delete(typeof key === "string" ? at(key) : key.map(at)),
      list: (options) => bucket.list({ ...options, prefix: at(options.prefix) }),
    };
  }

  async catalog(): Promise<ProCatalog> {
    return (await this.catalogFile()).catalog;
  }

  private async catalogFile(): Promise<{ catalog: ProCatalog; etag: string | null }> {
    const file = await this.get(this.key("catalog.json"));
    if (!file) return { catalog: EMPTY_CATALOG, etag: null };
    return { catalog: { ...EMPTY_CATALOG, ...(JSON.parse(await file.text()) as ProCatalog) }, etag: file.etag };
  }

  /** Changes the catalogue. If someone else saved in between, the change is made again on top of theirs. */
  async changeCatalog(change: (catalog: ProCatalog) => ProCatalog): Promise<ProCatalog> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const { catalog, etag } = await this.catalogFile();
      const next = change(structuredClone(catalog));
      const saved = await this.bucket
        .put(this.key("catalog.json"), JSON.stringify(next), {
          httpMetadata: { contentType: "application/json" },
          // The first save has nothing to compare with.
          ...(etag ? { onlyIf: { etagMatches: etag } } : {}),
        })
        // Storage takes about one write a second to the same file and refuses the rest.
        .catch((error: unknown) => {
          if (attempt === ATTEMPTS - 1) throw error;
          return null;
        });
      if (saved) return next;
      // Not all at the same moment again: a bulk upload saves four at once.
      await new Promise((resolve) => setTimeout(resolve, this.pause * (attempt + 1) * (0.6 + Math.random() * 0.8)));
    }
    throw new Error("pro: the catalogue is busy");
  }

  file(itemId: string, kind: FileKind): Promise<StoredObject | null> {
    return this.get(this.key(`items/${safe(itemId)}/${kind}`));
  }

  async saveFiles(itemId: string, files: Record<FileKind, { bytes: ArrayBuffer | Uint8Array; mime: string }>): Promise<void> {
    await Promise.all(
      FILE_KINDS.map((kind) =>
        this.bucket.put(this.key(`items/${safe(itemId)}/${kind}`), files[kind].bytes, {
          httpMetadata: { contentType: files[kind].mime },
        }),
      ),
    );
  }

  async deleteFiles(itemId: string): Promise<void> {
    await this.bucket.delete(FILE_KINDS.map((kind) => this.key(`items/${safe(itemId)}/${kind}`)));
  }

  async member(userId: string): Promise<ProMember | null> {
    const file = await this.get(this.key(`members/${safe(userId)}.json`));
    return file ? (JSON.parse(await file.text()) as ProMember) : null;
  }

  async saveMember(member: ProMember): Promise<void> {
    await this.bucket.put(this.key(`members/${safe(member.userId)}.json`), JSON.stringify(member), {
      httpMetadata: { contentType: "application/json" },
      // Listing shows these without opening every record.
      customMetadata: { record: JSON.stringify(member) },
    });
  }

  async members(): Promise<ProMember[]> {
    const found: ProMember[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix: this.key("members/"), cursor, include: ["customMetadata"] });
      for (const { customMetadata } of page.objects) {
        if (customMetadata?.record) found.push(JSON.parse(customMetadata.record) as ProMember);
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return found;
  }

  /**
   * Notes the role someone has on the site, so that asking for Pro never asks
   * the database. Writes only when it changed.
   */
  async setRole(userId: string, role: StaffRole | null, now: number): Promise<void> {
    const member = await this.member(userId);
    if ((member?.role ?? null) === role) return;
    if (member && !role && !member.patreonId && !member.gift) return this.forget(userId);
    await this.saveMember({ ...(member ?? newMember(userId, now)), role });
  }

  /** The site account a Patreon person connected, if any. */
  async accountFor(patreonId: string): Promise<string | null> {
    const file = await this.get(this.key(`patreon/${safe(patreonId)}`));
    return file ? await file.text() : null;
  }

  async linkAccount(patreonId: string, userId: string): Promise<void> {
    await this.bucket.put(this.key(`patreon/${safe(patreonId)}`), safe(userId));
  }

  /** Forgets a person: their record and the link to their Patreon account. */
  async forget(userId: string): Promise<void> {
    const member = await this.member(userId);
    const keys = [this.key(`members/${safe(userId)}.json`)];
    if (member?.patreonId && (await this.accountFor(member.patreonId)) === userId) {
      keys.push(this.key(`patreon/${safe(member.patreonId)}`));
    }
    await this.bucket.delete(keys);
  }

  /**
   * Designs of a pack that someone put on their boards, by board. A pack's
   * design has no row in the gallery, so the database can't hold these.
   */
  async saved(userId: string): Promise<SavedDesigns> {
    const file = await this.get(this.key(`saved/${safe(userId)}.json`));
    return file ? (JSON.parse(await file.text()) as SavedDesigns) : {};
  }

  async changeSaved(userId: string, change: (saved: SavedDesigns) => SavedDesigns): Promise<SavedDesigns> {
    const next = Object.fromEntries(Object.entries(change(await this.saved(userId))).filter(([, designs]) => designs.length > 0));
    const key = this.key(`saved/${safe(userId)}.json`);
    if (Object.keys(next).length === 0) await this.bucket.delete(key);
    else await this.bucket.put(key, JSON.stringify(next));
    return next;
  }

  async owner(): Promise<OwnerKeys | null> {
    const file = await this.get(this.key("owner"));
    return file ? unseal<OwnerKeys>(this.secret, await file.text()) : null;
  }

  async saveOwner(keys: OwnerKeys): Promise<void> {
    await this.bucket.put(this.key("owner"), seal(this.secret, keys));
  }

  /** True for one caller per `every`, so many visits at once start one check. */
  claimCheck(now: number, every: number): Promise<boolean> {
    return this.claim("last-check", now, every);
  }

  async claim(job: string, now: number, every: number): Promise<boolean> {
    const key = this.key(job);
    const file = await this.get(key);
    if (file && now - Number(await file.text()) < every) return false;
    const saved = await this.bucket.put(key, String(now), file ? { onlyIf: { etagMatches: file.etag } } : undefined);
    return saved !== null;
  }

  async lastCheck(): Promise<number | null> {
    const file = await this.get(this.key("last-check"));
    return file ? Number(await file.text()) : null;
  }
}
