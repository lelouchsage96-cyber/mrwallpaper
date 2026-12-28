import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Hyperdrive answers a repeated SELECT from its cache for up to a minute. That
 * is fine for "who is signed in", but signing in reads rows it has just written
 * (the emailed code, a new account), and an old answer there loses the code
 * after one wrong try or says the account does not exist.
 *
 * Inside `withFreshReads` every auth SELECT carries an unused `now()`, which
 * Hyperdrive never caches (documented: queries with STABLE functions). Session
 * checks stay outside it, so ordinary page views cost Neon nothing extra.
 */
type AuthRequestState = { mailFailed: boolean };

const requestState = new AsyncLocalStorage<AuthRequestState>();

export function withFreshReads<T>(run: (state: AuthRequestState) => T): T {
  const state: AuthRequestState = { mailFailed: false };
  return requestState.run(state, () => run(state));
}

/** Better Auth swallows errors from mail callbacks, so the route asks here. */
export function noteMailFailed(): void {
  const state = requestState.getStore();
  if (state) state.mailFailed = true;
}

export function freshReadSql(text: string): string {
  if (!requestState.getStore() || !/^\s*select\b/i.test(text)) return text;
  return `with "fresh_read" as (select now()) ${text}`;
}
