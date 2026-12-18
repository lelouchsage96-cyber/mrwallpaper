-- Wallpaper requests and feedback sent from the public "Request a wallpaper"
-- page. Read in the admin under Requests.

create table if not exists wallpaper_requests (
  id text primary key,
  kind text not null check (kind in ('request', 'feedback')),
  topic text not null default '',
  message text not null,
  email text not null default '',
  user_id text,
  sender_key text not null default '',
  status text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  created_at timestamptz not null default now()
);

create index if not exists wallpaper_requests_status_idx on wallpaper_requests (status, created_at desc);
create index if not exists wallpaper_requests_sender_idx on wallpaper_requests (sender_key, created_at desc);
