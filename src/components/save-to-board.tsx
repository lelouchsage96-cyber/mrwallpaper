import { useNavigate } from "@tanstack/react-router";
import { Bookmark, Check, Lock, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { showActionToast } from "@/components/action-toast";
import { trackEvent } from "@/lib/analytics";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { BOARD_LIMITS, boardNameIdeas } from "@/lib/boards";
import { createBoard, listMyBoards, toggleBoardItem, type BoardSummary } from "@/lib/server/boards";
import { t } from "@/lib/i18n/en";
import { cn } from "@/lib/utils";

/**
 * "Save to board": a round button that opens a sheet listing the visitor's
 * boards, each with a tick when this wallpaper is on it, plus a quick way to
 * make a new board with the wallpaper already on it.
 */
export function SaveToBoardButton({
  wallpaperId,
  loginNext,
  category,
  className,
}: {
  wallpaperId: string;
  loginNext: string;
  /** The wallpaper's collection, offered as a one-tap name for a new board. */
  category?: string;
  className?: string;
}) {
  const { user, isPending } = useCurrentUserState();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label="Save to board"
        title="Save to board"
        className={cn(
          "mw-glass-button grid size-11 place-items-center rounded-full text-fg",
          "transition-transform duration-150 ease-out active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          className,
        )}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (isPending) return;
          if (!user) {
            void navigate({ to: "/login", search: { next: loginNext } });
            return;
          }
          setOpen(true);
        }}
      >
        <Bookmark className="size-5" strokeWidth={1.75} />
      </button>
      {/* Outside the card: one that lifts under the mouse would hold the sheet inside its own edges. */}
      {open ? createPortal(<SaveToBoardSheet wallpaperId={wallpaperId} category={category} onClose={() => setOpen(false)} />, document.body) : null}
    </>
  );
}

function SaveToBoardSheet({ wallpaperId, category, onClose }: { wallpaperId: string; category?: string; onClose: () => void }) {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listMyBoards({ data: { wallpaperId } })
      .then((rows) => {
        if (cancelled) return;
        setBoards(rows);
        // On a phone the name ideas are quicker than the keyboard, so only
        // desktop jumps straight into the name box.
        if (rows.length === 0 && window.matchMedia("(pointer: fine)").matches) {
          window.setTimeout(() => inputRef.current?.focus(), 50);
        }
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [wallpaperId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function toggle(board: BoardSummary) {
    setBusyId(board.id);
    setMessage("");
    const wasOn = Boolean(board.contains);
    const undo = () =>
      setBoards((list) => list?.map((b) => (b.id === board.id ? { ...b, contains: wasOn, count: board.count } : b)) ?? null);
    setBoards((list) => list?.map((b) => (b.id === board.id ? { ...b, contains: !wasOn, count: b.count + (wasOn ? -1 : 1) } : b)) ?? null);
    try {
      const res = await toggleBoardItem({ data: { boardId: board.id, wallpaperId } });
      if (!res.ok) {
        undo();
        setMessage(res.message);
        return;
      }
      // Saves keep the old favorite events, so admin analytics stay comparable.
      trackEvent(res.saved ? "favorite_add" : "favorite_remove", { wallpaperId, source: "board" });
      showActionToast(res.saved ? `Saved to ${board.name}` : `Removed from ${board.name}`);
    } catch {
      // The browser's own words here ("Failed to fetch") help nobody.
      undo();
      setMessage("Couldn’t update that board. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function create(event: React.FormEvent | null, picked?: string) {
    event?.preventDefault();
    const boardName = picked ?? name;
    if (!boardName.trim() || creating) return;
    setCreating(true);
    setMessage("");
    try {
      const res = await createBoard({ data: { name: boardName, wallpaperId } });
      if (!res.ok) {
        setMessage(res.message);
        return;
      }
      setBoards((list) => [{ id: res.id, name: res.name, isPublic: false, count: 1, covers: [], contains: true }, ...(list ?? [])]);
      if (!picked) setName("");
      trackEvent("favorite_add", { wallpaperId, source: "board" });
      showActionToast(`Saved to ${res.name}`);
    } catch {
      setMessage("Couldn’t make that board. Try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="mw-backdrop absolute inset-0 bg-bg/70" aria-label={t.close} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-board-title"
        className="mw-sheet relative z-10 flex max-h-[80dvh] w-full max-w-md flex-col rounded-t-[24px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-border)] sm:rounded-[24px] sm:pb-6"
      >
        <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />
        <h2 id="save-board-title" className="font-display text-2xl text-fg">
          Save to board
        </h2>
        <p className="mt-1 text-sm text-muted">Group wallpapers you love into boards, like “Lock screens” or “Spring”.</p>

        <form onSubmit={create} className="mt-4 flex gap-2">
          <input
            ref={inputRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={BOARD_LIMITS.nameLength}
            placeholder="New board name"
            aria-label="New board name"
            className="min-h-11 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg outline-none placeholder:text-subtle focus:border-fg/30"
          />
          <button
            type="submit"
            disabled={!name.trim() || creating}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-fg px-4 text-sm font-medium text-bg disabled:opacity-40"
          >
            <Plus className="size-4" aria-hidden="true" />
            Create
          </button>
        </form>

        {boards !== null && !error && boards.length < BOARD_LIMITS.boardsPerUser ? (
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Quick board names">
            {boardNameIdeas(
              boards.map((b) => b.name),
              category,
              boards.length === 0 ? 4 : 3,
            ).map((idea) => (
              <button
                key={idea}
                type="button"
                disabled={creating}
                onClick={() => void create(null, idea)}
                className="inline-flex min-h-9 items-center gap-1 rounded-full bg-elevated px-3 text-xs text-muted transition-colors hover:text-fg disabled:opacity-40"
              >
                <Plus className="size-3" aria-hidden="true" />
                {idea}
              </button>
            ))}
          </div>
        ) : null}

        {message ? (
          <p className="mt-3 text-sm text-red-400" role="alert">
            {message}
          </p>
        ) : null}

        <div className="mt-4 -mx-2 min-h-0 flex-1 overflow-y-auto">
          {error ? (
            <p className="px-2 py-6 text-center text-sm text-muted">Couldn’t load your boards. Close this and try again.</p>
          ) : boards === null ? (
            <ul className="space-y-1 px-2" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="h-14 animate-pulse rounded-xl bg-elevated" />
              ))}
            </ul>
          ) : boards.length === 0 ? (
            <p className="px-2 py-4 text-center text-sm text-muted">No boards yet. Name your first one above.</p>
          ) : (
            <ul className="space-y-1">
              {boards.map((board) => (
                <li key={board.id}>
                  <button
                    type="button"
                    aria-pressed={Boolean(board.contains)}
                    disabled={busyId === board.id}
                    onClick={() => void toggle(board)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-elevated"
                  >
                    <BoardThumb covers={board.covers} className="size-11 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate text-sm font-medium text-fg">
                        {board.name}
                        {!board.isPublic ? <Lock className="size-3 shrink-0 text-subtle" aria-label="Private" /> : null}
                      </span>
                      <span className="text-xs text-muted">
                        {board.count} {board.count === 1 ? "item" : "items"}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full ring-1",
                        board.contains ? "bg-fg text-bg ring-fg" : "text-transparent ring-border",
                      )}
                      aria-hidden="true"
                    >
                      <Check className="size-4" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button type="button" onClick={onClose} className="mt-4 min-h-11 w-full rounded-full bg-elevated text-sm text-fg hover:bg-bg">
          Done
        </button>
      </div>
    </div>
  );
}

/** A board's cover: one image, or a 2×2 mosaic once it has four. */
export function BoardThumb({ covers, className }: { covers: string[]; className?: string }) {
  if (covers.length === 0) {
    return (
      <span className={cn("grid place-items-center bg-elevated text-subtle", className)} aria-hidden="true">
        <Bookmark className="size-1/3" strokeWidth={1.5} />
      </span>
    );
  }
  if (covers.length < 4) {
    return <img src={covers[0]} alt="" loading="lazy" className={cn("object-cover", className)} />;
  }
  return (
    <span className={cn("grid grid-cols-2 grid-rows-2 gap-px overflow-hidden bg-border", className)} aria-hidden="true">
      {covers.slice(0, 4).map((src) => (
        <img key={src} src={src} alt="" loading="lazy" className="size-full object-cover" />
      ))}
    </span>
  );
}
