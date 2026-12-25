ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS game_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS player_profiles_game_id_unique ON player_profiles (lower(game_id)) WHERE game_id IS NOT NULL;
