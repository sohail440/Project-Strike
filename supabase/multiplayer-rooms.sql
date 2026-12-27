-- Project Strike: private COOP and CUSTOM multiplayer rooms
create table if not exists public.game_rooms (
 id uuid primary key default gen_random_uuid(),
 room_code text not null unique,
 host_id uuid not null references auth.users(id) on delete cascade,
 mode text not null check(mode in ('COOP','CUSTOM')),
 team_size integer not null check(team_size in (1,2,3,5)),
 status text not null default 'open' check(status in ('open','starting','closed')),
 settings jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 started_at timestamptz
);
create table if not exists public.game_room_players (
 room_id uuid not null references public.game_rooms(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 team text not null default 'alpha' check(team in ('alpha','bravo')),
 ready boolean not null default false,
 joined_at timestamptz not null default now(),
 primary key(room_id,user_id)
);
create index if not exists game_room_players_user_idx on public.game_room_players(user_id);
create index if not exists game_rooms_code_status_idx on public.game_rooms(room_code,status);
alter table public.game_rooms enable row level security;
alter table public.game_room_players enable row level security;
drop policy if exists "room participants can read rooms" on public.game_rooms;
create policy "room participants can read rooms" on public.game_rooms for select to authenticated using (host_id=auth.uid() or exists(select 1 from public.game_room_players p where p.room_id=id and p.user_id=auth.uid()));
drop policy if exists "authenticated users can create own rooms" on public.game_rooms;
create policy "authenticated users can create own rooms" on public.game_rooms for insert to authenticated with check(host_id=auth.uid());
drop policy if exists "room participants can read players" on public.game_room_players;
create policy "room participants can read players" on public.game_room_players for select to authenticated using (user_id=auth.uid() or exists(select 1 from public.game_room_players p where p.room_id=room_id and p.user_id=auth.uid()));
drop policy if exists "players can join as themselves" on public.game_room_players;
create policy "players can join as themselves" on public.game_room_players for insert to authenticated with check(user_id=auth.uid());
drop policy if exists "players can update own ready state" on public.game_room_players;
create policy "players can update own ready state" on public.game_room_players for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists "players can leave own rooms" on public.game_room_players;
create policy "players can leave own rooms" on public.game_room_players for delete to authenticated using(user_id=auth.uid());
grant usage on schema public to service_role;
grant all privileges on table public.game_rooms,public.game_room_players to service_role;