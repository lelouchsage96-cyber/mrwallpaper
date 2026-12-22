/** Who may open the private mockup page, and which stored file a URL names. */

export type MockupAccessRow = { role: string; status: string; granted: boolean };

/** Admins always; moderators only when an admin switched them on. */
export function mayOpenMockups(row: MockupAccessRow | undefined | null): boolean {
  if (!row || row.status !== "active") return false;
  if (row.role === "admin") return true;
  return row.role === "moderator" && row.granted === true;
}

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  wasm: "application/wasm",
  txt: "text/plain; charset=utf-8",
};

export function mockupContentType(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return TYPES[ext] ?? "application/octet-stream";
}

/** The file a /mockups/... URL asks for, or null when the path isn't a plain file path. */
export function mockupFilePath(splat: string | undefined): string | null {
  const path = (splat ?? "").replace(/^\/+|\/+$/g, "");
  if (path === "") return "index.html";
  if (path.length > 200 || !/^[\w@.\-/]+$/.test(path)) return null;
  if (path.split("/").some((part) => part === "" || part.startsWith("."))) return null;
  return path;
}

/** Relative links in the page must resolve under /mockups/, with or without the last slash. */
export function withMockupBase(html: string): string {
  return html.replace(/<head(\s[^>]*)?>/i, (head) => `${head}<base href="/mockups/">`);
}
