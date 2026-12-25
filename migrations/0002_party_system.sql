CREATE TABLE IF NOT EXISTS parties (
 id BIGSERIAL PRIMARY KEY,
 leader_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS party_members (
 party_id BIGINT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL,
 joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(party_id,user_id)
);
ALTER TABLE party_invites ADD COLUMN IF NOT EXISTS party_id BIGINT REFERENCES parties(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS party_members_user_idx ON party_members(user_id);
CREATE INDEX IF NOT EXISTS party_invites_recipient_idx ON party_invites(recipient_id,status);
