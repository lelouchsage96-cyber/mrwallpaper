/** Deploy id injected by `define` in vite.config.ts ("dev" outside Vercel builds). */
declare const __APP_BUILD__: string;
/** True only in test copies: adds the switch that shows each holiday look. */
declare const __HOLIDAY_PREVIEW__: boolean;
declare const __DEPLOY_TARGET__: "vercel" | "cloudflare" | "node";
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
}
