import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { optionalAuthMiddleware } from "./optional-auth";
import { fetchCardsByIds, fetchPfpCardsByIds } from "./queries";
import { BOARD_LIMITS, boardIdIsValid, cleanBoardName, newBoardId } from "@/lib/boards";
import { resolveThumb } from "@/lib/media";
import type { ProOffer, ProPeek } from "@/lib/pro/catalog";
import type { FavoriteItem } from "@/lib/types";
import { proDesignId } from "@/lib/pro/shelf";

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
  items: BoardItem[];
  offset: number;
  hasMore: boolean;
};

/** `locked`: early access or a Pro design that its owner can't open now. */
export type BoardItem = FavoriteItem & { locked?: ProPeek & { pack: string } & ProOffer };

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

async function cardsFor(ids: string[], userId: string | null): Promise<FavoriteItem[]> {
  const [wallpapers, pfps] = await Promise.all([fetchCardsByIds(ids, userId), fetchPfpCardsByIds(ids, userId)]);
  const byId = new Map<string, FavoriteItem>([
    ...wallpapers.map((item) => [item.id, { ...item, contentType: "wallpaper" as const }] as const),
    ...pfps.map((item) => [item.id, { ...item, contentType: "pfp" as const }] as const),
  ]);
  return ids.map((id) => byId.get(id)).filter((item): item is FavoriteItem => Boolean(item));
}

const shelf = () => import("./pro-boards.server");

/** The caller's boards, newest activity first. With `wallpaperId`, each board
 * says whether that wallpaper is on it (for the "Save to board" sheet). */
export const listMyBoards = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ wallpaperId: z.string().max(200).optional() }).optional())
  .handler(async ({ context, data }): Promise<BoardSummary[]> => {
    const sql = await getSql();
    const held = await (await shelf()).heldFor(context.userId);
    const rows = await sql.query<SummaryRow>(
      `select b.id, b.name, b.is_public,
              (select count(*)::int from board_items i join wallpapers w on w.id = i.wallpaper_id
                where i.board_id = b.id and (w.status = 'approved' or w.id = any($3::text[]))) as count,
              (select coalesce(json_agg(x), '[]'::json) from (
                 select w.id, w.slug,
                        (select a.path from wallpaper_assets a where a.wallpaper_id = w.id and a.kind = 'thumbnail' limit 1) as path
                   from board_items i join wallpapers w on w.id = i.wallpaper_id
                  where i.board_id = b.id and (w.status = 'approved' or w.id = any($3::text[]))
                  order by i.created_at desc limit 4) x) as covers,
              ($2::text is not null and exists(select 1 from board_items i where i.board_id = b.id and i.wallpaper_id = $2)) as contains
         from boards b
        where b.user_id = $1
        order by b.updated_at desc
        limit ${BOARD_LIMITS.boardsPerUser}`,
      [context.userId, data?.wallpaperId ?? null, held.earlyIds],
    );
    const design = data?.wallpaperId ? proDesignId(data.wallpaperId) : null;
    return rows.map((row) => {
      const designs = held.onBoard(row.id);
      return {
        id: row.id,
        name: row.name,
        isPublic: row.is_public,
        count: (Number(row.count) || 0) + designs.length,
        covers: [
          ...designs.map(held.cover),
          // The public address of an early one is never given away.
          ...parseCovers(row.covers).map((cover) => held.cover(cover.id) ?? resolveThumb(cover.id, cover.path, cover.slug)),
        ]
          .filter((cover): cover is string => Boolean(cover))
          .slice(0, 4),
        ...(data?.wallpaperId ? { contains: design ? designs.includes(data.wallpaperId) : Boolean(row.contains) } : {}),
      };
    });
  });

/**
 * Each query on the Worker opens its own database connection, so the board
 * writes below are single statements: one round trip instead of four to six.
 */
export const createBoard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ name: nameSchema, wallpaperId: z.string().max(200).optional() }))
  .handler(async ({ context, data }) => {
    const name = cleanBoardName(data.name);
    if (!name) return { ok: false as const, message: "Give your board a name." };
    const sql = await getSql();
    const id = newBoardId();
    const design = data.wallpaperId ? proDesignId(data.wallpaperId) : null;
    const held = data.wallpaperId ? await (await shelf()).heldFor(context.userId) : null;
    if (design && !held?.mayAdd(data.wallpaperId!)) return { ok: false as const, message: "That wallpaper isn’t available." };
    // Insert the board (under the per-person cap), put the wallpaper on it,
    // and count the save if this person had it on no other board yet.
    const rows = await sql.query<{ created: number; added: number }>(
      `with was as (
         select exists(select 1 from board_items i join boards b on b.id = i.board_id
                        where b.user_id = $2 and i.wallpaper_id = $4::text) as saved
       ),
       ins as (
         insert into boards (id, user_id, name)
         select $1, $2, $3
          where (select count(*) from boards where user_id = $2) < $5
         returning id
       ),
       item as (
         insert into board_items (board_id, wallpaper_id)
         select ins.id, w.id from ins, wallpapers w
          where $4::text is not null and w.id = $4::text and (w.status = 'approved' or w.id = any($6::text[]))
         on conflict do nothing
         returning wallpaper_id
       ),
       bump as (
         update wallpapers set favorite_count = favorite_count + 1
          where id in (select wallpaper_id from item) and not (select saved from was)
         returning id
       )
       select (select count(*) from ins)::int as created, (select count(*) from item)::int as added`,
      [id, context.userId, name, design ? null : (data.wallpaperId ?? null), BOARD_LIMITS.boardsPerUser, held?.pro ? held.earlyIds : []],
    );
    if (!Number(rows[0]?.created)) {
      return { ok: false as const, message: `You can have up to ${BOARD_LIMITS.boardsPerUser} boards.` };
    }
    if (design) await held!.put(id, design);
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
    // One statement: delete the board (its items go with it) and lower the
    // save count of wallpapers that are on none of this person's other boards.
    // Every part sees the data from before the delete, hence `b.id <> $1`.
    const rows = await sql.query<{ deleted: number }>(
      `with mine as (
         select id from boards where id = $1 and user_id = $2
       ),
       gone as (
         select i.wallpaper_id from board_items i join mine on mine.id = i.board_id
       ),
       del as (
         delete from boards b using mine where b.id = mine.id returning b.id
       ),
       dec as (
         update wallpapers w set favorite_count = greatest(w.favorite_count - 1, 0)
          where w.id in (select wallpaper_id from gone)
            and not exists (select 1 from board_items i join boards b on b.id = i.board_id
                             where b.user_id = $2 and b.id <> $1 and i.wallpaper_id = w.id)
         returning w.id
       )
       select (select count(*) from del)::int as deleted`,
      [data.boardId, context.userId],
    );
    if (!Number(rows[0]?.deleted)) return { ok: false as const, message: "Board not found." };
    await (await shelf()).forgetBoard(context.userId, data.boardId);
    return { ok: true as const };
  });

/** Add a wallpaper to a board, or take it off if it is already there. */
export const toggleBoardItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ boardId: boardIdSchema, wallpaperId: z.string().max(200) }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const design = proDesignId(data.wallpaperId);
    if (design) {
      const held = await (await shelf()).heldFor(context.userId);
      const on = held.onBoard(data.boardId).includes(data.wallpaperId);
      if (!on && !held.mayAdd(data.wallpaperId)) return { ok: false as const, message: "That wallpaper isn’t available." };
      if (!on && held.onBoard(data.boardId).length >= BOARD_LIMITS.itemsPerBoard) {
        return { ok: false as const, message: `A board holds up to ${BOARD_LIMITS.itemsPerBoard} items.` };
      }
      const owned = await sql.query<{ id: string }>(`update boards set updated_at = now() where id = $1 and user_id = $2 returning id`, [data.boardId, context.userId]);
      if (!owned[0]) return { ok: false as const, message: "Board not found." };
      await (on ? held.take(data.boardId, design) : held.put(data.boardId, design));
      return { ok: true as const, saved: !on };
    }
    // Take it off if it is on the board. The save count drops only when it is
    // on none of this person's other boards.
    const off = await sql.query<{ owned: number; removed: number }>(
      `with own as (
         select id from boards where id = $1 and user_id = $2
       ),
       del as (
         delete from board_items i using own
          where i.board_id = own.id and i.wallpaper_id = $3
         returning i.wallpaper_id
       ),
       touch as (
         update boards set updated_at = now()
          where id in (select id from own) and exists (select 1 from del)
         returning id
       ),
       dec as (
         update wallpapers set favorite_count = greatest(favorite_count - 1, 0)
          where id = $3 and exists (select 1 from del)
            and not exists (select 1 from board_items i join boards b on b.id = i.board_id
                             where b.user_id = $2 and b.id <> $1 and i.wallpaper_id = $3)
         returning id
       )
       select (select count(*) from own)::int as owned, (select count(*) from del)::int as removed`,
      [data.boardId, context.userId, data.wallpaperId],
    );
    if (!Number(off[0]?.owned)) return { ok: false as const, message: "Board not found." };
    if (Number(off[0]?.removed)) return { ok: true as const, saved: false };

    // An early access wallpaper can go on a member's board like any other.
    const held = await (await shelf()).heldFor(context.userId);
    // Not on the board: put it on, under the size cap, and count the save if
    // it was on none of this person's boards before.
    const on = await sql.query<{ n: number; added: number }>(
      `with cnt as (
         select count(*)::int as n from board_items where board_id = $1
       ),
       was as (
         select exists(select 1 from board_items i join boards b on b.id = i.board_id
                        where b.user_id = $2 and i.wallpaper_id = $3) as saved
       ),
       ins as (
         insert into board_items (board_id, wallpaper_id)
         select b.id, w.id from boards b, wallpapers w
          where b.id = $1 and b.user_id = $2
            and w.id = $3 and (w.status = 'approved' or w.id = any($5::text[]))
            and (select n from cnt) < $4
         on conflict do nothing
         returning wallpaper_id
       ),
       touch as (
         update boards set updated_at = now()
          where id = $1 and exists (select 1 from ins)
         returning id
       ),
       inc as (
         update wallpapers set favorite_count = favorite_count + 1
          where id = $3 and exists (select 1 from ins) and not (select saved from was)
         returning id
       )
       select (select n from cnt) as n, (select count(*) from ins)::int as added`,
      [data.boardId, context.userId, data.wallpaperId, BOARD_LIMITS.itemsPerBoard, held.pro ? held.earlyIds : []],
    );
    if (Number(on[0]?.added)) return { ok: true as const, saved: true };
    if ((Number(on[0]?.n) || 0) >= BOARD_LIMITS.itemsPerBoard) {
      return { ok: false as const, message: `A board holds up to ${BOARD_LIMITS.itemsPerBoard} items.` };
    }
    return { ok: false as const, message: "That wallpaper isn't available." };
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
    // Only its owner sees early access and Pro designs on a board, shared or not.
    const held = isOwner ? await (await shelf()).heldFor(userId!) : null;
    const earlyIds = held?.earlyIds ?? [];
    const designs = held?.onBoard(board.id) ?? [];
    const [rows, total] = await Promise.all([
      sql.query<{ wallpaper_id: string }>(
        `select i.wallpaper_id from board_items i join wallpapers w on w.id = i.wallpaper_id
          where i.board_id = $1 and (w.status = 'approved' or w.id = any($3::text[]))
          order by i.created_at desc limit ${PAGE} offset $2`,
        [board.id, offset, earlyIds],
      ),
      sql.query<{ n: number }>(
        `select count(*)::int as n from board_items i join wallpapers w on w.id = i.wallpaper_id
          where i.board_id = $1 and (w.status = 'approved' or w.id = any($2::text[]))`,
        [board.id, earlyIds],
      ),
    ]);
    const ids = rows.map((row) => row.wallpaper_id);
    const plain = new Map((await cardsFor(ids.filter((id) => !earlyIds.includes(id)), userId)).map((item) => [item.id, item]));
    const items = [...(offset === 0 ? designs : []), ...ids]
      .map((id) => held?.item(id) ?? plain.get(id))
      .filter((item): item is BoardItem => Boolean(item));
    return {
      id: board.id,
      name: board.name,
      isPublic: board.is_public,
      isOwner,
      count: (Number(total[0]?.n) || 0) + designs.length,
      items,
      offset: offset + rows.length,
      hasMore: rows.length === PAGE,
    };
  });
