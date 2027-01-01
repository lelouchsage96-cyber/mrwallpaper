import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { LOOK_AGAIN, stillJoining } from "@/lib/pro/join";
import { standingOf, type Standing } from "@/lib/pro/standing";
import { getMyPro, type MyPro } from "@/lib/server/pro";
import { JOINING_KEY, PRO_SEEN_KEY } from "@/lib/storage-keys";

/**
 * What the person looking has of Pro, asked for once and shared by every tile,
 * sheet and page.
 */

const OLD_AFTER = 60_000;

function hinted(): boolean {
  // Just back from Patreon with a yes, before this browser has ever seen Pro.
  if (document.documentElement.dataset.pro) return true;
  try {
    return localStorage.getItem(PRO_SEEN_KEY) === "1";
  } catch {
    return false; // Private mode: the gallery simply shows the locked pictures.
  }
}

function remember(pro: boolean): void {
  // Set before the first paint by the boot script, so a member's Pro page doesn't start with "Join".
  if (!pro) delete document.documentElement.dataset.pro;
  try {
    if (pro) localStorage.setItem(PRO_SEEN_KEY, "1");
    else localStorage.removeItem(PRO_SEEN_KEY);
  } catch {
    // Nothing to keep it in.
  }
}

/* The trip to Patreon opens another tab, and signing in reloads this one. */
const joinListeners = new Set<() => void>();
function joining(): boolean {
  try {
    return stillJoining(Number(sessionStorage.getItem(JOINING_KEY) ?? Number.NaN), Date.now());
  } catch {
    return false;
  }
}
function setJoining(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(JOINING_KEY, String(Date.now()));
    else sessionStorage.removeItem(JOINING_KEY);
  } catch {
    // Nothing to keep it in.
  }
  joinListeners.forEach((listener) => listener());
}
const subscribeJoining = (listener: () => void) => {
  joinListeners.add(listener);
  return () => {
    joinListeners.delete(listener);
  };
};

type Known = { me: MyPro | null; failed: boolean };
const NOTHING: Known = { me: null, failed: false };
let known = NOTHING;
let askedAt = 0;
let asking: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: Known): void {
  known = next;
  listeners.forEach((listener) => listener());
}

function ask(): Promise<void> {
  if (asking) return asking;
  const answer = getMyPro()
    .then((me) => {
      askedAt = Date.now();
      remember(me.pro);
      if (me.pro) setJoining(false);
      set({ me, failed: false });
    })
    // An answer from a moment ago is better than none.
    .catch(() => set({ me: known.me, failed: true }))
    .finally(() => {
      asking = null;
    });
  asking = answer;
  return answer;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const useKnown = () => useSyncExternalStore(subscribe, () => known, () => NOTHING);
const noChange = () => () => undefined;
const useHint = () => useSyncExternalStore(noChange, hinted, () => false);

/** A member's clear pictures for the gallery. Null for everyone else, without asking the server. */
export function useMemberPictures(): MyPro["pictures"] | null {
  const { me } = useKnown();
  useEffect(() => {
    if (!known.me && hinted()) void ask();
  }, []);
  return me?.pro ? me.pictures : null;
}

export type Mine = {
  /** Null until it is known, and for someone who isn't signed in. */
  me: MyPro | null;
  standing: Standing;
  refresh: () => void;
  /** They went to Patreon's page to join. */
  waiting: boolean;
  onJoin: () => void;
};

export function useMyPro(): Mine {
  const { user, isPending } = useCurrentUserState();
  const { me, failed } = useKnown();
  const hint = useHint();
  const waiting = useSyncExternalStore(subscribeJoining, joining, () => false);
  const signedIn = Boolean(user);
  const refresh = useCallback(() => void ask(), []);

  useEffect(() => {
    if (isPending) return;
    // A visitor who isn't signed in has nothing to ask the server about.
    if (signedIn && Date.now() - askedAt > OLD_AFTER) refresh();
    if (!signedIn) {
      remember(false);
      askedAt = 0;
      if (known !== NOTHING) set(NOTHING);
    }
  }, [isPending, signedIn, refresh]);

  // Coming back from Patreon's tab: Pro may have been switched on meanwhile.
  // Patreon tells the site about it by itself once they are connected, which can take a moment.
  const connected = Boolean(me?.connected);
  const pro = Boolean(me?.pro);
  useEffect(() => {
    if (!waiting || !signedIn || pro) return;
    let timers: number[] = [];
    const look = () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers = document.visibilityState === "visible" ? (connected ? LOOK_AGAIN : [0]).map((after) => window.setTimeout(refresh, after)) : [];
    };
    document.addEventListener("visibilitychange", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [waiting, signedIn, connected, pro, refresh]);

  const mine = signedIn || isPending ? me : null;
  return {
    me: mine,
    standing: standingOf({ signingIn: isPending, signedIn, pro: mine ? mine.pro : null, failed, hinted: hint }),
    refresh,
    waiting,
    onJoin: useCallback(() => setJoining(true), []),
  };
}
