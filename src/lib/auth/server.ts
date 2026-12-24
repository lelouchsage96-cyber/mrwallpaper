/**
 * Self-hosted Better Auth for THIS app (server-only).
 */
import { betterAuth } from "better-auth";
import { bearer, genericOAuth } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getCookie } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { Client, Pool } from "pg";
import { PostgresDialect } from "kysely";
import { ensureDbReady, getPglite, normalizeDatabaseUrl } from "../db";
import { emailAndPasswordEnabled } from "./email-password";
import { GATE_PROVIDER_ID, gateIdentitySessions } from "./gate-session.server";
import { GROK_PROVIDERS } from "./providers";
import { pgliteDialect } from "./pglite-dialect";
import {
  GROK_ISSUER_DEFAULT,
  PREVIEW_ALLOWED_HOSTS,
  PREVIEW_CLIENT_ID,
  PREVIEW_CLIENT_SECRET,
} from "./preview";
import { sendAccountDeletionEmail, sendPasswordResetEmail } from "@/lib/server/auth-email";
import { cleanupAccountData } from "./account-cleanup.server";

void ensureDbReady();

const globalAuthRef = globalThis as typeof globalThis & {
  __grokAuthPreviewSecret__?: string;
};
function previewAuthSecret(): string {
  globalAuthRef.__grokAuthPreviewSecret__ ??= randomBytes(32).toString("hex");
  return globalAuthRef.__grokAuthPreviewSecret__;
}

const env = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

const databaseUrl = normalizeDatabaseUrl(env("DATABASE_URL"));
const authDisabled = env("VITE_AUTH_ENABLED") === "false" && !databaseUrl;

const grokIssuer = env("GROK_AUTH_ISSUER") ?? GROK_ISSUER_DEFAULT;
const grokClientId = env("GROK_AUTH_CLIENT_ID") ?? PREVIEW_CLIENT_ID;
const grokClientSecret = env("GROK_AUTH_CLIENT_SECRET") ?? PREVIEW_CLIENT_SECRET;
const grokOAuthConfigured = !authDisabled && Boolean(grokClientId && grokClientSecret);

const googleClientId = env("GOOGLE_CLIENT_ID");
const googleClientSecret = env("GOOGLE_CLIENT_SECRET");
const googleConfigured = !authDisabled && Boolean(googleClientId && googleClientSecret);

export const authConfigured = !authDisabled && (emailAndPasswordEnabled || googleConfigured || grokOAuthConfigured);

const explicitBaseURL = env("BETTER_AUTH_URL");
const previewAllowedHosts: string[] = [...PREVIEW_ALLOWED_HOSTS];
const LOCAL_DEV_ORIGINS: string[] = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://[::1]:8080",
];
const PRODUCTION_ORIGINS = [
  "https://mrwallpaper.org",
  "https://www.mrwallpaper.org",
];

const baseURL = explicitBaseURL ?? {
  allowedHosts: [...previewAllowedHosts, "localhost", "127.0.0.1", "[::1]"],
  protocol: "auto" as const,
  fallback: "http://localhost:8080",
};

const trustedOrigins: string[] = explicitBaseURL
  ? Array.from(new Set([explicitBaseURL, ...PRODUCTION_ORIGINS, ...LOCAL_DEV_ORIGINS]))
  : [
      ...previewAllowedHosts,
      ...previewAllowedHosts.flatMap((host) => [`https://${host}`, `http://${host}`]),
      ...PRODUCTION_ORIGINS,
      ...LOCAL_DEV_ORIGINS,
    ];

const issuerBase = grokIssuer.replace(/\/+$/, "");
const grokAuthorizationUrl = `${issuerBase}/api/auth/oauth2/authorize`;
const grokTokenUrl = `${issuerBase}/api/auth/oauth2/token`;
const grokUserInfoUrl = `${issuerBase}/api/auth/oauth2/userinfo`;

const onWorkers = typeof __DEPLOY_TARGET__ !== "undefined" && __DEPLOY_TARGET__ === "cloudflare";

/**
 * On Cloudflare Workers a socket can't outlive the request that opened it, so
 * each auth query gets its own short-lived client through Hyperdrive (which
 * does the real pooling). Shaped like a pg Pool for Kysely's PostgresDialect.
 */
async function workersConnectionString(): Promise<string> {
  try {
    const { env: cfEnv } = (await import(/* @vite-ignore */ "cloudflare:workers")) as {
      env: { HYPERDRIVE?: { connectionString: string } };
    };
    if (cfEnv.HYPERDRIVE?.connectionString) return cfEnv.HYPERDRIVE.connectionString;
  } catch {
    // Not on Workers: fall back to DATABASE_URL.
  }
  if (databaseUrl) return databaseUrl;
  throw new Error("No HYPERDRIVE binding or DATABASE_URL on this Worker");
}

const workersPool = {
  async connect() {
    const client = new Client({
      connectionString: await workersConnectionString(),
      connectionTimeoutMillis: 10_000,
      query_timeout: 30_000,
    });
    await client.connect();
    return Object.assign(client, {
      release: () => {
        client.end().catch(() => {});
      },
    });
  },
  async end() {},
};

const database = onWorkers
  ? { dialect: new PostgresDialect({ pool: workersPool }), type: "postgres" as const }
  : databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      // Keep auth lightweight on serverless/Neon Free. The pg default is 10
      // connections per process, which can fan out quickly across warm Vercel
      // instances and keep the database active longer than necessary.
      max: 2,
      min: 0,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    })
  : { dialect: pgliteDialect(() => getPglite()), type: "postgres" as const };

export const SESSION_TOKEN_COOKIE = "__Host-grok-auth.session_token";

const grokOAuthPlugin = grokOAuthConfigured
  ? genericOAuth({
      config: GROK_PROVIDERS.map(({ providerId, idp }) => ({
        providerId,
        clientId: grokClientId as string,
        clientSecret: grokClientSecret as string,
        authorizationUrl: grokAuthorizationUrl,
        tokenUrl: grokTokenUrl,
        userInfoUrl: grokUserInfoUrl,
        scopes: ["openid", "profile", "email"],
        authorizationUrlParams: { idp, prompt: "login" },
      })),
    })
  : null;

export const auth = betterAuth({
  baseURL,
  secret: env("BETTER_AUTH_SECRET") ?? previewAuthSecret(),
  database,
  trustedOrigins,

  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: [
        ...(googleConfigured ? ["google"] : []),
        ...GROK_PROVIDERS.map((p) => p.providerId),
        GATE_PROVIDER_ID,
      ],
      requireLocalEmailVerified: false,
    },
  },

  user: {
    deleteUser: {
      enabled: true,
      sendDeleteAccountVerification: async ({ user, url }) => {
        await sendAccountDeletionEmail({
          to: user.email,
          name: user.name,
          deleteUrl: url,
        });
      },
      beforeDelete: async (user) => {
        await cleanupAccountData(user.id);
      },
    },
  },

  session: { cookieCache: { enabled: true, maxAge: 300 } },

  ...(emailAndPasswordEnabled
    ? {
        emailAndPassword: {
          enabled: true,
          resetPasswordTokenExpiresIn: 3600,
          revokeSessionsOnPasswordReset: true,
          sendResetPassword: async ({ user, url }: { user: { email: string; name?: string | null }; url: string }) => {
            try {
              await sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl: url });
            } catch (err) {
              console.error("[auth] reset email", err);
            }
          },
        },
      }
    : {}),

  ...(googleConfigured
    ? {
        socialProviders: {
          google: {
            clientId: googleClientId as string,
            clientSecret: googleClientSecret as string,
          },
        },
      }
    : {}),

  advanced: {
    useSecureCookies: false,
    defaultCookieAttributes: { secure: true, sameSite: "lax", path: "/" },
    cookies: {
      session_token: { name: SESSION_TOKEN_COOKIE },
      session_data: { name: "__Host-grok-auth.session_data" },
      account_data: { name: "__Host-grok-auth.account_data" },
      dont_remember: { name: "__Host-grok-auth.dont_remember" },
    },
  },

  plugins: [
    gateIdentitySessions(),
    ...(grokOAuthPlugin ? [grokOAuthPlugin] : []),
    bearer(),
    tanstackStartCookies(),
  ],
});

export function readSessionToken(): string | null {
  return getCookie(SESSION_TOKEN_COOKIE) ?? null;
}

export { GROK_PROVIDERS } from "./providers";
