/** Deploy id injected by `define` in vite.config.ts ("dev" outside Vercel builds). */
declare const __APP_BUILD__: string;
declare const __DEPLOY_TARGET__: "vercel" | "cloudflare" | "node";
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
}
