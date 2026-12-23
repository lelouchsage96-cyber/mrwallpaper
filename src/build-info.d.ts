/** Deploy id injected by `define` in vite.config.ts ("dev" outside Vercel builds). */
declare const __APP_BUILD__: string;
/** True only in test copies: adds the switch that shows each holiday look. */
declare const __HOLIDAY_PREVIEW__: boolean;
declare const __DEPLOY_TARGET__: "vercel" | "cloudflare" | "node";
/** Folder of the guest catalogue in the private bucket; test copies have their own. */
declare const __CATALOG_PREFIX__: string;
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
  export function waitUntil(work: Promise<unknown>): void;
}
