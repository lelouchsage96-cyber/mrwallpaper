import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { withFreshReads } from "./fresh-reads.server";
import { authMiddleware } from "./middleware";
import { auth } from "./server";

const RECENT_SIGN_IN_MS = 10 * 60_000;

/**
 * Sign-up with a password: the emailed code signs the person in first, then the
 * password they typed is saved here. So a password only ever lands on an account
 * whose email the same browser has just confirmed.
 *
 * Works only right after a sign-in, and never replaces an existing password.
 */
export const setFirstPassword = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ password: z.string().min(8).max(128) }))
  .handler(async ({ data }): Promise<{ status: "saved" | "kept" }> => {
    const { headers } = getRequest();
    return withFreshReads(async () => {
      const current = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
      if (!current || Date.now() - new Date(current.session.createdAt).getTime() > RECENT_SIGN_IN_MS) {
        throw new Error("Sign in again to set a password");
      }
      try {
        await auth.api.setPassword({ body: { newPassword: data.password }, headers });
        return { status: "saved" };
      } catch (err) {
        if ((err as { body?: { code?: string } }).body?.code === "PASSWORD_ALREADY_SET") return { status: "kept" };
        throw err;
      }
    });
  });
