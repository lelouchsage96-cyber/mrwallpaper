import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { optionalAuthMiddleware } from "./optional-auth";
import { fetchCardsByIds, fetchPfpCardsByIds } from "./queries";
import { BOARD_LIMITS, boardIdIsValid, cleanBoardName, newBoardId } from "@/lib/boards";
import { resolveThumb } from "@/lib/media";
import type { FavoriteItem } from "@/lib/types";

export type BoardSummary = {
  id: string;
  name: string;
  isPublic: boolean;
  count: number;
  /** Up to four thumbnails, newest first, for the board's cover. */
  covers: string[];
  /** Whether the wallpaper asked about is on this board. */
  contains?: boolean;
};

export type BoardPage = {
  id: string;
  name: string;
  isPublic: boolean;
  isOwner: boolean;
  count: number;
  items: FavoriteItem[];
  offset: number;
  hasMore: boolean;
};

const PAGE = 24;

type CoverRow = { id: string; slug: string | null; path: string | null };
type SummaryRow = { id: string; name: string; is_public: boolean; count: number; covers: CoverRow[] | string | null; contains?: boolean };

const nameSchema = z.string().min(1).max(200);
const boardIdSchema = z.string().refine(boardIdIsValid, "Bad board id");

/** node-postgres parses json columns; some drivers hand back the raw text. */
function parseCovers(value: SummaryRow["covers"]): CoverRow[] {
  if (!value) return [];
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as CoverRow[]) : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

/** Whether this person has the wallpaper on any of their boards. */
async function savedAnywhere(userId: string, wallpaperId: string): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql.query<{ one: number }>(
    `select 1 as one from board_items i join boards b on b.id = i.board_id
      where b.user_id = $1 and i.wallpaper_id = $2 limit 1`,
    [userId, wallpaperId],
  );
  return Boolean(rows[0]);
}

/**
 * favorite_count is the number of people who saved a wallpaper to any board.
 * Call before and after a change with whether it was saved anywhere; the
 * count moves only when that flips.
 */
async function adjustSaveCount(wallpaperId: string, before: boolean, after: boolean) {
  if (before === after) return;
  const sql = await getSql();
  await sql.query(
    after
      ? `update wallpapers set favorite_count = favorite_count + 1 where id = $1`
      : `update wallpapers set favorite_count = greatest(favorite_count - 1, 0) where id = $1`,
    [wallpaperId],
  );
}

async function ownBoard(boardId: string, userId: string): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql.query<{ id: string }>(`select id from boards where id = $1 and user_id = $2`, [boardId, userId]);
  return Boolean(rows[0]);
}

async function cardsFor(ids: string[], userId: string | null): Promise<FavoriteItem[]> {
  const [wallpapers, pfps] = await Promise.all([fetchCardsByIds(ids, userId), fetchPfpCardsByIds(ids, userId)]);
  const byId = new Map<string, FavoriteItem>([
    ...wallpapers.map((item) => [item.id, { ...item, contentType: "wallpaper" as const }] as const),
    ...pfps.map((item) => [item.id, { ...item, contentType: "pfp" as const }] as const),
  ]);
  return ids.map((id) => byId.get(id)).filter((item): item is FavoriteItem => Boolean(item));
}

/** The caller's boards, newest activity first. With `wallpaperId`, each board
 * says whether that wallpaper is on it (for the "Save to board" sheet). */
export const listMyBoards = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ wallpaperId: z.string().max(200).optional() }).optional())
  .handler(async ({ context, data }): Promise<BoardSummary[]> => {
    const sql = await getSql();
    const rows = await sql.query<SummaryRow>(
      `select b.id, b.name, b.is_public,
              (select count(*)::int from board_items i join wallpapers w on w.id = i.wallpaper_id
                where i.board_id = b.id and w.status = 'approved') as count,
              (select coalesce(json_agg(x), '[]'::json) from (
                 select w.id, w.slug,
                        (select a.path from wallpaper_assets a where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as path
                   from board_items i join wallpapers w on w.id = i.wallpaper_id
                  where i.board_id = b.id and w.status = 'approved'
                  order by i.created_at desc limit 4) x) as covers,
              ($2::text is not null and exists(select 1 from board_items i where i.board_id = b.id and i.wallpaper_id = $2)) as contains
         from boards b
        where b.user_id = $1
        order by b.updated_at desc
        limit ${BOARD_LIMITS.boardsPerUser}`,
      [context.userId, data?.wallpaperId ?? null],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      isPublic: row.is_public,
      count: Number(row.count) || 0,
      covers: parseCovers(row.covers).map((cover) => resolveThumb(cover.id, cover.path, cover.slug)),
      ...(data?.wallpaperId ? { contains: Boolean(row.contains) } : {}),
    }));
  });

export const createBoard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ name: nameSchema, wallpaperId: z.string().max(200).optional() }))
  .handler(async ({ context, data }) => {
    const name = cleanBoardName(data.name);
    if (!name) return { ok: false as const, message: "Give your board a name." };
    const sql = await getSql();
    const count = await sql.query<{ n: number }>(`select count(*)::int as n from boards where user_id = $1`, [context.userId]);
    if ((Number(count[0]?.n) || 0) >= BOARD_LIMITS.boardsPerUser) {
      return { ok: false as const, message: `You can have up to ${BOARD_LIMITS.boardsPerUser} boards.` };
    }
    const id = newBoardId();
    await sql.query(`insert into boards (id, user_id, name) values ($1, $2, $3)`, [id, context.userId, name]);
    if (data.wallpaperId) {
      const before = await savedAnywhere(context.userId, data.wallpaperId);
      const added = await sql.query<{ wallpaper_id: string }>(
        `insert into board_items (board_id, wallpaper_id)
         select $1, w.id from wallpapers w where w.id = $2 and w.status = 'approved'
         on conflict do nothing
         returning wallpaper_id`,
        [id, data.wallpaperId],
      );
      if (added[0]) await adjustSaveCount(data.wallpaperId, before, true);
    }
    return { ok: true as const, id, name };
  });

export const updateBoard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ boardId: boardIdSchema, name: nameSchema.optional(), isPublic: z.boolean().optional() }))
  .handler(async ({ context, data }) => {
    const name = data.name === undefined ? null : cleanBoardName(data.name);
    if (data.name !== undefined && !name) return { ok: false as const, message: "Give your board a name." };
    const sql = await getSql();
    const rows = await sql.query<{ id: string }>(
      `update boards
          set name = coalesce($3, name),
              is_public = coalesce($4, is_public),
              updated_at = now()
        where id = $1 and user_id = $2
        returning id`,
      [data.boardId, context.userId, name, data.isPublic ?? null],
    );
    return rows[0] ? { ok: true as const } : { ok: false as const, message: "Board not found." };
  });

export const deleteBoard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ boardId: boardIdSchema }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const items = await sql.query<{ wallpaper_id: string }>(
      `select i.wallpaper_id from board_items i join boards b on b.id = i.board_id
        where b.id = $1 and b.user_id = $2`,
      [data.boardId, context.userId],
    );
    await sql.query(`delete from boards where id = $1 and user_id = $2`, [data.boardId, context.userId]);
    // Items still on another of this person's boards stay counted.
    if (items.length) {
      await sql.query(
        `update wallpapers w set favorite_count = greatest(w.favorite_count - 1, 0)
          where w.id = any($1)
            and not exists (select 1 from board_items i join boards b on b.id = i.board_id
                             where b.user_id = $2 and i.wallpaper_id = w.id)`,
        [items.map((row) => row.wallpaper_id), context.userId],
      );
    }
    return { ok: true as const };
  });

/** Add a wallpaper to a board, or take it off if it is already there. */
export const toggleBoardItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ boardId: boardIdSchema, wallpaperId: z.string().max(200) }))
  .handler(async ({ context, data }) => {
    if (!(await ownBoard(data.boardId, context.userId))) return { ok: false as const, message: "Board not found." };
    const sql = await getSql();
    const removed = await sql.query<{ wallpaper_id: string }>(
      `delete from board_items where board_id = $1 and wallpaper_id = $2 returning wallpaper_id`,
      [data.boardId, data.wallpaperId],
    );
    if (removed[0]) {
      await sql.query(`update boards set updated_at = now() where id = $1`, [data.boardId]);
      await adjustSaveCount(data.wallpaperId, true, await savedAnywhere(context.userId, data.wallpaperId));
      return { ok: true as const, saved: false };
    }
    const before = await savedAnywhere(context.userId, data.wallpaperId);
    const count = await sql.query<{ n: number }>(`select count(*)::int as n from board_items where board_id = $1`, [data.boardId]);
    if ((Number(count[0]?.n) || 0) >= BOARD_LIMITS.itemsPerBoard) {
      return { ok: false as const, message: `A board holds up to ${BOARD_LIMITS.itemsPerBoard} items.` };
    }
    const added = await sql.query<{ wallpaper_id: string }>(
      `insert into board_items (board_id, wallpaper_id)
       select $1, w.id from wallpapers w where w.id = $2 and w.status = 'approved'
       on conflict do nothing
       returning wallpaper_id`,
      [data.boardId, data.wallpaperId],
    );
    if (!added[0]) return { ok: false as const, message: "That wallpaper isn't available." };
    await sql.query(`update boards set updated_at = now() where id = $1`, [data.boardId]);
    await adjustSaveCount(data.wallpaperId, before, true);
    return { ok: true as const, saved: true };
  });

/**
 * One board and a page of its items. The owner always sees it; anyone else
 * only when it is public. A private board reads as not found to others, so
 * its existence isn't revealed.
 */
export const getBoard = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ boardId: boardIdSchema, offset: z.number().int().min(0).max(10_000).optional() }))
  .handler(async ({ context, data }): Promise<BoardPage | null> => {
    const userId = context.userId ?? null;
    const sql = await getSql();
    const boards = await sql.query<{ id: string; user_id: string; name: string; is_public: boolean }>(
      `select id, user_id, name, is_public from boards where id = $1`,
      [data.boardId],
    );
    const board = boards[0];
    if (!board) return null;
    const isOwner = Boolean(userId) && board.user_id === userId;
    if (!isOwner && !board.is_public) return null;
    const offset = data.offset ?? 0;
    const [rows, total] = await Promise.all([
      sql.query<{ wallpaper_id: string }>(
        `select i.wallpaper_id from board_items i join wallpapers w on w.id = i.wallpaper_id
          where i.board_id = $1 and w.status = 'approved'
          order by i.created_at desc limit ${PAGE} offset $2`,
        [board.id, offset],
      ),
      sql.query<{ n: number }>(
        `select count(*)::int as n from board_items i join wallpapers w on w.id = i.wallpaper_id
          where i.board_id = $1 and w.status = 'approved'`,
        [board.id],
      ),
    ]);
    const items = await cardsFor(
      rows.map((row) => row.wallpaper_id),
      userId,
    );
    return {
      id: board.id,
      name: board.name,
      isPublic: board.is_public,
      isOwner,
      count: Number(total[0]?.n) || 0,
      items,
      offset: offset + rows.length,
      hasMore: rows.length === PAGE,
    };
  });
