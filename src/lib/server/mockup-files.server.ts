import { getSessionUser } from "@/lib/auth/verify.server";
import { getSql } from "@/lib/db";
import {
  mayOpenMockups,
  mockupContentType,
  mockupFilePath,
  type MockupAccessRow,
} from "@/lib/mockup-access";

/**
 * The private mockup app. Its files are not part of this repository or of the
 * site's public assets: they live in a private bucket with no public address,
 * and are only ever sent after the check below.
 */
type StoredFile = {
  httpEtag: string;
  arrayBuffer(): Promise<ArrayBuffer>;
};
type Bucket = { get(key: string): Promise<StoredFile | null> };

async function bucket(): Promise<Bucket | null> {
  try {
    const { env } = (await import(/* @vite-ignore */ "cloudflare:workers")) as {
      env: { MOCKUP_FILES?: Bucket };
    };
    return env.MOCKUP_FILES ?? null;
  } catch {
    return null;
  }
}

/** The storage now and then answers with a passing internal error, which must not cost the app a file. */
async function getStored(store: Bucket, key: string): Promise<StoredFile | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await store.get(key);
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
}

async function allowed(): Promise<boolean> {
  const user = await getSessionUser();
  if (!user) return false;
  const sql = await getSql();
  const rows = await sql.query<MockupAccessRow>(
    `select p.role, p.status,
            exists (select 1 from mockup_access m where m.user_id = p.user_id) as granted
     from profiles p where p.user_id = $1 limit 1`,
    [user.id],
  );
  return mayOpenMockups(rows[0]);
}

/** The file for this request, or null when the visitor should get the normal "page not found". */
export async function mockupFileResponse(request: Request, splat: string | undefined): Promise<Response | null> {
  try {
    const path = mockupFilePath(splat);
    if (!path || !(await allowed())) return null;
    const store = await bucket();
    const file = store && (await getStored(store, `app/${path}`));
    if (!file) return null;
    // The app links its files relative to its own folder, so it needs the slash.
    if (new URL(request.url).pathname === "/mockups") {
      return new Response(null, {
        status: 302,
        headers: { Location: "/mockups/", "Cache-Control": "private, no-store", Vary: "Cookie" },
      });
    }

    const headers = new Headers({
      "Content-Type": mockupContentType(path),
      // Kept by this browser only, and checked with the server each time, so
      // switching someone off takes effect on their next request.
      "Cache-Control": "private, no-cache",
      ETag: file.httpEtag,
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "same-origin",
      Vary: "Cookie",
    });
    const sent = request.headers.get("if-none-match")?.replace(/^W\//, "");
    if (sent && sent === file.httpEtag) return new Response(null, { status: 304, headers });
    return new Response(await file.arrayBuffer(), { headers });
  } catch (error) {
    console.error("[mockups]", error);
    return null;
  }
}
