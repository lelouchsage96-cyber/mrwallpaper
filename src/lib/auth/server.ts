/**
 * Self-hosted Better Auth for THIS app (server-only).
 */
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { bearer, emailOTP, genericOAuth } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getCookie } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { Client, Pool } from "pg";
import { PostgresDialect } from "kysely";
import { ensureDbReady, getLiveSql, getPglite, normalizeDatabaseUrl } from "../db";
import { reserveCodeMail, skipCodeMailWait } from "./code-mail-budget.server";
import { emailAndPasswordEnabled } from "./email-password";
import { freshReadSql, noteMailFailed } from "./fresh-reads.server";
import { GATE_PROVIDER_ID, gateIdentitySessions } from "./gate-session.server";
import { GROK_PROVIDERS } from "./providers";
import { pgliteDialect } from "./pglite-dialect";
import {
  GROK_ISSUER_DEFAULT,
  PREVIEW_ALLOWED_HOSTS,
  PREVIEW_CLIENT_ID,
  PREVIEW_CLIENT_SECRET,
} from "./preview";
import { sendAccountDeletionEmail, sendPasswordResetEmail, sendSignInCodeEmail } from "@/lib/server/auth-email";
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
    const query = client.query.bind(client) as (text: string, params?: unknown[]) => Promise<unknown>;
    return Object.assign(client, {
      query: (text: string, params?: unknown[]) => query(freshReadSql(text), params),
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

const SIGN_IN_CODE_MINUTES = 10;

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
      // Google joins an existing account only when its email was confirmed here.
      requireLocalEmailVerified: true,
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
          // Password accounts are made on /login by confirming the email with a
          // code first, then saving the password (first-password.ts).
          disableSignUp: true,
          // Accounts from before that rule confirm once, on their next sign-in.
          requireEmailVerification: true,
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

  // Only the sign-in code is used. The other code routes stay closed: confirming
  // an email through them would keep a password set by whoever typed it first.
  disabledPaths: [
    "/email-otp/check-verification-otp",
    "/email-otp/verify-email",
    "/email-otp/request-password-reset",
    "/email-otp/reset-password",
    "/forget-password/email-otp",
    "/email-otp/request-email-change",
    "/email-otp/change-email",
  ],

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/email-otp/send-verification-otp") return;
      const email = typeof ctx.body?.email === "string" ? ctx.body.email.trim().toLowerCase() : "";
      if (ctx.body?.type !== "sign-in" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Enter a valid email" });
      }
      const ip = ctx.request ? getIP(ctx.request, ctx.context.options) : null;
      const answer = await reserveCodeMail(await getLiveSql(), email, ip);
      if (answer !== "ok") {
        throw new APIError("TOO_MANY_REQUESTS", {
          code: answer === "wait" ? "CODE_WAIT" : "CODE_LIMIT",
          message: "Too many codes requested",
        });
      }
    }),
  },

  advanced: {
    // Cloudflare sets this header itself; x-forwarded-for can be made up.
    ...(onWorkers ? { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } } : {}),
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
    emailOTP({
      otpLength: 6,
      expiresIn: SIGN_IN_CODE_MINUTES * 60,
      allowedAttempts: 5,
      storeOTP: "hashed",
      // Per visitor and minute. Each code also stops working after 5 wrong tries.
      rateLimit: { window: 60, max: 6 },
      sendVerificationOTP: async ({ email, otp }) => {
        try {
          await sendSignInCodeEmail({ to: email, code: otp, minutes: SIGN_IN_CODE_MINUTES });
        } catch (err) {
          console.error("[auth] code email", err);
          noteMailFailed();
          await skipCodeMailWait(await getLiveSql(), email);
        }
      },
    }),
    bearer(),
    tanstackStartCookies(),
  ],
});

export function readSessionToken(): string | null {
  return getCookie(SESSION_TOKEN_COOKIE) ?? null;
}

export { GROK_PROVIDERS } from "./providers";
