-- Schema only. Existing accounts and historical games are never swept on upgrade.
ALTER TABLE rooms ALTER COLUMN host_id DROP NOT NULL;
ALTER TABLE rooms ADD CONSTRAINT active_room_has_host CHECK (phase = 'closed' OR host_id IS NOT NULL);
ALTER TABLE users ADD COLUMN nickname_changed_at timestamptz;
ALTER TABLE users ADD COLUMN avatar_changed_at timestamptz;

-- Retain a delivery digest and outcome. Only unresolved work needs a link to a player.
CREATE TABLE privacy_requests (
  id text PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('wechat','self','admin')),
  action text NOT NULL,
  revoke_info text,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL CHECK(status IN ('review','deferred','done','no_match','superseded')),
  outcome text,
  resolved_at timestamptz
);
CREATE INDEX privacy_open ON privacy_requests(received_at) WHERE status IN ('review','deferred');
CREATE INDEX privacy_by_user ON privacy_requests(user_id) WHERE user_id IS NOT NULL;

-- Include uploads that never became a profile picture, even when a moderation result was cached.
CREATE TABLE privacy_avatar_uploads (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_id text NOT NULL REFERENCES content_safety_images(id) ON DELETE CASCADE,
  source text NOT NULL CHECK(source IN ('custom','wechat')),
  PRIMARY KEY(user_id,image_id,source)
);
CREATE INDEX privacy_by_image ON privacy_avatar_uploads(image_id);
