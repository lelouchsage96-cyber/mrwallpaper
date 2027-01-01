import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Globe, Link2, Lock, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { showActionToast } from "@/components/action-toast";
import { EmptyState, ErrorState } from "@/components/empty-state";
import { InfiniteSentinel } from "@/components/lazy";
import { PfpGrid } from "@/components/pfp-grid";
import { lockedInsert, lockedSpot } from "@/components/pro-tile";
import { WallpaperGrid, WallpaperGridSkeleton } from "@/components/wallpaper-grid";
import { trackEvent } from "@/lib/analytics";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { BOARD_LIMITS, boardIdIsValid, boardPath, pendingDeletedBoards } from "@/lib/boards";
import { deleteBoard, getBoard, toggleBoardItem, updateBoard, type BoardItem, type BoardPage } from "@/lib/server/boards";
import { t } from "@/lib/i18n/en";
import { proDesignId } from "@/lib/pro/shelf";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/boards/$id")({ component: BoardView });

type BoardMeta = Omit<BoardPage, "items" | "offset" | "hasMore">;

function BoardView() {
  const { id } = Route.useParams();
  const { user, isPending } = useCurrentUserState();
  const navigate = useNavigate();
  const [meta, setMeta] = useState<BoardMeta | null>(null);
  const [items, setItems] = useState<BoardItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState("");
  const busy = useRef(false);
  const userId = user?.id ?? null;

  function load(reset: boolean) {
    if (!boardIdIsValid(id)) {
      setState("missing");
      return;
    }
    if (busy.current && !reset) return;
    busy.current = true;
    setLoadingMore(true);
    void getBoard({ data: { boardId: id, offset: reset ? 0 : offset } })
      .then((res) => {
        if (!res) {
          setState("missing");
          return;
        }
        const { items: page, offset: next, hasMore: more, ...rest } = res;
        setMeta(rest);
        setItems((prev) => {
          if (reset) return page;
          const shown = new Set(prev.map((item) => item.id));
          return [...prev, ...page.filter((item) => !shown.has(item.id))];
        });
        setOffset(next);
        setHasMore(more);
        setState("ready");
      })
      .catch(() => setState("error"))
      .finally(() => {
        busy.current = false;
        setLoadingMore(false);
      });
  }

  // Wait for the session, so the owner sees their private board.
  useEffect(() => {
    if (!isPending) load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, userId, isPending]);

  async function setPublic(next: boolean): Promise<boolean> {
    if (!meta) return false;
    setMeta({ ...meta, isPublic: next });
    try {
      const res = await updateBoard({ data: { boardId: meta.id, isPublic: next } });
      if (!res.ok) throw new Error(res.message);
      showActionToast(next ? "Anyone with the link can see this board" : "Board is private again");
      return true;
    } catch {
      setMeta({ ...meta });
      showActionToast("Couldn’t change sharing");
      return false;
    }
  }

  async function share() {
    if (!meta) return;
    // Still private: the link would show everyone else "not available".
    if (!meta.isPublic && !(await setPublic(true))) return;
    const url = `${window.location.origin}${boardPath(meta.id)}`;
    trackEvent("share", { source: "board", metadata: { items: meta.count } });
    if (window.matchMedia("(pointer: coarse)").matches && navigator.share) {
      try {
        await navigator.share({ title: meta.name, url });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showActionToast("Board link copied");
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  async function saveName(event: React.FormEvent) {
    event.preventDefault();
    if (!meta || !draftName.trim()) return;
    const old = meta.name;
    setMeta({ ...meta, name: draftName.trim() });
    setRenaming(false);
    try {
      const res = await updateBoard({ data: { boardId: meta.id, name: draftName } });
      if (!res.ok) throw new Error(res.message);
    } catch {
      setMeta({ ...meta, name: old });
      showActionToast("Couldn’t rename the board");
    }
  }

  function remove() {
    if (!meta || !window.confirm(`Delete “${meta.name}”? The wallpapers stay on MrWallpaper; only the board goes.`)) return;
    // Go back to the list straight away; it leaves this board out while the
    // delete finishes in the background.
    const boardId = meta.id;
    const name = meta.name;
    pendingDeletedBoards.add(boardId);
    showActionToast("Board deleted");
    void navigate({ to: "/app/boards" });
    void deleteBoard({ data: { boardId } })
      .then((res) => {
        if (!res.ok) throw new Error(res.message);
      })
      .catch(() => {
        pendingDeletedBoards.delete(boardId);
        showActionToast(`Couldn’t delete “${name}”. Try again.`);
      });
  }

  async function removeItem(item: BoardItem) {
    if (!meta) return;
    const boardId = meta.id;
    const index = items.findIndex((i) => i.id === item.id);
    setItems((list) => list.filter((i) => i.id !== item.id));
    setMeta((m) => (m ? { ...m, count: Math.max(0, m.count - 1) } : m));
    try {
      const res = await toggleBoardItem({ data: { boardId, wallpaperId: item.id } });
      if (!res.ok || res.saved) throw new Error("not removed");
      // The next page is counted from the start, which is now one shorter.
      if (!proDesignId(item.id)) setOffset((value) => Math.max(0, value - 1));
      showActionToast("Removed from this board", { label: "Undo", onClick: () => void restoreItem(item, index) });
    } catch {
      showActionToast("Couldn’t remove that one");
      load(true);
    }
  }

  async function restoreItem(item: BoardItem, index: number) {
    if (!meta) return;
    setItems((list) => {
      if (list.some((i) => i.id === item.id)) return list;
      const next = [...list];
      next.splice(Math.min(Math.max(index, 0), next.length), 0, item);
      return next;
    });
    setMeta((m) => (m ? { ...m, count: m.count + 1 } : m));
    try {
      const res = await toggleBoardItem({ data: { boardId: meta.id, wallpaperId: item.id } });
      if (!res.ok || !res.saved) throw new Error("not restored");
      if (!proDesignId(item.id)) setOffset((value) => value + 1);
    } catch {
      showActionToast("Couldn’t put that one back");
      load(true);
    }
  }

  if (state === "missing") {
    return (
      <div className="px-4 pt-5 lg:px-6 xl:px-8">
        <EmptyState
          title="This board isn’t available"
          body="It may be private, or its owner deleted it."
          action={{ label: t.nav.explore, onClick: () => void navigate({ to: "/app/explore" }) }}
        />
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="px-4 pt-5 lg:px-6 xl:px-8">
        <ErrorState onRetry={() => load(true)} />
      </div>
    );
  }
  if (state === "loading" || !meta) {
    return (
      <div className="px-4 pt-5 lg:px-6 xl:px-8">
        <div className="h-9 w-48 animate-pulse rounded-lg bg-elevated" />
        <div className="mt-6">
          <WallpaperGridSkeleton />
        </div>
      </div>
    );
  }

  const wallpapers = items.filter((item) => item.contentType === "wallpaper" && !item.locked);
  // Saved with Pro, which has ended: still on the board, and locked again.
  const locked = items
    .filter((item) => item.contentType === "wallpaper")
    .flatMap((item, index, all) => (item.locked ? [lockedInsert(item.locked, item.locked, index - all.slice(0, index).filter((one) => one.locked).length)] : []));
  const pfps = items.filter((item) => item.contentType === "pfp");
  const iconButton = "inline-flex min-h-10 items-center gap-1.5 rounded-full bg-elevated px-3.5 text-sm text-fg transition-colors hover:bg-surface";

  return (
    <div className="px-4 pt-5 lg:px-6 lg:pt-5 xl:px-8">
      {meta.isOwner ? (
        <Link to="/app/boards" className="inline-flex min-h-10 items-center gap-1 text-sm text-muted hover:text-fg">
          <ChevronLeft className="size-4" aria-hidden="true" />
          All boards
        </Link>
      ) : null}

      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {renaming ? (
            <form onSubmit={saveName} className="flex gap-2">
              <input
                autoFocus
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                maxLength={BOARD_LIMITS.nameLength}
                aria-label="Board name"
                className="min-h-11 rounded-xl border border-border bg-surface px-3 font-display text-2xl text-fg outline-none focus:border-fg/30"
              />
              <button type="submit" className="min-h-11 rounded-xl bg-fg px-4 text-sm font-medium text-bg">
                Save
              </button>
              <button type="button" onClick={() => setRenaming(false)} className="min-h-11 px-2 text-sm text-muted">
                Cancel
              </button>
            </form>
          ) : (
            <h1 className="truncate font-display text-3xl text-fg lg:text-4xl">{meta.name}</h1>
          )}
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
            {meta.isPublic ? <Globe className="size-3.5" aria-hidden="true" /> : <Lock className="size-3.5" aria-hidden="true" />}
            {meta.isPublic ? "Shared board" : "Private board"} · {meta.count} {meta.count === 1 ? "item" : "items"}
          </p>
        </div>

        {meta.isOwner ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void share()} className={iconButton}>
              <Link2 className="size-4" aria-hidden="true" />
              Share
            </button>
            {meta.isPublic ? (
              <button type="button" onClick={() => void setPublic(false)} className={iconButton}>
                <Lock className="size-4" aria-hidden="true" />
                Make private
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setDraftName(meta.name);
                setRenaming(true);
              }}
              className={iconButton}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Rename
            </button>
            {items.length > 0 ? (
              <button type="button" aria-pressed={editing} onClick={() => setEditing((v) => !v)} className={cn(iconButton, editing && "bg-fg text-bg hover:bg-fg")}>
                {editing ? "Done" : "Edit"}
              </button>
            ) : null}
            <button type="button" onClick={remove} className={cn(iconButton, "text-red-400")} aria-label="Delete board">
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="mt-6">
        {items.length === 0 ? (
          <EmptyState
            title="Nothing here yet"
            body={meta.isOwner ? "Tap the bookmark on any wallpaper or PFP to save it here." : undefined}
            action={{ label: t.nav.explore, onClick: () => void navigate({ to: "/app/explore" }) }}
          />
        ) : editing ? (
          <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {items.map((item) => (
              <li key={item.id} className="relative" {...(item.locked ? lockedSpot : null)}>
                <img
                  src={item.thumbnailUrl}
                  alt={item.title}
                  loading="lazy"
                  className={cn("w-full rounded-xl object-cover ring-1 ring-border/70", item.contentType === "pfp" ? "aspect-square" : "aspect-[9/16]")}
                />
                <button
                  type="button"
                  onClick={() => void removeItem(item)}
                  aria-label={`Remove ${item.title} from this board`}
                  className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-black/70 text-white"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="space-y-10">
            {wallpapers.length + locked.length > 0 ? (
              <section aria-label="Wallpapers">
                {pfps.length > 0 ? <h2 className="mb-4 font-display text-2xl text-fg">Wallpapers</h2> : null}
                <WallpaperGrid items={wallpapers} eager={4} inserts={locked} />
              </section>
            ) : null}
            {pfps.length > 0 ? (
              <section aria-label="PFPs">
                <h2 className="mb-4 font-display text-2xl text-fg">PFPs</h2>
                <PfpGrid items={pfps} eager={4} />
              </section>
            ) : null}
          </div>
        )}
        <InfiniteSentinel disabled={!hasMore || loadingMore} onLoad={() => load(false)} />
      </div>
    </div>
  );
}
