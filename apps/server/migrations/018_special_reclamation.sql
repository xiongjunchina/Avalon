-- Keep each former template and its primary key for closed rooms. Reissuing the
-- public number always creates a separate template, never a new historical owner.
ALTER TABLE dedicated_rooms
  ADD COLUMN reclaimed_at timestamptz,
  ALTER COLUMN manager_id DROP NOT NULL,
  ADD CONSTRAINT dedicated_room_ownership CHECK ((manager_id IS NULL) = (reclaimed_at IS NOT NULL)),
  DROP CONSTRAINT dedicated_rooms_code_key;
CREATE UNIQUE INDEX dedicated_room_current_code ON dedicated_rooms(code) WHERE manager_id IS NOT NULL;
CREATE INDEX dedicated_room_reclaimed_code ON dedicated_rooms(code) WHERE manager_id IS NULL;

-- Mark the original grant, and distinguish automatic replacement from a grant.
ALTER TABLE player_code_audit
  ADD COLUMN reclaimed_at timestamptz,
  ADD COLUMN is_reclaim boolean NOT NULL DEFAULT false;
