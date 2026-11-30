-- Season rings: one summary per season of a plant's life, for the growth rings.
--
-- Deliberately a column of its own rather than entries in `event_log`: the log
-- is compacted at `world.event_log_compaction_threshold` and deleted with this
-- row on death, so a ring kept there would lose exactly the oldest years a
-- legacy plant is worth reading. The summary is fed by the log's own append
-- path, so it is the same events, counted once.

ALTER TABLE world_plants
    ADD COLUMN IF NOT EXISTS season_rings JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN world_plants.season_rings IS
    'SeasonRing[]: per-season growth, damage, uproot, reroot and tier counts, bounded by world.season_rings_max';