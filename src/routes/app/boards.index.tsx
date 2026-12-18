import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Globe, Lock, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState } from "@/components/empty-state";
import { SavedTabs } from "@/components/saved-tabs";
import { BoardThumb } from "@/components/save-to-board";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { BOARD_LIMITS } from "@/lib/boards";
import { createBoard, listMyBoards, type BoardSummary } from "@/lib/server/boards";
import { t } from "@/lib/i18n/en";

export const Route = createFileRoute("/app/boards/")({ component: BoardsPage });

function BoardsPage() {
  const { user, isPending } = useCurrentUserState();
  const navigate = useNavigate();
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const userId = user?.id ?? null;

  function load() {
    setError(false);
    void listMyBoards()
      .then(setBoards)
      .catch(() => setError(true));
  }

  useEffect(() => {
    if (!isPending && userId) load();
  }, [userId, isPending]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    setMessage("");
    try {
      const res = await createBoard({ data: { name } });
      if (!res.ok) {
        setMessage(res.message);
        return;
      }
      setName("");
      setBoards((list) => [{ id: res.id, name: res.name, isPublic: false, count: 0, covers: [] }, ...(list ?? [])]);
    } catch {
      setMessage("Couldn’t make that board. Try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="px-4 pt-5 lg:px-6 lg:pt-5 xl:px-8">
      <h1 className="font-display text-3xl text-fg lg:hidden">Saved</h1>
      <div className="mt-4 lg:mt-0">
        <SavedTabs active="boards" />
      </div>

      {isPending ? (
        <BoardGridSkeleton />
      ) : !user ? (
        <EmptyState
          title="Sign in to make boards"
          body="Boards let you sort wallpapers and PFPs into your own collections and share them with a link."
          action={{ label: t.auth.signIn, onClick: () => void navigate({ to: "/login", search: { next: "/app/boards" } }) }}
        />
      ) : (
        <>
          <form onSubmit={create} className="mt-6 flex max-w-md gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={BOARD_LIMITS.nameLength}
              placeholder="New board, e.g. Lock screens"
              aria-label="New board name"
              className="min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-fg outline-none placeholder:text-subtle focus:border-fg/30"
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
          {message ? (
            <p className="mt-2 text-sm text-red-400" role="alert">
              {message}
            </p>
          ) : null}

          {error ? (
            <ErrorState onRetry={load} />
          ) : boards === null ? (
            <BoardGridSkeleton />
          ) : boards.length === 0 ? (
            <EmptyState
              title="No boards yet"
              body="Make one above, or tap the bookmark on any wallpaper to save it to a board."
              action={{ label: t.nav.explore, onClick: () => void navigate({ to: "/app/explore" }) }}
            />
          ) : (
            <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
              {boards.map((board) => (
                <li key={board.id}>
                  <Link to="/app/boards/$id" params={{ id: board.id }} className="group block">
                    <BoardThumb
                      covers={board.covers}
                      className="aspect-square w-full rounded-2xl ring-1 ring-border/70 transition-transform duration-200 group-hover:-translate-y-0.5"
                    />
                    <p className="mt-2 flex items-center gap-1.5 truncate text-sm font-medium text-fg">
                      {board.name}
                      {board.isPublic ? (
                        <Globe className="size-3 shrink-0 text-subtle" aria-label="Shared" />
                      ) : (
                        <Lock className="size-3 shrink-0 text-subtle" aria-label="Private" />
                      )}
                    </p>
                    <p className="text-xs text-muted">
                      {board.count} {board.count === 1 ? "item" : "items"}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function BoardGridSkeleton() {
  return (
    <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6" aria-busy="true">
      {[0, 1, 2, 3].map((i) => (
        <li key={i}>
          <div className="aspect-square w-full animate-pulse rounded-2xl bg-elevated" />
          <div className="mt-2 h-4 w-2/3 animate-pulse rounded bg-elevated" />
        </li>
      ))}
    </ul>
  );
}
