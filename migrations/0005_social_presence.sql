ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
CREATE INDEX IF NOT EXISTS player_profiles_last_seen_idx ON player_profiles(last_seen_at);