import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { isMigrationFile } from "./scripts/migration-plan.mjs";

/** The files `src/lib/db.ts` globs — same directory, same non-recursive scope. */
function hasGlobbedMigrations(root: string): boolean {
  try {
    return readdirSync(join(root, "migrations")).some(isMigrationFile);
  } catch {
    return false;
  }
}

/** Finish PGLite bootstrap during local development. */
function pgliteBootstrapPlugin(): Plugin {
  return {
    name: "app:pglite-bootstrap",
    apply: "serve",
    async configureServer(server) {
      if (!hasGlobbedMigrations(server.config.root)) return;
      try {
        const mod = (await server.ssrLoadModule("/src/lib/db.ts")) as {
          ensureDbReady?: () => Promise<void>;
        };
        if (typeof mod.ensureDbReady === "function") await mod.ensureDbReady();
      } catch (err) {
        console.error("[app] DB bootstrap failed:", err);
        throw err;
      }
    },
  };
}

/** Local OAuth popup helper used only by the dev server. */
function authPopupPlugin(): Plugin {
  return {
    name: "app:auth-popup",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        try {
          const rawUrl = req.url ?? "";
          const pathOnly = rawUrl.split("?", 1)[0] ?? "";
          if (pathOnly !== "/auth/popup") {
            next();
            return;
          }
          if ((req.method ?? "GET").toUpperCase() !== "GET") {
            res.statusCode = 405;
            res.setHeader("content-type", "text/plain; charset=utf-8");
            res.end("Method Not Allowed");
            return;
          }

          const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost:8080");
          const proto = String(
            req.headers["x-forwarded-proto"] ??
              ((req.socket as { encrypted?: boolean } | undefined)?.encrypted ? "https" : "http"),
          );
          const requestHeaders = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              for (const v of value) requestHeaders.append(key, v);
            } else {
              requestHeaders.set(key, value);
            }
          }
          if (!requestHeaders.has("host")) requestHeaders.set("host", host);

          const request = new Request(`${proto}://${host}${rawUrl}`, {
            method: "GET",
            headers: requestHeaders,
          });
          const mod = (await server.ssrLoadModule("/src/lib/auth/popup.server.ts")) as {
            handleAuthPopupRequest: (req: Request) => Promise<Response>;
          };
          const response = await mod.handleAuthPopupRequest(request);

          res.statusCode = response.status;
          const setCookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
          response.headers.forEach((value, key) => {
            if (key.toLowerCase() === "set-cookie") return;
            res.setHeader(key, value);
          });
          for (const cookie of setCookies) res.appendHeader("set-cookie", cookie);
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          console.error("[app] /auth/popup handler failed:", err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("content-type", "text/plain; charset=utf-8");
            res.end("auth popup failed");
          }
        }
      });
    },
  };
}

export default defineConfig(({ command, isPreview }) => ({
  server: {
    host: "0.0.0.0",
    port: 8080,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 8081,
    strictPort: true,
  },
  resolve: { tsconfigPaths: true },
  // The page links the stylesheet from the server render, but the server
  // build names its copy of styles.css with a different hash than the
  // browser build that is actually served. The link then 404'd and pages
  // showed unstyled until JavaScript loaded the right file (a full-page jump
  // on first load). The browser copy now has one fixed name, and the link
  // carries the deploy id so each deploy still gets a fresh file.
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            assetFileNames: (asset: { names?: string[]; name?: string }) => {
              const name = asset.names?.[0] ?? asset.name ?? "";
              return /(^|\/)styles\.css$/.test(name) ? "assets/styles.css" : "assets/[name]-[hash][extname]";
            },
          },
        },
      },
    },
  },
  // One id per deploy, compiled into both the browser and server bundles so an
  // open (or installed) app can tell when a newer deploy is live. See /version.json.
  define: {
    __APP_BUILD__: JSON.stringify(
      process.env.VERCEL_GIT_COMMIT_SHA ||
        process.env.VERCEL_DEPLOYMENT_ID ||
        process.env.WORKERS_CI_COMMIT_SHA ||
        process.env.APP_BUILD_ID ||
        "dev",
    ),
    // Test copies (any branch but the live one) carry a switch that shows each
    // holiday look on demand. The live build leaves it out completely.
    __HOLIDAY_PREVIEW__: JSON.stringify(
      Boolean(process.env.WORKERS_CI_BRANCH) && process.env.WORKERS_CI_BRANCH !== "cloudflare",
    ),
    // Where the guest catalogue is stored (src/lib/server/guest-catalog-store.ts).
    // Test copies share the live site's bucket, so they keep their own file.
    __CATALOG_PREFIX__: JSON.stringify(
      process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== "cloudflare"
        ? "guest-catalog-test"
        : "guest-catalog",
    ),
    // Which host serves the site: picks its image resizer and analytics.
    __DEPLOY_TARGET__: JSON.stringify(
      process.env.NITRO_PRESET === "cloudflare_module"
        ? "cloudflare"
        : process.env.NITRO_PRESET === "node_server"
          ? "node"
          : "vercel",
    ),
  },
  plugins: [
    pgliteBootstrapPlugin(),
    authPopupPlugin(),
    tailwindcss(),
    tanstackStart(),
    ...(command === "build" || isPreview
      ? [
          process.env.NITRO_PRESET === "node_server"
            ? nitro({ preset: "node_server" })
            : process.env.NITRO_PRESET === "cloudflare_module"
            ? nitro({
                preset: "cloudflare_module",
                compatibilityDate: "2026-12-01",
                cloudflare: {
                  deployConfig: true,
                  nodeCompat: true,
                  wrangler: {
              name: "mrwallpaper",
              observability: { enabled: true },
              // Variables and secrets are set on the Worker in Cloudflare, not here.
              keep_vars: true,
              // Private files of the mockup page (/mockups). No public address.
              r2_buckets: [
                { binding: "MOCKUP_FILES", bucket_name: "mrwallpaper-mockups" },
                // Wallpaper pictures: admin uploads are streamed straight into it.
                { binding: "WALLPAPER_FILES", bucket_name: "mrwallpaper" },
              ],
              ...(process.env.HYPERDRIVE_ID
                ? { hyperdrive: [{ binding: "HYPERDRIVE", id: process.env.HYPERDRIVE_ID }] }
                : {}),
            },
                },
              })
            : nitro({
                preset: "vercel",
                // PGLite loads its .wasm and .data files at runtime; tracing the
                // package ships them with the function (the catalog snapshot).
                traceDeps: ["@electric-sql/pglite"],
              }),
        ]
      : []),
    viteReact(),
  ],
}));
