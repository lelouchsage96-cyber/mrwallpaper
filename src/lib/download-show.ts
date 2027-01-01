/**
 * What the Download button shows while a file is on its way. Kept outside React
 * state: a big file reports its progress hundreds of times, and only the
 * button's fill should move for that, not the whole page.
 */
export type DownloadStep = "idle" | "busy" | "saved";

/** One dip of the arrow. A file that is quicker is saved at once all the same; only the tick waits for the dip. */
export const DIP_MS = 460;
/** How long the tick stays before the button is ready for the next one. */
export const SAVED_MS = 1_800;

type Now = { of: string; step: DownloadStep; /** 0 to 1, or null while the size isn't known. */ part: number | null };

let now: Now = { of: "", step: "idle", part: null };
let startedAt = 0;
/** The file is saved, and the tick only waits for the arrow's dip. */
let landed = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Partial<Now>): void {
  now = { ...now, ...next };
  listeners.forEach((listener) => listener());
}

export const downloadShow = {
  begin(of: string): void {
    clearTimeout(timer);
    startedAt = Date.now();
    landed = false;
    set({ of, step: "busy", part: null });
  },
  /** Real progress, when the server says how big the file is. */
  part(of: string, part: number | null): void {
    if (now.of === of && now.step === "busy" && !landed) set({ part });
  },
  /** Only once the file has really been handed over. */
  saved(of: string): void {
    if (now.of !== of || now.step !== "busy" || landed) return;
    landed = true;
    set({ part: 1 });
    clearTimeout(timer);
    timer = setTimeout(() => {
      set({ step: "saved" });
      timer = setTimeout(() => set({ step: "idle" }), SAVED_MS);
    }, Math.max(0, DIP_MS - (Date.now() - startedAt)));
  },
  /** Back to the arrow: it failed, a limit was reached, or the next step is in the sheet. */
  stop(of: string): void {
    if (now.of !== of || now.step !== "busy" || landed) return;
    set({ step: "idle" });
  },
  step: (of: string): DownloadStep => (now.of === of ? now.step : "idle"),
  progress: (of: string): number | null => (now.of === of ? now.part : null),
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
