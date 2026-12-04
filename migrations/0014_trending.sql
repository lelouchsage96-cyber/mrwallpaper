create index if not exists wallpaper_views_wp_time_idx
  on wallpaper_views (wallpaper_id, viewed_at desc);

-- Sample views so Trending Now has heat, not only all-time downloads.
-- The demo wallpapers these point at were removed from 0003_seed.sql, so only
-- rows whose wallpaper still exists are inserted; on a fresh local
-- database this inserts nothing instead of failing the foreign key.
insert into wallpaper_views (id, user_id, wallpaper_id, viewed_at)
select v.id, v.user_id, v.wallpaper_id, v.viewed_at
from (
  select
    'seed-view-' || g::text as id,
    'seed-ops' as user_id,
    (array[
      'ridge-line','paper-moon','quiet-orbit','after-rain-sky','silent-satellite',
      'true-black','soft-lock','late-grid','be-still','low-light',
      'night-circuit','film-dust','still-water','harbour-hour','one-line','lock-dune'
    ])[1 + (g % 16)] as wallpaper_id,
    now() - ((g % 5) * interval '1 day') - ((g % 18) * interval '1 hour') - ((g % 50) * interval '1 minute') as viewed_at
  from generate_series(1, 420) as g
) v
where exists (select 1 from wallpapers w where w.id = v.wallpaper_id)
on conflict (id) do nothing;
