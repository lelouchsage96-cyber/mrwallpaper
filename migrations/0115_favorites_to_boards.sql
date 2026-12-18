-- Favorites are replaced by boards. Each person's favorites move into a
-- private board named "Favorites", keeping the order they were saved in.
-- The favorites table is left in place, unused, as a backup of the old data.
--
-- Board ids use the same alphabet as the app (no 0, 1, l or o): an md5 hex
-- digit is 0-9 or a-f, and 0 and 1 are swapped for q and r.

insert into boards (id, user_id, name, is_public, created_at, updated_at)
select translate(substr(md5(f.user_id || ':favorites-board'), 1, 12), '01', 'qr'),
       f.user_id,
       'Favorites',
       false,
       min(f.created_at),
       max(f.created_at)
  from favorites f
 where not exists (select 1 from boards b where b.user_id = f.user_id and b.name = 'Favorites')
 group by f.user_id
on conflict (id) do nothing;

insert into board_items (board_id, wallpaper_id, created_at)
select b.id, f.wallpaper_id, f.created_at
  from favorites f
  join boards b on b.user_id = f.user_id and b.name = 'Favorites'
on conflict do nothing;

-- favorite_count is left as it is. It now means "people who saved this to
-- a board"; each person's favorites became exactly one board, so the count
-- already matches, and any count carried over from elsewhere is kept.
