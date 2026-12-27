-- Only open sessions need a deadline. Existing results and participants are immutable here.
ALTER TABLE rooms ADD COLUMN recycle_at timestamptz;

CREATE FUNCTION schedule_room_recycling() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.recycle_at := CASE
    WHEN NEW.phase = 'closed' OR NEW.offline_since IS NULL THEN NULL
    WHEN NEW.phase = 'playing' THEN NEW.offline_since + interval '60 minutes'
    WHEN NEW.phase = 'waiting' AND EXISTS (
      SELECT 1 FROM room_members WHERE room_id = NEW.id OFFSET 1
    ) THEN NEW.offline_since + interval '15 minutes'
    ELSE NEW.offline_since + interval '5 minutes'
  END;
  RETURN NEW;
END $$;
CREATE TRIGGER room_recycling BEFORE INSERT OR UPDATE OF phase, offline_since ON rooms
  FOR EACH ROW EXECUTE FUNCTION schedule_room_recycling();

UPDATE rooms SET offline_since = offline_since WHERE phase <> 'closed' AND offline_since IS NOT NULL;
CREATE INDEX rooms_due ON rooms(recycle_at, id) WHERE recycle_at IS NOT NULL;
CREATE INDEX rooms_open_created ON rooms(created_at DESC, id DESC) WHERE phase <> 'closed';
CREATE INDEX room_members_lease ON room_members(last_seen_at, room_id) WHERE connection_id IS NOT NULL;
CREATE INDEX room_members_away ON room_members(disconnected_at, room_id) WHERE connection_id IS NULL;
CREATE INDEX rooms_code_history ON rooms(code,created_at DESC);

-- Independent of the host account, including empty sessions removed during account cleanup.
CREATE TABLE room_code_cooldowns (code text PRIMARY KEY, reuse_at timestamptz NOT NULL);
CREATE INDEX room_code_reuse ON room_code_cooldowns(reuse_at);
INSERT INTO room_code_cooldowns(code,reuse_at)
  SELECT code, max(closed_at) + interval '24 hours' FROM rooms
  WHERE phase = 'closed' AND closed_at > now() - interval '24 hours'
  GROUP BY code;
