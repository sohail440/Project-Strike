-- Project Strike: Supabase RLS hardening
-- Run once in Supabase SQL Editor after schema.sql.
-- All writes are intended to go through authenticated server API routes using SUPABASE_SECRET_KEY.
-- This migration is safe to re-run and does not delete tables or player data.

do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'player_profiles','match_history','friend_requests','player_friends',
        'player_blocks','parties','party_members','party_invites'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- Authenticated players may read only their own profile and match history.
create policy "read own player profile"
  on public.player_profiles for select to authenticated
  using (auth.uid() = user_id);

create policy "read own match history"
  on public.match_history for select to authenticated
  using (auth.uid() = user_id);

-- No client-side INSERT/UPDATE/DELETE policies are intentionally created.
-- Social data and all profile/match mutations must be handled by trusted server APIs.
-- The server uses SUPABASE_SECRET_KEY; never expose that key in browser code.

-- Prevent accidental broad table grants from becoming a future bypass when policies change.
revoke insert, update, delete, truncate, references, trigger
  on public.player_profiles, public.match_history, public.friend_requests,
     public.player_friends, public.player_blocks, public.parties,
     public.party_members, public.party_invites
  from anon, authenticated;

grant select on public.player_profiles, public.match_history to authenticated;
