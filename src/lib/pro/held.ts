import type { ProCatalog } from "./catalog";

/** The packs that one Worker instance keeps in memory. */
export type Held = {
  catalog: ProCatalog;
  /** When a newer copy was last asked for. */
  checkedAt: number;
  /** When this copy was read. */
  readAt: number;
};

/** True when this instance knows that Pro is closed. It only looks at the copy in hand, so it never reads or waits. */
export const knownClosed = (): boolean => {
  const { __mrwallpaperPro__: held } = globalThis as { __mrwallpaperPro__?: Held };
  return held ? !held.catalog.open : false;
};

/** Short, so a change shows at once; not zero, so wrong addresses can't cause a read each. */
const NO_FOR_MS = 5_000;

/** Whether the copy in hand is too old to say that something isn't there. */
export const oldForNo = (held: Held | undefined, now: number): boolean => !held || now - held.readAt >= NO_FOR_MS;
