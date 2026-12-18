-- Boards: named, optionally public lists of saved wallpapers and PFPs,
-- alongside the single Favorites list.

create table if not exists boards (
  id text primary key,
  user_id text not null,
  name text not null,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists boards_user_idx on boards (user_id, updated_at desc);

create table if not exists board_items (
  board_id text not null references boards(id) on delete cascade,
  wallpaper_id text not null references wallpapers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (board_id, wallpaper_id)
);

create index if not exists board_items_board_idx on board_items (board_id, created_at desc);
create index if not exists board_items_wallpaper_idx on board_items (wallpaper_id);
