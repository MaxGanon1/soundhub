-- SoundHub v1.3.0 — Hardened Supabase Schema (E2EE Chat, Friends, Live Activity)
-- Run this entire script once in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Security model:
--   1. All tables enforce Row Level Security (RLS) including FORCE ROW LEVEL SECURITY.
--   2. Direct messages are End-to-End Encrypted (ECDH P-256 + HKDF-SHA256 + AES-256-GCM) on clients.
--      The database stores ONLY ciphertext + IV + sender public JWK.
--   3. Private keys are backed up strictly encrypted with user password / recovery code (PBKDF2-SHA256).
--   4. Only accepted, unblocked friends can read each other's listening activity or send messages.
--   5. Database-level rate limit trigger prevents message flooding (max 25 msgs / 60s).

create extension if not exists pgcrypto;

-- ─── Profiles ──────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 160),
  avatar_data text check (
    avatar_data is null
    or (avatar_data like 'data:image/webp;base64,%' and octet_length(avatar_data) <= 120000)
  ),
  public_key_jwk jsonb not null,
  share_activity boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_username_lower on public.profiles (lower(username));

-- ─── Encrypted Private Key Backups ─────────────────────────────────────────────
create table if not exists public.user_key_backups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_jwk text not null check (octet_length(encrypted_jwk) between 1 and 8000),
  iv text not null check (char_length(iv) between 12 and 32),
  salt text not null check (char_length(salt) between 16 and 64),
  iterations int not null default 310000 check (iterations >= 100000 and iterations <= 1000000),
  recovery_encrypted_jwk text check (recovery_encrypted_jwk is null or octet_length(recovery_encrypted_jwk) <= 8000),
  recovery_iv text check (recovery_iv is null or char_length(recovery_iv) between 12 and 32),
  recovery_salt text check (recovery_salt is null or char_length(recovery_salt) between 16 and 64),
  updated_at timestamptz not null default now()
);

-- ─── Friendships ───────────────────────────────────────────────────────────────
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

create unique index if not exists idx_friendships_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- ─── Blocks ────────────────────────────────────────────────────────────────────
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ─── Listening Activity ("Now Playing") ────────────────────────────────────────
create table if not exists public.listening_activity (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  is_playing boolean not null default false,
  track_id text check (track_id is null or char_length(track_id) <= 120),
  track_source text check (track_source is null or track_source in ('youtube', 'soundcloud', 'spotify', 'local')),
  track_title text check (track_title is null or char_length(track_title) <= 160),
  track_artist text check (track_artist is null or char_length(track_artist) <= 160),
  track_cover text check (track_cover is null or (track_cover like 'https://%' and char_length(track_cover) <= 500)),
  track_source_url text check (track_source_url is null or (track_source_url like 'https://%' and char_length(track_source_url) <= 500)),
  track_duration int default 0 check (track_duration is null or (track_duration >= 0 and track_duration <= 86400)),
  updated_at timestamptz not null default now()
);

-- ─── End-to-End Encrypted Messages ─────────────────────────────────────────────
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  ciphertext text not null check (octet_length(ciphertext) between 1 and 12000),
  iv text not null check (char_length(iv) between 12 and 32),
  sender_pub_jwk jsonb not null,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create index if not exists idx_messages_conversation
  on public.messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);

-- ─── Helper Functions (SECURITY DEFINER, locked search_path) ───────────────────
create or replace function public.is_blocked_pair(u1 uuid, u2 uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = u1 and b.blocked_id = u2)
       or (b.blocker_id = u2 and b.blocked_id = u1)
  );
$$;

create or replace function public.are_friends(u1 uuid, u2 uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not public.is_blocked_pair(u1, u2)
     and exists (
       select 1 from public.friendships f
       where f.status = 'accepted'
         and (
           (f.requester_id = u1 and f.addressee_id = u2)
           or (f.requester_id = u2 and f.addressee_id = u1)
         )
     );
$$;

-- ─── Anti-Flood Rate Limit Trigger (max 25 messages / 60s) ────────────────────
create or replace function public.enforce_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_count int;
begin
  select count(*) into recent_count
  from public.messages
  where sender_id = new.sender_id
    and created_at > now() - interval '60 seconds';

  if recent_count >= 25 then
    raise exception 'Rate limit exceeded (max 25 messages per minute)';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_messages_rate_limit on public.messages;
create trigger trg_messages_rate_limit
  before insert on public.messages
  for each row execute function public.enforce_message_rate_limit();

-- ─── updated_at Helper Trigger ─────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_friendships_updated on public.friendships;
create trigger trg_friendships_updated before update on public.friendships
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_key_backups_updated on public.user_key_backups;
create trigger trg_key_backups_updated before update on public.user_key_backups
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_activity_updated on public.listening_activity;
create trigger trg_activity_updated before update on public.listening_activity
  for each row execute function public.touch_updated_at();

-- ─── Enable & Force RLS ────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.user_key_backups enable row level security;
alter table public.user_key_backups force row level security;

alter table public.friendships enable row level security;
alter table public.friendships force row level security;

alter table public.blocks enable row level security;
alter table public.blocks force row level security;

alter table public.listening_activity enable row level security;
alter table public.listening_activity force row level security;

alter table public.messages enable row level security;
alter table public.messages force row level security;

-- ─── RLS Policies: profiles ────────────────────────────────────────────────────
drop policy if exists profiles_select_auth on public.profiles;
create policy profiles_select_auth on public.profiles
  for select to authenticated
  using (true);

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ─── RLS Policies: user_key_backups ────────────────────────────────────────────
drop policy if exists key_backups_all_self on public.user_key_backups;
create policy key_backups_all_self on public.user_key_backups
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ─── RLS Policies: blocks ──────────────────────────────────────────────────────
drop policy if exists blocks_all_self on public.blocks;
create policy blocks_all_self on public.blocks
  for all to authenticated
  using (auth.uid() = blocker_id)
  with check (auth.uid() = blocker_id);

-- ─── RLS Policies: friendships ─────────────────────────────────────────────────
drop policy if exists friendships_select_participant on public.friendships;
create policy friendships_select_participant on public.friendships
  for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));

drop policy if exists friendships_insert_request on public.friendships;
create policy friendships_insert_request on public.friendships
  for insert to authenticated
  with check (
    auth.uid() = requester_id
    and status = 'pending'
    and not public.is_blocked_pair(requester_id, addressee_id)
  );

drop policy if exists friendships_update_accept on public.friendships;
create policy friendships_update_accept on public.friendships
  for update to authenticated
  using (auth.uid() = addressee_id and status = 'pending')
  with check (
    auth.uid() = addressee_id
    and status = 'accepted'
    and not public.is_blocked_pair(requester_id, addressee_id)
  );

drop policy if exists friendships_delete_participant on public.friendships;
create policy friendships_delete_participant on public.friendships
  for delete to authenticated
  using (auth.uid() in (requester_id, addressee_id));

-- ─── RLS Policies: listening_activity ──────────────────────────────────────────
drop policy if exists activity_select_friends on public.listening_activity;
create policy activity_select_friends on public.listening_activity
  for select to authenticated
  using (
    auth.uid() = user_id
    or (
      public.are_friends(auth.uid(), user_id)
      and exists (
        select 1 from public.profiles p
        where p.id = user_id and p.share_activity = true
      )
    )
  );

drop policy if exists activity_insert_self on public.listening_activity;
create policy activity_insert_self on public.listening_activity
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists activity_update_self on public.listening_activity;
create policy activity_update_self on public.listening_activity
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists activity_delete_self on public.listening_activity;
create policy activity_delete_self on public.listening_activity
  for delete to authenticated
  using (auth.uid() = user_id);

-- ─── RLS Policies: messages (E2EE, friends-only, no UPDATE) ────────────────────
drop policy if exists messages_select_participant on public.messages;
create policy messages_select_participant on public.messages
  for select to authenticated
  using (auth.uid() in (sender_id, recipient_id));

drop policy if exists messages_insert_friend on public.messages;
create policy messages_insert_friend on public.messages
  for insert to authenticated
  with check (
    auth.uid() = sender_id
    and public.are_friends(sender_id, recipient_id)
  );

drop policy if exists messages_delete_sender on public.messages;
create policy messages_delete_sender on public.messages
  for delete to authenticated
  using (auth.uid() = sender_id);

-- ─── Realtime Publication ──────────────────────────────────────────────────────
do $$
begin
  alter publication supabase_realtime add table public.friendships;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.listening_activity;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

-- ─── Explicit API Grants ───────────────────────────────────────────────────────
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.user_key_backups,
  public.friendships,
  public.blocks,
  public.listening_activity,
  public.messages
to authenticated;

-- ─── Safe Username Availability Check (returns only boolean) ───────────────────
create or replace function public.is_username_available(uname text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles where lower(username) = lower(trim(uname))
  );
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;

-- ─── Cloud Library Sync (Liked Tracks & Playlists across PC & Mobile) ──────────
create table if not exists public.user_library_sync (
  user_id uuid primary key references auth.users(id) on delete cascade,
  liked_tracks jsonb not null default '[]'::jsonb,
  playlists jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_library_sync_updated on public.user_library_sync;
create trigger trg_library_sync_updated before update on public.user_library_sync
  for each row execute function public.touch_updated_at();

alter table public.user_library_sync enable row level security;
alter table public.user_library_sync force row level security;

drop policy if exists library_sync_all_self on public.user_library_sync;
create policy library_sync_all_self on public.user_library_sync
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.user_library_sync to authenticated;

-- ─── Rich Profiles & Wall Comments (v1.3.7) ──────────────────────────────────
alter table public.profiles
  add column if not exists banner_preset text not null default 'purple',
  add column if not exists banner_data text check (
    banner_data is null
    or (banner_data like 'data:image/webp;base64,%' and octet_length(banner_data) <= 220000)
  ),
  add column if not exists profile_accent text check (
    profile_accent is null or profile_accent ~ '^#[0-9a-fA-F]{6}$'
  ),
  add column if not exists status_text text not null default '' check (char_length(status_text) <= 80),
  add column if not exists favorite_artists jsonb not null default '[]'::jsonb;

create table if not exists public.profile_comments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_profile_comments_profile
  on public.profile_comments (profile_id, created_at desc);

create or replace function public.enforce_comment_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare recent_count int;
begin
  select count(*) into recent_count from public.profile_comments
  where author_id = new.author_id and created_at > now() - interval '60 seconds';
  if recent_count >= 15 then
    raise exception 'Rate limit exceeded (max 15 comments per minute)';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profile_comments_rate_limit on public.profile_comments;
create trigger trg_profile_comments_rate_limit
  before insert on public.profile_comments
  for each row execute function public.enforce_comment_rate_limit();

alter table public.profile_comments enable row level security;
alter table public.profile_comments force row level security;

drop policy if exists profile_comments_select_auth on public.profile_comments;
create policy profile_comments_select_auth on public.profile_comments
  for select to authenticated
  using (
    not public.is_blocked_pair(auth.uid(), profile_id)
    and not public.is_blocked_pair(auth.uid(), author_id)
  );

drop policy if exists profile_comments_insert_auth on public.profile_comments;
create policy profile_comments_insert_auth on public.profile_comments
  for insert to authenticated
  with check (
    auth.uid() = author_id
    and not public.is_blocked_pair(auth.uid(), profile_id)
  );

drop policy if exists profile_comments_delete_owner_or_author on public.profile_comments;
create policy profile_comments_delete_owner_or_author on public.profile_comments
  for delete to authenticated
  using (auth.uid() = author_id or auth.uid() = profile_id);

grant select, insert, delete on public.profile_comments to authenticated;
