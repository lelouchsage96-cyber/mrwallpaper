-- Moderators an admin has let into the private mockup page (/mockups).
-- Admins always have access and need no row here.

create table if not exists mockup_access (
  user_id text primary key,
  granted_by text not null,
  created_at timestamptz not null default now()
);
