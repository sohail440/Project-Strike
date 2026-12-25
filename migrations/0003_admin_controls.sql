ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS is_banned boolean NOT NULL DEFAULT false;
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS ban_reason text;
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS banned_at timestamptz;
