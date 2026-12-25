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

-- ─── Admin Panel, Badges, Timed Bans, Extra Usernames, Donators & Support (v1.4.0) ──

-- 1. Admins table (strictly locked, seeded to @crow only)
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner')),
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;
alter table public.app_admins force row level security;

drop policy if exists app_admins_select_self on public.app_admins;
create policy app_admins_select_self on public.app_admins
  for select to authenticated
  using (auth.uid() = user_id);

grant select on public.app_admins to authenticated;

create or replace function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null and exists (
    select 1 from public.app_admins a where a.user_id = uid
  );
$$;

grant execute on function public.is_admin(uuid) to authenticated;

-- 2. Badges, extra usernames (up to 4 extra + 1 primary = 5 total), and timed bans on profiles
alter table public.profiles
  add column if not exists badges text[] not null default '{}',
  add column if not exists extra_usernames text[] not null default '{}',
  add column if not exists chat_ban_until timestamptz,
  add column if not exists chat_ban_reason text not null default '',
  add column if not exists profile_ban_until timestamptz,
  add column if not exists profile_ban_reason text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_profiles_extra_usernames_max'
  ) then
    alter table public.profiles
      add constraint chk_profiles_extra_usernames_max
      check (coalesce(array_length(extra_usernames, 1), 0) <= 4);
  end if;
end $$;

-- Seed @crow as owner admin with owner badge
insert into public.app_admins (user_id, role)
select id, 'owner' from public.profiles where lower(username) = 'crow'
on conflict (user_id) do nothing;

update public.profiles
set badges = array_append(badges, 'owner')
where lower(username) = 'crow'
  and not ('owner' = any(badges));

-- 3. Ban helpers (bans NEVER affect audio playback, library, search, or radio)
create or replace function public.is_chat_banned(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null and exists (
    select 1 from public.profiles p
    where p.id = uid
      and p.chat_ban_until is not null
      and p.chat_ban_until > now()
  );
$$;

create or replace function public.is_profile_banned(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null and exists (
    select 1 from public.profiles p
    where p.id = uid
      and p.profile_ban_until is not null
      and p.profile_ban_until > now()
  );
$$;

grant execute on function public.is_chat_banned(uuid) to authenticated;
grant execute on function public.is_profile_banned(uuid) to authenticated;

-- 4. Protect admin-only columns & enforce profile ban on self-updates
create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin(auth.uid()) then
    if old.profile_ban_until is not null and old.profile_ban_until > now() then
      raise exception 'Ваш профиль временно ограничен до %',
        to_char(old.profile_ban_until at time zone 'UTC', 'DD.MM.YYYY HH24:MI UTC');
    end if;
    new.badges := old.badges;
    new.extra_usernames := old.extra_usernames;
    new.chat_ban_until := old.chat_ban_until;
    new.chat_ban_reason := old.chat_ban_reason;
    new.profile_ban_until := old.profile_ban_until;
    new.profile_ban_reason := old.profile_ban_reason;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_admin on public.profiles;
create trigger trg_profiles_protect_admin
  before update on public.profiles
  for each row execute function public.protect_profile_admin_fields();

-- 5. Update username availability & add search RPC covering extra_usernames
create or replace function public.is_username_available(uname text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles p
    where lower(p.username) = lower(trim(uname))
       or exists (
         select 1 from unnest(p.extra_usernames) eu
         where lower(eu) = lower(trim(uname))
       )
  );
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;

create or replace function public.search_profiles_by_username(q text)
returns setof public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select p.*
  from public.profiles p
  where p.id <> auth.uid()
    and char_length(lower(regexp_replace(trim(coalesce(q, '')), '[^a-z0-9_]', '', 'g'))) >= 2
    and (
      lower(p.username) ilike '%' || lower(regexp_replace(trim(q), '[^a-z0-9_]', '', 'g')) || '%'
      or exists (
        select 1 from unnest(p.extra_usernames) eu
        where lower(eu) ilike '%' || lower(regexp_replace(trim(q), '[^a-z0-9_]', '', 'g')) || '%'
      )
    )
  order by p.username asc
  limit 15;
$$;

grant execute on function public.search_profiles_by_username(text) to authenticated;

-- 6. Update existing RLS policies with ban checks & admin comment moderation
drop policy if exists messages_insert_friend on public.messages;
create policy messages_insert_friend on public.messages
  for insert to authenticated
  with check (
    auth.uid() = sender_id
    and public.are_friends(sender_id, recipient_id)
    and not public.is_chat_banned(auth.uid())
  );

drop policy if exists profile_comments_insert_auth on public.profile_comments;
create policy profile_comments_insert_auth on public.profile_comments
  for insert to authenticated
  with check (
    auth.uid() = author_id
    and not public.is_blocked_pair(auth.uid(), profile_id)
    and not public.is_profile_banned(auth.uid())
  );

drop policy if exists profile_comments_delete_owner_or_author on public.profile_comments;
create policy profile_comments_delete_owner_or_author on public.profile_comments
  for delete to authenticated
  using (
    auth.uid() = author_id
    or auth.uid() = profile_id
    or public.is_admin(auth.uid())
  );

-- 7. Donators Wall ("Спасибо за донат")
create table if not exists public.donators (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  tier text not null default 'vip' check (tier in ('vip', 'boss', 'supporter')),
  amount_label text not null default '' check (char_length(amount_label) <= 40),
  note text not null default '' check (char_length(note) <= 120),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.donators enable row level security;
alter table public.donators force row level security;

create or replace function public.get_donators_wall()
returns table (
  id uuid,
  user_id uuid,
  username text,
  display_name text,
  avatar_data text,
  profile_accent text,
  badges text[],
  tier text,
  amount_label text,
  note text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    d.id,
    d.user_id,
    p.username,
    p.display_name,
    p.avatar_data,
    p.profile_accent,
    p.badges,
    d.tier,
    d.amount_label,
    d.note,
    d.created_at
  from public.donators d
  join public.profiles p on p.id = d.user_id
  order by
    case d.tier when 'boss' then 0 when 'vip' then 1 else 2 end asc,
    d.sort_order asc,
    d.created_at desc;
$$;

grant execute on function public.get_donators_wall() to anon, authenticated;

-- 8. Support Chat (direct user <-> @crow admin only)
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  is_from_admin boolean not null default false,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_support_messages_user_created
  on public.support_messages (user_id, created_at asc);

create or replace function public.enforce_support_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_count int;
begin
  if new.is_from_admin and public.is_admin(new.sender_id) then
    return new;
  end if;
  select count(*) into recent_count
  from public.support_messages
  where sender_id = new.sender_id
    and created_at > now() - interval '60 seconds';
  if recent_count >= 20 then
    raise exception 'Rate limit exceeded (max 20 support messages per minute)';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_support_messages_rate_limit on public.support_messages;
create trigger trg_support_messages_rate_limit
  before insert on public.support_messages
  for each row execute function public.enforce_support_rate_limit();

alter table public.support_messages enable row level security;
alter table public.support_messages force row level security;

drop policy if exists support_messages_select on public.support_messages;
create policy support_messages_select on public.support_messages
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin(auth.uid()));

drop policy if exists support_messages_insert on public.support_messages;
create policy support_messages_insert on public.support_messages
  for insert to authenticated
  with check (
    (
      auth.uid() = user_id
      and auth.uid() = sender_id
      and is_from_admin = false
      and not public.is_chat_banned(auth.uid())
    )
    or (
      public.is_admin(auth.uid())
      and auth.uid() = sender_id
      and is_from_admin = true
    )
  );

drop policy if exists support_messages_delete on public.support_messages;
create policy support_messages_delete on public.support_messages
  for delete to authenticated
  using (public.is_admin(auth.uid()) or auth.uid() = sender_id);

grant select, insert, delete on public.support_messages to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.support_messages;
exception when duplicate_object then null;
end $$;

-- 9. Admin SECURITY DEFINER RPCs (strictly guarded by public.is_admin(auth.uid()))
create or replace function public.admin_list_users(search_query text default '', lim int default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q text := lower(trim(coalesce(search_query, '')));
  capped int := greatest(1, least(coalesce(lim, 100), 200));
  res jsonb;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select
      p.id,
      p.username,
      p.display_name,
      p.bio,
      p.status_text,
      p.avatar_data,
      p.banner_data,
      p.profile_accent,
      p.badges,
      p.extra_usernames,
      p.chat_ban_until,
      p.chat_ban_reason,
      p.profile_ban_until,
      p.profile_ban_reason,
      p.created_at,
      coalesce(la.is_playing, false) as is_playing,
      la.track_title,
      la.track_artist
    from public.profiles p
    left join public.listening_activity la on la.user_id = p.id
    where q = ''
       or lower(p.username) like '%' || q || '%'
       or lower(p.display_name) like '%' || q || '%'
       or exists (
         select 1 from unnest(p.extra_usernames) eu
         where lower(eu) like '%' || q || '%'
       )
    order by p.created_at desc
    limit capped
  ) t;

  return res;
end;
$$;

create or replace function public.admin_set_badges(target_user_id uuid, new_badges text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cleaned text[];
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;

  select coalesce(array_agg(distinct b), '{}'::text[]) into cleaned
  from unnest(coalesce(new_badges, '{}'::text[])) b
  where lower(b) in ('owner', 'vip', 'mod', 'boss');

  update public.profiles
  set badges = cleaned
  where id = target_user_id;
end;
$$;

create or replace function public.admin_set_extra_usernames(target_user_id uuid, new_extras text[])
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  primary_uname text;
  raw_item text;
  clean_item text;
  cleaned text[] := '{}'::text[];
  conflict_exists boolean;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;

  select lower(username) into primary_uname
  from public.profiles
  where id = target_user_id;

  if primary_uname is null then
    raise exception 'Пользователь не найден';
  end if;

  foreach raw_item in array coalesce(new_extras, '{}'::text[]) loop
    clean_item := lower(regexp_replace(trim(coalesce(raw_item, '')), '^@+', ''));
    if clean_item = '' then
      continue;
    end if;
    if clean_item !~ '^[a-z0-9_]{3,24}$' then
      raise exception 'Некорректный юзернейм @% (3–24 символа: a-z, 0-9, _)', clean_item;
    end if;
    if clean_item = primary_uname or clean_item = any(cleaned) then
      continue;
    end if;
    if coalesce(array_length(cleaned, 1), 0) >= 4 then
      raise exception 'Максимум 5 юзернеймов (1 основной + 4 дополнительных)';
    end if;

    select exists (
      select 1 from public.profiles p
      where p.id <> target_user_id
        and (
          lower(p.username) = clean_item
          or exists (
            select 1 from unnest(p.extra_usernames) eu
            where lower(eu) = clean_item
          )
        )
    ) into conflict_exists;

    if conflict_exists then
      raise exception 'Юзернейм @% уже занят', clean_item;
    end if;

    cleaned := array_append(cleaned, clean_item);
  end loop;

  update public.profiles
  set extra_usernames = cleaned
  where id = target_user_id;

  return cleaned;
end;
$$;

create or replace function public.admin_set_ban(
  target_user_id uuid,
  scope text,
  duration_minutes int,
  reason text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ban_until timestamptz;
  clean_reason text := left(trim(coalesce(reason, '')), 200);
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  if target_user_id = auth.uid() then
    raise exception 'Нельзя выдать бан самому себе';
  end if;
  if scope not in ('chat', 'profile') then
    raise exception 'Invalid ban scope';
  end if;

  if coalesce(duration_minutes, 0) = 0 then
    ban_until := null;
    clean_reason := '';
  elsif duration_minutes < 0 then
    ban_until := '2099-12-31T23:59:59Z'::timestamptz;
  else
    ban_until := now() + make_interval(mins => duration_minutes);
  end if;

  if scope = 'chat' then
    update public.profiles
    set chat_ban_until = ban_until,
        chat_ban_reason = clean_reason
    where id = target_user_id;
  else
    update public.profiles
    set profile_ban_until = ban_until,
        profile_ban_reason = clean_reason
    where id = target_user_id;
  end if;
end;
$$;

create or replace function public.admin_reset_profile_fields(
  target_user_id uuid,
  reset_avatar boolean default false,
  reset_banner boolean default false,
  reset_bio boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;

  update public.profiles
  set avatar_data = case when reset_avatar then null else avatar_data end,
      banner_data = case when reset_banner then null else banner_data end,
      bio = case when reset_bio then '' else bio end
  where id = target_user_id;
end;
$$;

create or replace function public.admin_upsert_donator(
  target_user_id uuid,
  p_tier text,
  p_amount_label text default '',
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  if p_tier not in ('vip', 'boss', 'supporter') then
    raise exception 'Invalid donator tier';
  end if;

  insert into public.donators (user_id, tier, amount_label, note)
  values (
    target_user_id,
    p_tier,
    left(trim(coalesce(p_amount_label, '')), 40),
    left(trim(coalesce(p_note, '')), 120)
  )
  on conflict (user_id) do update
    set tier = excluded.tier,
        amount_label = excluded.amount_label,
        note = excluded.note;
end;
$$;

create or replace function public.admin_remove_donator(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  delete from public.donators where user_id = target_user_id;
end;
$$;

create or replace function public.admin_list_support_threads()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  res jsonb;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select
      u.user_id,
      p.username,
      p.display_name,
      p.avatar_data,
      p.profile_accent,
      p.badges,
      last_msg.body as last_body,
      last_msg.is_from_admin as last_from_admin,
      last_msg.created_at as last_at,
      u.message_count
    from (
      select user_id, count(*)::int as message_count, max(created_at) as max_at
      from public.support_messages
      group by user_id
    ) u
    join public.profiles p on p.id = u.user_id
    join lateral (
      select sm.body, sm.is_from_admin, sm.created_at
      from public.support_messages sm
      where sm.user_id = u.user_id
      order by sm.created_at desc
      limit 1
    ) last_msg on true
    order by last_msg.created_at desc
  ) t;

  return res;
end;
$$;

grant execute on function
  public.admin_list_users(text, int),
  public.admin_set_badges(uuid, text[]),
  public.admin_set_extra_usernames(uuid, text[]),
  public.admin_set_ban(uuid, text, int, text),
  public.admin_reset_profile_fields(uuid, boolean, boolean, boolean),
  public.admin_upsert_donator(uuid, text, text, text),
  public.admin_remove_donator(uuid),
  public.admin_list_support_threads()
to authenticated;

-- ─── Allow JPEG & WebP Avatars/Banners for iOS/Android Mobile Parity (v1.3.0) ──
do $$
declare
  c record;
begin
  for c in
    select conname, pg_get_constraintdef(oid) as def
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%avatar_data%'
        or pg_get_constraintdef(oid) ilike '%banner_data%'
      )
  loop
    execute format('alter table public.profiles drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.profiles
  add constraint chk_profiles_avatar_data check (
    avatar_data is null
    or (
      (avatar_data like 'data:image/webp;base64,%' or avatar_data like 'data:image/jpeg;base64,%')
      and octet_length(avatar_data) <= 120000
    )
  ),
  add constraint chk_profiles_banner_data check (
    banner_data is null
    or (
      (banner_data like 'data:image/webp;base64,%' or banner_data like 'data:image/jpeg;base64,%')
      and octet_length(banner_data) <= 220000
    )
  );
