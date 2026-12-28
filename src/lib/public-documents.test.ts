import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { isPublicCatalogPath } from "./public-documents.ts";

test("public catalog pages render as guests", () => {
  for (const path of [
    "/",
    "/app",
    "/wallpapers",
    "/wallpapers/",
    "/wallpapers/anime",
    "/wallpaper/neon-city",
    "/pfps",
    "/pfps/anime",
    "/pfp/cool-cat",
    "/banners",
    "/banners/aesthetic",
    "/banner/sunset",
    "/browse",
    "/browse/anime",
  ]) {
    assert.equal(isPublicCatalogPath(path), true, path);
  }
});

test("personal, admin and nested paths are never treated as public documents", () => {
  for (const path of [
    "/app/favorites",
    "/app/settings",
    "/apps",
    "/app/profile",
    "/ops",
    "/ops/settings",
    "/submit",
    "/login",
    "/api/auth/get-session",
    "/_serverFn/abc",
    "/wallpaper/a/b",
    "/wallpapersx",
    "/bannersx/y",
  ]) {
    assert.equal(isPublicCatalogPath(path), false, path);
  }
});

test("every route that sends the public document cache renders as a guest", () => {
  // Route files are named after their path (TanStack flat routes):
  // banner.$id.tsx -> /banner/x, banners.index.tsx -> /banners, index.tsx -> /.
  const routesDir = new URL("../routes/", import.meta.url);
  const offenders: string[] = [];
  for (const file of readdirSync(routesDir)) {
    if (!file.endsWith(".tsx")) continue;
    const source = readFileSync(new URL(file, routesDir), "utf8");
    if (!/publicDocumentHeaders\(/.test(source)) continue;
    const path =
      "/" +
      file
        .replace(/\.tsx$/, "")
        .replace(/(^|\.)index$/, "")
        .replace(/\$[A-Za-z]+/g, "sample")
        .replace(/\./g, "/");
    if (!isPublicCatalogPath(path.replace(/\/$/, "") || "/")) offenders.push(`${file} -> ${path}`);
  }
  assert.deepEqual(offenders, []);
});
