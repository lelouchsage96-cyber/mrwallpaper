import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getMyPro, useCurrentUserState } from "@/lib/pro-pretend"; // TEST COPY ONLY, never ship
import { LOOK_AGAIN, stillJoining } from "@/lib/pro/join";
import { galleryCard, mix, onShelf, startingWith, type ShelfFilter } from "@/lib/pro/shelf";
import { standingOf, type Standing } from "@/lib/pro/standing";
import type { MyPro } from "@/lib/server/pro";
import { JOINING_KEY, PRO_LOOKED_KEY, PRO_SEEN_KEY } from "@/lib/storage-keys";
import type { WallpaperCard } from "@/lib/types";

/**
 * What the person looking has of Pro, asked for once and shared by every tile,
 * sheet and page.
 */

const OLD_AFTER = 60_000;
/** The pictures' addresses work for an hour at least. They are renewed before that. */
const PICTURES_AFTER = 45 * 60_000;
/** How long a list waits for a member's wallpapers before it shows without them. */
const WAIT = 700;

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
  else if (document.documentElement.dataset.pro) document.documentElement.dataset.pro = "1";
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
    .catch(() => {
      // Without one the locked pictures show after all, rather than nothing. See styles.css.
      if (!known.me && document.documentElement.dataset.pro) document.documentElement.dataset.pro = "unsure";
      set({ me: known.me, failed: true });
    })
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

/**
 * Finds out whether someone who just signed in has Pro: right away on a new
 * device, then every few hours, for Pro that was given to them meanwhile. Where
 * Pro was seen the hint does it.
 */
function lookFor(userId: string | null): void {
  try {
    if (!userId) return localStorage.removeItem(PRO_LOOKED_KEY);
    const [who, at] = (localStorage.getItem(PRO_LOOKED_KEY) ?? "").split(" ");
    if (who === userId && Date.now() - Number(at) < 6 * 60 * 60_000) return;
    localStorage.setItem(PRO_LOOKED_KEY, `${userId} ${Date.now()}`);
  } catch {
    return;
  }
  void ask();
}

function renewPictures(): void {
  if (known.me?.pro && document.visibilityState === "visible" && Date.now() - askedAt > PICTURES_AFTER) void ask();
}

export type Shelf = {
  /** A member's early access and Pro wallpapers that fit, as the gallery's cards. */
  find: (filter: ShelfFilter, first?: string[]) => WallpaperCard[];
  /** The cards of one design, when it is theirs. */
  card: (design: string) => WallpaperCard | null;
  member: boolean;
  /** A member is likely here, and the answer isn't yet. Over after a moment, whatever comes. */
  waiting: boolean;
};

/**
 * Early access and Pro wallpapers, to sit among the free ones for someone who
 * has Pro. Empty for everyone else, who are never kept waiting for it.
 */
export function useShelf(): Shelf {
  const { user, isPending } = useCurrentUserState();
  const { me, failed } = useKnown();
  const hint = useHint();
  const [late, setLate] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!known.me && hinted()) void ask();
    renewPictures();
    const over = window.setTimeout(() => setLate(true), WAIT);
    const soon = window.setInterval(renewPictures, 5 * 60_000);
    document.addEventListener("visibilitychange", renewPictures);
    return () => {
      window.clearTimeout(over);
      window.clearInterval(soon);
      document.removeEventListener("visibilitychange", renewPictures);
    };
  }, []);
  useEffect(() => {
    if (isPending) return;
    // Signed out: the next one to sign in here is asked about at once.
    if (!userId) lookFor(null);
    else if (!known.me && !hinted()) lookFor(userId);
  }, [isPending, userId]);

  const mine = me?.pro ? me : null;
  return useMemo(() => {
    const shelf = mine?.shelf ?? [];
    const card = (entry: (typeof shelf)[number]) => galleryCard(entry, mine!.pictures[entry.design] ?? "");
    return {
      find: (filter, first = []) => onShelf(startingWith(shelf, first), filter).map(card),
      card: (design) => {
        const entry = shelf.find((one) => one.design === design);
        return entry ? card(entry) : null;
      },
      member: mine !== null,
      waiting: hint && me === null && !failed && !late,
    };
  }, [mine, me, hint, failed, late]);
}

/** A member's wallpapers between the free ones. One that just opened is in both lists and shows once. */
export function mixCards(free: WallpaperCard[], mine: WallpaperCard[], options: Parameters<typeof mix>[2]): WallpaperCard[] {
  if (mine.length === 0) return free;
  const shown = new Set(free.map(({ id }) => id));
  return mix(free, mine.filter(({ id }) => !shown.has(id)), options);
}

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
  /** The last look didn't work, and there is no earlier answer. */
  failed: boolean;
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
    failed: failed && mine === null,
    refresh,
    waiting,
    onJoin: useCallback(() => setJoining(true), []),
  };
}
