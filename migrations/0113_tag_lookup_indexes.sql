-- Tag lookups had no supporting index.
--
-- "More like this" resolves the source wallpaper's tags, then finds every other
-- wallpaper carrying them. Both halves were sequential scans: `tags` was read in
-- full to match ~8 names (10,091 rows discarded per call), and `wallpaper_tags`
-- was read in full to join by tag_id. Cumulative statistics showed 1.23 billion
-- tuples read from wallpaper_tags and 926 million from tags.
--
-- Small tables, so a plain CREATE INDEX is a matter of milliseconds; no
-- CONCURRENTLY needed, and it stays safe inside the migration's transaction.

-- Join direction used by tag_matches: tag -> wallpapers carrying it. The
-- primary key is (wallpaper_id, tag_id), which cannot serve this direction.
create index if not exists wallpaper_tags_tag_idx
  on wallpaper_tags (tag_id, wallpaper_id);

-- Tag names are matched case-insensitively, so the expression needs its own
-- index; tags_slug_key does not apply to `lower(name)`.
create index if not exists tags_lower_name_idx
  on tags (lower(name));
