/**
 * What to show someone before and after it is known whether they have Pro. A
 * member is never shown "Join" first, and nobody else waits for an answer that
 * only concerns members.
 *
 * Only what the page looks like: the server checks the membership itself before
 * it hands out a file.
 */
export type Standing = "visitor" | "member" | "checking" | "unsure";

export function standingOf(now: {
  /** The site is still finding out whether anyone is signed in. */
  signingIn: boolean;
  signedIn: boolean;
  /** The server's answer, once there is one. */
  pro: boolean | null;
  failed: boolean;
  /** This browser has seen Pro on this account before. */
  hinted: boolean;
}): Standing {
  if (!now.signingIn && !now.signedIn) return "visitor";
  if (now.pro !== null) return now.pro ? "member" : "visitor";
  if (now.hinted) return "member";
  return now.failed ? "unsure" : "checking";
}
