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


-- =============================================================================
-- SoundHub v1.5.0 Migration: Listening Points, Market, Gifts & Leaderboard
-- Safe & idempotent (can be executed multiple times without errors)
-- =============================================================================

-- 1. Points & extra username slot columns on profiles
alter table public.profiles
  add column if not exists points_balance bigint not null default 0,
  add column if not exists points_earned_total bigint not null default 0,
  add column if not exists points_last_claim_at timestamptz,
  add column if not exists points_today int not null default 0,
  add column if not exists points_today_date date,
  add column if not exists extra_username_slots int not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_profiles_points_nonneg') then
    alter table public.profiles
      add constraint chk_profiles_points_nonneg check (points_balance >= 0 and points_earned_total >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_profiles_extra_slots_range') then
    alter table public.profiles
      add constraint chk_profiles_extra_slots_range check (extra_username_slots between 0 and 4);
  end if;
end $$;

-- 2. Update protect_profile_admin_fields() with secure RPC bypass setting
create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('soundhub.rpc_bypass', true), '') = '1' then
    return new;
  end if;
  if auth.uid() is not null and not public.is_admin(auth.uid()) then
    if old.profile_ban_until is not null and old.profile_ban_until > now() then
      raise exception 'Ð’Ð°Ñˆ Ð¿Ñ€Ð¾Ñ„Ð¸Ð»ÑŒ Ð²Ñ€ÐµÐ¼ÐµÐ½Ð½Ð¾ Ð¾Ð³Ñ€Ð°Ð½Ð¸Ñ‡ÐµÐ½ Ð´Ð¾ %',
        to_char(old.profile_ban_until at time zone 'UTC', 'DD.MM.YYYY HH24:MI UTC');
    end if;
    new.badges := old.badges;
    new.extra_usernames := old.extra_usernames;
    new.extra_username_slots := old.extra_username_slots;
    new.points_balance := old.points_balance;
    new.points_earned_total := old.points_earned_total;
    new.points_last_claim_at := old.points_last_claim_at;
    new.points_today := old.points_today;
    new.points_today_date := old.points_today_date;
    new.chat_ban_until := old.chat_ban_until;
    new.chat_ban_reason := old.chat_ban_reason;
    new.profile_ban_until := old.profile_ban_until;
    new.profile_ban_reason := old.profile_ban_reason;
  end if;
  return new;
end;
$$;

-- 3. Update admin_set_badges to allow 'rich'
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
  perform set_config('soundhub.rpc_bypass', '1', true);

  select coalesce(array_agg(distinct b), '{}'::text[]) into cleaned
  from unnest(coalesce(new_badges, '{}'::text[])) b
  where lower(b) in ('owner', 'vip', 'mod', 'boss', 'rich');

  update public.profiles
  set badges = cleaned
  where id = target_user_id;
end;
$$;

-- 4. Update admin_list_users to include points & slots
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
      p.extra_username_slots,
      p.points_balance,
      p.points_earned_total,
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

-- 5. Market catalog table
create table if not exists public.market_items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  kind text not null check (kind in ('gift', 'extra_username', 'badge_rich', 'tg_bear', 'custom_badge', 'tg_nft')),
  title text not null check (char_length(trim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  price bigint not null check (price >= 1),
  image_key text,
  image_data text,
  rarity text not null default 'common' check (rarity in ('common', 'rare', 'epic', 'legendary')),
  is_active boolean not null default true,
  sort_order int not null default 100,
  created_at timestamptz not null default now()
);

alter table public.market_items enable row level security;
alter table public.market_items force row level security;

drop policy if exists market_items_select on public.market_items;
create policy market_items_select on public.market_items
  for select to anon, authenticated
  using (is_active = true or public.is_admin(auth.uid()));

grant select on public.market_items to anon, authenticated;

-- Seed 6 custom gifts + 5 special rewards (idempotent)
insert into public.market_items (slug, kind, title, description, price, image_key, rarity, is_active, sort_order) values
  ('gift_xvii',      'gift',           'XVII',             'ÐšÐ¾Ð»Ð»ÐµÐºÑ†Ð¸Ð¾Ð½Ð½Ñ‹Ð¹ Ð¿Ð¾Ð´Ð°Ñ€Ð¾Ðº Ð½Ð° Ð²Ð¸Ñ‚Ñ€Ð¸Ð½Ñƒ Ð¿Ñ€Ð¾Ñ„Ð¸Ð»Ñ.',                          200,  'gift_xvii', 'rare',      true, 10),
  ('gift_emt',       'gift',           'EMT',              'Ð¡Ñ‚Ð¸Ð»ÑŒÐ½Ñ‹Ð¹ Ð¼ÐµÑ‚Ð°Ð»Ð»Ð¸Ñ‡ÐµÑÐºÐ¸Ð¹ Ð·Ð½Ð°Ðº Ð½Ð° Ð²Ð¸Ñ‚Ñ€Ð¸Ð½Ñƒ Ð¿Ñ€Ð¾Ñ„Ð¸Ð»Ñ.',                     250,  'gift_emt',  'rare',      true, 20),
  ('gift_axe',       'gift',           'ÐšÑ€Ð¾Ð²Ð°Ð²Ñ‹Ð¹ Ñ‚Ð¾Ð¿Ð¾Ñ€',   'Ð‘Ñ€ÑƒÑ‚Ð°Ð»ÑŒÐ½Ñ‹Ð¹ ÑÐ¿Ð¸Ñ‡ÐµÑÐºÐ¸Ð¹ Ð¿Ð¾Ð´Ð°Ñ€Ð¾Ðº Ð´Ð»Ñ Ð¿Ñ€Ð¾Ñ„Ð¸Ð»Ñ.',                           350,  'gift_axe',  'epic',      true, 30),
  ('gift_scam',      'gift',           'SCAM',             'Ð‘Ð»ÐµÑÑ‚ÑÑ‰Ð¸Ð¹ Ð·Ð¾Ð»Ð¾Ñ‚Ð¾Ð¹ Ð¿Ð¾Ð´Ð°Ñ€Ð¾Ðº Ð´Ð»Ñ ÑÐ°Ð¼Ñ‹Ñ… Ð´ÐµÑ€Ð·ÐºÐ¸Ñ….',                        500,  'gift_scam', 'epic',      true, 40),
  ('gift_eye',       'gift',           'ÐžÐºÐ¾ 1080',         'Ð›ÐµÐ³ÐµÐ½Ð´Ð°Ñ€Ð½Ñ‹Ð¹ Ð¶ÐµÐ»ÐµÐ·Ð½Ñ‹Ð¹ Ð¼ÐµÐ´Ð°Ð»ÑŒÐ¾Ð½ Ð½Ð° Ð²Ð¸Ñ‚Ñ€Ð¸Ð½Ñƒ Ð¿Ñ€Ð¾Ñ„Ð¸Ð»Ñ.',                   650,  'gift_eye',  'legendary', true, 50),
  ('gift_mask',      'gift',           'Ð›Ð°Ð²Ð¾Ð²Ð°Ñ Ð¼Ð°ÑÐºÐ°',    'Ð ÐµÐ´Ñ‡Ð°Ð¹ÑˆÐ°Ñ Ð¾Ð³Ð½ÐµÐ½Ð½Ð°Ñ Ð¼Ð°ÑÐºÐ° Ð½Ð° Ð²Ð¸Ñ‚Ñ€Ð¸Ð½Ñƒ Ð¿Ñ€Ð¾Ñ„Ð¸Ð»Ñ.',                        800,  'gift_mask', 'legendary', true, 60),
  ('extra_username', 'extra_username', '+1 Ðº ÑŽÐ·ÐµÑ€Ð½ÐµÐ¹Ð¼Ñƒ',   'ÐžÑ‚ÐºÑ€Ñ‹Ð²Ð°ÐµÑ‚ Ð´Ð¾Ð¿Ð¾Ð»Ð½Ð¸Ñ‚ÐµÐ»ÑŒÐ½Ñ‹Ð¹ ÑÐ»Ð¾Ñ‚ @ÑŽÐ·ÐµÑ€Ð½ÐµÐ¹Ð¼Ð° (Ð¼Ð°ÐºÑÐ¸Ð¼ÑƒÐ¼ 5 Ð²ÑÐµÐ³Ð¾).',      600,  null,        'epic',      true, 110),
  ('badge_rich',     'badge_rich',     'Ð‘ÐµÐ¹Ð´Ð¶ Â«Ð‘Ð¾Ð³Ð°Ñ‡Â»',    'Ð­ÐºÑÐºÐ»ÑŽÐ·Ð¸Ð²Ð½Ñ‹Ð¹ Ð±Ñ€Ð¸Ð»Ð»Ð¸Ð°Ð½Ñ‚Ð¾Ð²Ñ‹Ð¹ Ð±ÐµÐ¹Ð´Ð¶ Ñ€ÑÐ´Ð¾Ð¼ Ñ Ñ‚Ð²Ð¾Ð¸Ð¼ Ð½Ð¸ÐºÐ¾Ð¼.',              1200,  null,        'epic',      true, 120),
  ('tg_bear',        'tg_bear',        'ÐœÐ¸ÑˆÐºÐ° Ð² Ð¢Ð“',       'ÐŸÐ¾Ð´Ð°Ñ€Ð¾Ðº ÐœÐ¸ÑˆÐºÐ° Ð¿Ñ€ÑÐ¼Ð¾ Ð² Ñ‚Ð²Ð¾Ð¹ Telegram. Ð£ÐºÐ°Ð¶Ð¸ ÑÐ²Ð¾Ð¹ @username.',         1500,  null,        'epic',      true, 130),
  ('custom_badge',   'custom_badge',   'Ð‘ÐµÐ¹Ð´Ð¶ Ð¿Ð¾Ð´ Ð²Ð°Ñ',    'ÐŸÐµÑ€ÑÐ¾Ð½Ð°Ð»ÑŒÐ½Ñ‹Ð¹ ÑƒÐ½Ð¸ÐºÐ°Ð»ÑŒÐ½Ñ‹Ð¹ Ð±ÐµÐ¹Ð´Ð¶ Ð¿Ð¾ Ñ‚Ð²Ð¾ÐµÐ¹ Ð¸Ð´ÐµÐµ. ÐžÐ¿Ð¸ÑˆÐ¸ Ð¿Ð¾Ð¶ÐµÐ»Ð°Ð½Ð¸Ðµ.',      3000,  null,        'legendary', true, 140),
  ('tg_nft',         'tg_nft',         'NFT Ð² Ð¢Ð“',         'ÐšÐ¾Ð»Ð»ÐµÐºÑ†Ð¸Ð¾Ð½Ð½Ñ‹Ð¹ NFT-Ð¿Ð¾Ð´Ð°Ñ€Ð¾Ðº Ð² Ñ‚Ð²Ð¾Ð¹ Telegram. Ð£ÐºÐ°Ð¶Ð¸ ÑÐ²Ð¾Ð¹ @username.',  10000, null,        'legendary', true, 150)
on conflict (slug) do nothing;

-- 6. User gifts showcase table
create table if not exists public.user_gifts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  item_id uuid not null references public.market_items(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 140),
  created_at timestamptz not null default now()
);

create index if not exists idx_user_gifts_owner_created on public.user_gifts (owner_id, created_at desc);

alter table public.user_gifts enable row level security;
alter table public.user_gifts force row level security;

drop policy if exists user_gifts_select on public.user_gifts;
create policy user_gifts_select on public.user_gifts
  for select to authenticated
  using (true);

grant select on public.user_gifts to authenticated;

-- 7. Market orders table
create table if not exists public.market_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id uuid references public.market_items(id) on delete set null,
  item_kind text not null,
  item_title text not null,
  price_paid bigint not null,
  status text not null default 'pending' check (status in ('pending', 'fulfilled', 'refunded')),
  details text not null default '' check (char_length(details) <= 300),
  admin_note text not null default '' check (char_length(admin_note) <= 300),
  recipient_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_market_orders_user_created on public.market_orders (user_id, created_at desc);

alter table public.market_orders enable row level security;
alter table public.market_orders force row level security;

drop policy if exists market_orders_select on public.market_orders;
create policy market_orders_select on public.market_orders
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin(auth.uid()));

grant select on public.market_orders to authenticated;

-- 8. RPC: Claim listening points (+1 every 20s, 18s server cooldown, 1800/day cap)
create or replace function public.claim_listening_points()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  today_d date := (now() at time zone 'UTC')::date;
  daily_cap int := 1800;
  new_today int;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'Profile not found';
  end if;

  new_today := case when prof.points_today_date = today_d then prof.points_today else 0 end;

  if prof.points_last_claim_at is not null and (now() - prof.points_last_claim_at) < interval '18 seconds' then
    return jsonb_build_object(
      'granted', false,
      'balance', prof.points_balance,
      'earned_total', prof.points_earned_total,
      'today', new_today,
      'daily_cap', daily_cap
    );
  end if;

  if new_today >= daily_cap then
    return jsonb_build_object(
      'granted', false,
      'balance', prof.points_balance,
      'earned_total', prof.points_earned_total,
      'today', new_today,
      'daily_cap', daily_cap
    );
  end if;

  perform set_config('soundhub.rpc_bypass', '1', true);

  update public.profiles
  set points_balance = points_balance + 1,
      points_earned_total = points_earned_total + 1,
      points_last_claim_at = now(),
      points_today = new_today + 1,
      points_today_date = today_d
  where id = uid
  returning * into prof;

  return jsonb_build_object(
    'granted', true,
    'balance', prof.points_balance,
    'earned_total', prof.points_earned_total,
    'today', prof.points_today,
    'daily_cap', daily_cap
  );
end;
$$;

grant execute on function public.claim_listening_points() to authenticated;

-- 9. RPC: Get market catalog
create or replace function public.get_market_catalog()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  show_all boolean := public.is_admin(auth.uid());
  res jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select id, slug, kind, title, description, price, image_key, image_data, rarity, is_active, sort_order, created_at
    from public.market_items
    where is_active = true or show_all
    order by sort_order asc, price asc, created_at asc
  ) t;
  return res;
end;
$$;

grant execute on function public.get_market_catalog() to anon, authenticated;

-- 10. RPC: Points Leaderboard
create or replace function public.get_points_leaderboard(lim int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  capped int := greatest(1, least(coalesce(lim, 50), 100));
  res jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select
      p.id as user_id,
      p.username,
      p.display_name,
      p.avatar_data,
      p.profile_accent,
      p.badges,
      p.points_balance,
      p.points_earned_total,
      (select count(*)::int from public.user_gifts ug where ug.owner_id = p.id) as gifts_count
    from public.profiles p
    order by p.points_balance desc, p.points_earned_total desc, p.created_at asc
    limit capped
  ) t;
  return res;
end;
$$;

grant execute on function public.get_points_leaderboard(int) to anon, authenticated;

-- 11. RPC: Get gifts on a profile
create or replace function public.get_profile_gifts(target_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  res jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select
      ug.id,
      ug.owner_id,
      ug.sender_id,
      s.username as sender_username,
      s.display_name as sender_display_name,
      ug.item_id,
      mi.title as item_title,
      mi.image_key,
      mi.image_data,
      mi.rarity,
      ug.note,
      ug.created_at
    from public.user_gifts ug
    join public.market_items mi on mi.id = ug.item_id
    left join public.profiles s on s.id = ug.sender_id
    where ug.owner_id = target_user_id
    order by ug.created_at desc
    limit 60
  ) t;
  return res;
end;
$$;

grant execute on function public.get_profile_gifts(uuid) to anon, authenticated;

-- 12. RPC: Purchase market item
create or replace function public.purchase_market_item(
  target_item_id uuid,
  recipient_user_id uuid default null,
  note_text text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  buyer public.profiles%rowtype;
  itm public.market_items%rowtype;
  clean_note text := left(trim(coalesce(note_text, '')), 250);
  target_owner uuid;
  ord_status text := 'fulfilled';
  ord_id uuid;
  next_slots int;
  next_badges text[];
begin
  if uid is null then
    raise exception 'Ð’Ð¾Ð¹Ð´Ð¸Ñ‚Ðµ Ð² Ð°ÐºÐºÐ°ÑƒÐ½Ñ‚ SoundHub Social';
  end if;

  select * into itm from public.market_items where id = target_item_id and is_active = true;
  if not found then
    raise exception 'Ð¢Ð¾Ð²Ð°Ñ€ Ð½Ðµ Ð½Ð°Ð¹Ð´ÐµÐ½ Ð¸Ð»Ð¸ ÑÐ½ÑÑ‚ Ñ Ð¿Ñ€Ð¾Ð´Ð°Ð¶Ð¸';
  end if;

  select * into buyer from public.profiles where id = uid for update;
  if not found then
    raise exception 'ÐŸÑ€Ð¾Ñ„Ð¸Ð»ÑŒ Ð½Ðµ Ð½Ð°Ð¹Ð´ÐµÐ½';
  end if;

  if buyer.points_balance < itm.price then
    raise exception 'ÐÐµÐ´Ð¾ÑÑ‚Ð°Ñ‚Ð¾Ñ‡Ð½Ð¾ Ð¿Ð¾Ð¸Ð½Ñ‚Ð¾Ð² (Ð½ÑƒÐ¶Ð½Ð¾ %, Ñƒ Ð²Ð°Ñ %)', itm.price, buyer.points_balance;
  end if;

  next_slots := buyer.extra_username_slots;
  next_badges := coalesce(buyer.badges, '{}'::text[]);
  target_owner := coalesce(recipient_user_id, uid);

  if itm.kind = 'gift' then
    if not exists (select 1 from public.profiles where id = target_owner) then
      raise exception 'ÐŸÐ¾Ð»ÑƒÑ‡Ð°Ñ‚ÐµÐ»ÑŒ Ð½Ðµ Ð½Ð°Ð¹Ð´ÐµÐ½';
    end if;
    ord_status := 'fulfilled';
  elsif itm.kind = 'extra_username' then
    if buyer.extra_username_slots >= 4 then
      raise exception 'Ð£ Ð²Ð°Ñ ÑƒÐ¶Ðµ Ð¾Ñ‚ÐºÑ€Ñ‹Ñ‚ Ð¼Ð°ÐºÑÐ¸Ð¼ÑƒÐ¼ (5 ÑŽÐ·ÐµÑ€Ð½ÐµÐ¹Ð¼Ð¾Ð² Ð²ÑÐµÐ³Ð¾)';
    end if;
    next_slots := buyer.extra_username_slots + 1;
    ord_status := 'fulfilled';
  elsif itm.kind = 'badge_rich' then
    if 'rich' = any(next_badges) then
      raise exception 'Ð£ Ð²Ð°Ñ ÑƒÐ¶Ðµ ÐµÑÑ‚ÑŒ Ð±ÐµÐ¹Ð´Ð¶ Â«Ð‘Ð¾Ð³Ð°Ñ‡Â»';
    end if;
    next_badges := array_append(next_badges, 'rich');
    ord_status := 'fulfilled';
  elsif itm.kind in ('tg_bear', 'tg_nft', 'custom_badge') then
    if char_length(clean_note) < 2 then
      if itm.kind = 'custom_badge' then
        raise exception 'ÐžÐ¿Ð¸ÑˆÐ¸Ñ‚Ðµ, ÐºÐ°ÐºÐ¾Ð¹ Ð±ÐµÐ¹Ð´Ð¶ Ð²Ñ‹ Ñ…Ð¾Ñ‚Ð¸Ñ‚Ðµ';
      else
        raise exception 'Ð£ÐºÐ°Ð¶Ð¸Ñ‚Ðµ Ð²Ð°Ñˆ Telegram (@username) Ð´Ð»Ñ Ð¿Ð¾Ð»ÑƒÑ‡ÐµÐ½Ð¸Ñ Ð¿Ð¾Ð´Ð°Ñ€ÐºÐ°';
      end if;
    end if;
    ord_status := 'pending';
  end if;

  perform set_config('soundhub.rpc_bypass', '1', true);

  update public.profiles
  set points_balance = points_balance - itm.price,
      extra_username_slots = next_slots,
      badges = next_badges
  where id = uid
  returning * into buyer;

  if itm.kind = 'gift' then
    insert into public.user_gifts (owner_id, sender_id, item_id, note)
    values (target_owner, uid, itm.id, left(clean_note, 140));
  end if;

  insert into public.market_orders (
    user_id, item_id, item_kind, item_title, price_paid, status, details, recipient_id
  )
  values (
    uid, itm.id, itm.kind, itm.title, itm.price, ord_status, clean_note,
    case when itm.kind = 'gift' then target_owner else null end
  )
  returning id into ord_id;

  return jsonb_build_object(
    'balance', buyer.points_balance,
    'order_id', ord_id,
    'status', ord_status,
    'extra_username_slots', buyer.extra_username_slots,
    'badges', buyer.badges
  );
end;
$$;

grant execute on function public.purchase_market_item(uuid, uuid, text) to authenticated;

-- 13. RPC: User manages own extra usernames up to purchased slots (max 4; admin always 4)
create or replace function public.set_my_extra_usernames(new_extras text[])
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  max_slots int;
  primary_uname text;
  raw_item text;
  clean_item text;
  cleaned text[] := '{}'::text[];
  conflict_exists boolean;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into prof from public.profiles where id = uid for update;
  if not found then
    raise exception 'ÐŸÑ€Ð¾Ñ„Ð¸Ð»ÑŒ Ð½Ðµ Ð½Ð°Ð¹Ð´ÐµÐ½';
  end if;

  max_slots := case when public.is_admin(uid) then 4 else greatest(0, least(4, prof.extra_username_slots)) end;
  primary_uname := lower(prof.username);

  foreach raw_item in array coalesce(new_extras, '{}'::text[]) loop
    clean_item := lower(regexp_replace(trim(coalesce(raw_item, '')), '^@+', ''));
    if clean_item = '' then continue; end if;
    if clean_item !~ '^[a-z0-9_]{3,24}$' then
      raise exception 'ÐÐµÐºÐ¾Ñ€Ñ€ÐµÐºÑ‚Ð½Ñ‹Ð¹ ÑŽÐ·ÐµÑ€Ð½ÐµÐ¹Ð¼ @% (3â€“24 ÑÐ¸Ð¼Ð²Ð¾Ð»Ð°: a-z, 0-9, _)', clean_item;
    end if;
    if clean_item = primary_uname or clean_item = any(cleaned) then continue; end if;
    if coalesce(array_length(cleaned, 1), 0) >= max_slots then
      raise exception 'Ð”Ð¾ÑÑ‚ÑƒÐ¿Ð½Ð¾ Ð´Ð¾Ð¿. ÑÐ»Ð¾Ñ‚Ð¾Ð²: %. ÐšÑƒÐ¿Ð¸Ñ‚Ðµ +1 Ð² ÐœÐ°Ñ€ÐºÐµÑ‚Ðµ!', max_slots;
    end if;

    select exists (
      select 1 from public.profiles p
      where p.id <> uid
        and (
          lower(p.username) = clean_item
          or exists (
            select 1 from unnest(p.extra_usernames) eu
            where lower(eu) = clean_item
          )
        )
    ) into conflict_exists;

    if conflict_exists then
      raise exception 'Ð®Ð·ÐµÑ€Ð½ÐµÐ¹Ð¼ @% ÑƒÐ¶Ðµ Ð·Ð°Ð½ÑÑ‚', clean_item;
    end if;

    cleaned := array_append(cleaned, clean_item);
  end loop;

  perform set_config('soundhub.rpc_bypass', '1', true);

  update public.profiles
  set extra_usernames = cleaned
  where id = uid;

  return cleaned;
end;
$$;

grant execute on function public.set_my_extra_usernames(text[]) to authenticated;

-- 14. RPC: Buyer's own orders
create or replace function public.get_my_market_orders()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  res jsonb;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select
      o.id, o.user_id, o.item_id, o.item_kind, o.item_title, o.price_paid, o.status,
      o.details, o.admin_note, o.recipient_id,
      r.username as recipient_username,
      o.created_at, o.updated_at
    from public.market_orders o
    left join public.profiles r on r.id = o.recipient_id
    where o.user_id = uid
    order by o.created_at desc
    limit 60
  ) t;
  return res;
end;
$$;

grant execute on function public.get_my_market_orders() to authenticated;

-- 15. Admin RPCs for Market Management & Points
create or replace function public.admin_upsert_market_item(
  item_id uuid default null,
  item_slug text default null,
  item_kind text default 'gift',
  item_title text default '',
  item_description text default '',
  item_price bigint default 100,
  item_image_key text default null,
  item_image_data text default null,
  item_rarity text default 'common',
  item_is_active boolean default true,
  item_sort_order int default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.market_items%rowtype;
  clean_slug text;
  clean_title text := left(trim(coalesce(item_title, '')), 80);
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  if clean_title = '' then
    raise exception 'Ð£ÐºÐ°Ð¶Ð¸Ñ‚Ðµ Ð½Ð°Ð·Ð²Ð°Ð½Ð¸Ðµ Ñ‚Ð¾Ð²Ð°Ñ€Ð°';
  end if;
  if coalesce(item_price, 0) < 1 then
    raise exception 'Ð¦ÐµÐ½Ð° Ð´Ð¾Ð»Ð¶Ð½Ð° Ð±Ñ‹Ñ‚ÑŒ Ð½Ðµ Ð¼ÐµÐ½ÑŒÑˆÐµ 1 Ð¿Ð¾Ð¸Ð½Ñ‚Ð°';
  end if;

  if item_id is not null then
    update public.market_items
    set kind = item_kind,
        title = clean_title,
        description = left(trim(coalesce(item_description, '')), 300),
        price = item_price,
        image_key = case when item_image_key is not null then nullif(trim(item_image_key), '') else image_key end,
        image_data = case when item_image_data is not null then nullif(item_image_data, '') else image_data end,
        rarity = item_rarity,
        is_active = coalesce(item_is_active, true),
        sort_order = coalesce(item_sort_order, sort_order)
    where id = item_id
    returning * into saved;
    if not found then
      raise exception 'Ð¢Ð¾Ð²Ð°Ñ€ Ð½Ðµ Ð½Ð°Ð¹Ð´ÐµÐ½';
    end if;
  else
    clean_slug := lower(regexp_replace(coalesce(nullif(trim(item_slug), ''), 'custom_' || substr(gen_random_uuid()::text, 1, 8)), '[^a-z0-9_]+', '_', 'g'));
    insert into public.market_items (
      slug, kind, title, description, price, image_key, image_data, rarity, is_active, sort_order
    )
    values (
      clean_slug, item_kind, clean_title, left(trim(coalesce(item_description, '')), 300),
      item_price, nullif(trim(coalesce(item_image_key, '')), ''), nullif(coalesce(item_image_data, ''), ''),
      item_rarity, coalesce(item_is_active, true), coalesce(item_sort_order, 100)
    )
    returning * into saved;
  end if;

  return row_to_json(saved)::jsonb;
end;
$$;

create or replace function public.admin_delete_market_item(target_item_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  delete from public.market_items where id = target_item_id;
end;
$$;

create or replace function public.admin_list_market_orders(status_filter text default 'all')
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
      o.id, o.user_id,
      u.username as buyer_username,
      u.display_name as buyer_display_name,
      o.item_id, o.item_kind, o.item_title, o.price_paid, o.status,
      o.details, o.admin_note, o.recipient_id,
      r.username as recipient_username,
      o.created_at, o.updated_at
    from public.market_orders o
    join public.profiles u on u.id = o.user_id
    left join public.profiles r on r.id = o.recipient_id
    where coalesce(status_filter, 'all') = 'all' or o.status = status_filter
    order by case o.status when 'pending' then 0 when 'fulfilled' then 1 else 2 end asc, o.created_at desc
    limit 150
  ) t;
  return res;
end;
$$;

create or replace function public.admin_update_market_order(
  target_order_id uuid,
  new_status text,
  note text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ord public.market_orders%rowtype;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  if new_status not in ('pending', 'fulfilled', 'refunded') then
    raise exception 'Invalid status';
  end if;

  select * into ord from public.market_orders where id = target_order_id for update;
  if not found then
    raise exception 'Ð—Ð°ÐºÐ°Ð· Ð½Ðµ Ð½Ð°Ð¹Ð´ÐµÐ½';
  end if;

  perform set_config('soundhub.rpc_bypass', '1', true);

  if ord.status = 'pending' and new_status = 'refunded' then
    update public.profiles
    set points_balance = points_balance + ord.price_paid
    where id = ord.user_id;
  end if;

  update public.market_orders
  set status = new_status,
      admin_note = left(trim(coalesce(note, '')), 300),
      updated_at = now()
  where id = target_order_id;
end;
$$;

create or replace function public.admin_adjust_user_points(target_user_id uuid, delta bigint)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  new_bal bigint;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  perform set_config('soundhub.rpc_bypass', '1', true);
  update public.profiles
  set points_balance = greatest(0, points_balance + delta),
      points_earned_total = case when delta > 0 then points_earned_total + delta else points_earned_total end
  where id = target_user_id
  returning points_balance into new_bal;
  return coalesce(new_bal, 0);
end;
$$;

grant execute on function public.admin_upsert_market_item(uuid, text, text, text, text, bigint, text, text, text, boolean, int) to authenticated;
grant execute on function public.admin_delete_market_item(uuid) to authenticated;
grant execute on function public.admin_list_market_orders(text) to authenticated;
grant execute on function public.admin_update_market_order(uuid, text, text) to authenticated;
grant execute on function public.admin_adjust_user_points(uuid, bigint) to authenticated;


-- =============================================================================
-- SoundHub v1.6.0 Migration: Limited Gifts, Serial Numbers, Equipped Gift Badge
-- & Exclude Admin from Points Leaderboard
-- Safe & idempotent (can be executed multiple times without errors)
-- =============================================================================

-- 1. Limited supply columns on market_items
alter table public.market_items
  add column if not exists max_supply int,
  add column if not exists minted_count int not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_market_items_max_supply') then
    alter table public.market_items
      add constraint chk_market_items_max_supply check (max_supply is null or max_supply >= 1);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_market_items_minted_nonneg') then
    alter table public.market_items
      add constraint chk_market_items_minted_nonneg check (minted_count >= 0);
  end if;
end $$;

-- 2. Serial number column on user_gifts
alter table public.user_gifts
  add column if not exists serial_number int not null default 1;

-- Backfill serial numbers chronologically per item_id
with ranked as (
  select id, row_number() over (partition by item_id order by created_at asc, id asc)::int as rn
  from public.user_gifts
)
update public.user_gifts ug
set serial_number = r.rn
from ranked r
where ug.id = r.id;

-- Backfill minted_count on market_items
update public.market_items mi
set minted_count = coalesce((
  select count(*)::int from public.user_gifts ug where ug.item_id = mi.id
), 0);

-- 3. Equipped gift columns on profiles
alter table public.profiles
  add column if not exists equipped_gift_id uuid references public.user_gifts(id) on delete set null,
  add column if not exists equipped_gift_key text,
  add column if not exists equipped_gift_data text,
  add column if not exists equipped_gift_title text,
  add column if not exists equipped_gift_serial int;

-- 4. Update protect_profile_admin_fields() so equipped_gift_* is RPC-managed
create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('soundhub.rpc_bypass', true), '') = '1' then
    return new;
  end if;
  if auth.uid() is not null and not public.is_admin(auth.uid()) then
    if old.profile_ban_until is not null and old.profile_ban_until > now() then
      raise exception 'Ваш профиль временно ограничен до %',
        to_char(old.profile_ban_until at time zone 'UTC', 'DD.MM.YYYY HH24:MI UTC');
    end if;
    new.badges := old.badges;
    new.extra_usernames := old.extra_usernames;
    new.extra_username_slots := old.extra_username_slots;
    new.points_balance := old.points_balance;
    new.points_earned_total := old.points_earned_total;
    new.points_last_claim_at := old.points_last_claim_at;
    new.points_today := old.points_today;
    new.points_today_date := old.points_today_date;
    new.equipped_gift_id := old.equipped_gift_id;
    new.equipped_gift_key := old.equipped_gift_key;
    new.equipped_gift_data := old.equipped_gift_data;
    new.equipped_gift_title := old.equipped_gift_title;
    new.equipped_gift_serial := old.equipped_gift_serial;
    new.chat_ban_until := old.chat_ban_until;
    new.chat_ban_reason := old.chat_ban_reason;
    new.profile_ban_until := old.profile_ban_until;
    new.profile_ban_reason := old.profile_ban_reason;
  end if;
  return new;
end;
$$;

-- 5. Update get_market_catalog() to include max_supply & minted_count
create or replace function public.get_market_catalog()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  show_all boolean := public.is_admin(auth.uid());
  res jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select id, slug, kind, title, description, price, image_key, image_data,
           rarity, is_active, sort_order, max_supply, minted_count, created_at
    from public.market_items
    where is_active = true or show_all
    order by sort_order asc, price asc, created_at asc
  ) t;
  return res;
end;
$$;

grant execute on function public.get_market_catalog() to anon, authenticated;

-- 6. Update get_points_leaderboard() to hide admins and return equipped gift badge
create or replace function public.get_points_leaderboard(lim int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  capped int := greatest(1, least(coalesce(lim, 50), 100));
  res jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select
      p.id as user_id,
      p.username,
      p.display_name,
      p.avatar_data,
      p.profile_accent,
      p.badges,
      p.equipped_gift_key,
      p.equipped_gift_data,
      p.equipped_gift_title,
      p.equipped_gift_serial,
      p.points_balance,
      p.points_earned_total,
      (select count(*)::int from public.user_gifts ug where ug.owner_id = p.id) as gifts_count
    from public.profiles p
    where not public.is_admin(p.id)
    order by p.points_balance desc, p.points_earned_total desc, p.created_at asc
    limit capped
  ) t;
  return res;
end;
$$;

grant execute on function public.get_points_leaderboard(int) to anon, authenticated;

-- 7. Update get_profile_gifts() to include serial_number, supply, sender avatar/badges & is_equipped
create or replace function public.get_profile_gifts(target_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  res jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into res
  from (
    select
      ug.id,
      ug.owner_id,
      ug.sender_id,
      s.username as sender_username,
      s.display_name as sender_display_name,
      s.avatar_data as sender_avatar_data,
      s.badges as sender_badges,
      ug.item_id,
      mi.title as item_title,
      mi.image_key,
      mi.image_data,
      mi.rarity,
      ug.serial_number,
      mi.max_supply,
      mi.minted_count,
      coalesce(p.equipped_gift_id = ug.id, false) as is_equipped,
      ug.note,
      ug.created_at
    from public.user_gifts ug
    join public.market_items mi on mi.id = ug.item_id
    join public.profiles p on p.id = ug.owner_id
    left join public.profiles s on s.id = ug.sender_id
    where ug.owner_id = target_user_id
    order by coalesce(p.equipped_gift_id = ug.id, false) desc, ug.created_at desc
    limit 60
  ) t;
  return res;
end;
$$;

grant execute on function public.get_profile_gifts(uuid) to anon, authenticated;

-- 8. Update purchase_market_item() to enforce max_supply atomically and assign serial_number
create or replace function public.purchase_market_item(
  target_item_id uuid,
  recipient_user_id uuid default null,
  note_text text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  buyer public.profiles%rowtype;
  itm public.market_items%rowtype;
  clean_note text := left(trim(coalesce(note_text, '')), 250);
  target_owner uuid;
  ord_status text := 'fulfilled';
  ord_id uuid;
  next_slots int;
  next_badges text[];
  next_serial int := null;
begin
  if uid is null then
    raise exception 'Войдите в аккаунт SoundHub Social';
  end if;

  select * into itm from public.market_items where id = target_item_id and is_active = true for update;
  if not found then
    raise exception 'Товар не найден или снят с продажи';
  end if;

  if itm.max_supply is not null and itm.minted_count >= itm.max_supply then
    raise exception 'Подарок распродан (лимит % шт. исчерпан)', itm.max_supply;
  end if;

  select * into buyer from public.profiles where id = uid for update;
  if not found then
    raise exception 'Профиль не найден';
  end if;

  if buyer.points_balance < itm.price then
    raise exception 'Недостаточно поинтов (нужно %, у вас %)', itm.price, buyer.points_balance;
  end if;

  next_slots := buyer.extra_username_slots;
  next_badges := coalesce(buyer.badges, '{}'::text[]);
  target_owner := coalesce(recipient_user_id, uid);

  if itm.kind = 'gift' then
    if not exists (select 1 from public.profiles where id = target_owner) then
      raise exception 'Получатель не найден';
    end if;
    ord_status := 'fulfilled';
  elsif itm.kind = 'extra_username' then
    if buyer.extra_username_slots >= 4 then
      raise exception 'У вас уже открыт максимум (5 юзернеймов всего)';
    end if;
    next_slots := buyer.extra_username_slots + 1;
    ord_status := 'fulfilled';
  elsif itm.kind = 'badge_rich' then
    if 'rich' = any(next_badges) then
      raise exception 'У вас уже есть бейдж «Богач»';
    end if;
    next_badges := array_append(next_badges, 'rich');
    ord_status := 'fulfilled';
  elsif itm.kind in ('tg_bear', 'tg_nft', 'custom_badge') then
    if char_length(clean_note) < 2 then
      if itm.kind = 'custom_badge' then
        raise exception 'Опишите, какой бейдж вы хотите';
      else
        raise exception 'Укажите ваш Telegram (@username) для получения подарка';
      end if;
    end if;
    ord_status := 'pending';
  end if;

  perform set_config('soundhub.rpc_bypass', '1', true);

  update public.profiles
  set points_balance = points_balance - itm.price,
      extra_username_slots = next_slots,
      badges = next_badges
  where id = uid
  returning * into buyer;

  if itm.kind = 'gift' then
    update public.market_items
    set minted_count = minted_count + 1
    where id = itm.id
    returning minted_count into next_serial;

    insert into public.user_gifts (owner_id, sender_id, item_id, note, serial_number)
    values (target_owner, uid, itm.id, left(clean_note, 140), next_serial);
  end if;

  insert into public.market_orders (
    user_id, item_id, item_kind, item_title, price_paid, status, details, recipient_id
  )
  values (
    uid, itm.id, itm.kind, itm.title, itm.price, ord_status, clean_note,
    case when itm.kind = 'gift' then target_owner else null end
  )
  returning id into ord_id;

  return jsonb_build_object(
    'balance', buyer.points_balance,
    'order_id', ord_id,
    'status', ord_status,
    'extra_username_slots', buyer.extra_username_slots,
    'badges', buyer.badges,
    'serial_number', next_serial,
    'max_supply', itm.max_supply
  );
end;
$$;

grant execute on function public.purchase_market_item(uuid, uuid, text) to authenticated;

-- 9. RPC: Equip or unequip a gift next to user's nickname
create or replace function public.equip_profile_gift(target_gift_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  rec record;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  perform set_config('soundhub.rpc_bypass', '1', true);

  if target_gift_id is null then
    update public.profiles
    set equipped_gift_id = null,
        equipped_gift_key = null,
        equipped_gift_data = null,
        equipped_gift_title = null,
        equipped_gift_serial = null
    where id = uid;
    return jsonb_build_object('equipped', false);
  end if;

  select ug.id, ug.serial_number, mi.image_key, mi.image_data, mi.title
  into rec
  from public.user_gifts ug
  join public.market_items mi on mi.id = ug.item_id
  where ug.id = target_gift_id and ug.owner_id = uid;

  if not found then
    raise exception 'Подарок не найден в вашем профиле';
  end if;

  update public.profiles
  set equipped_gift_id = rec.id,
      equipped_gift_key = rec.image_key,
      equipped_gift_data = rec.image_data,
      equipped_gift_title = rec.title,
      equipped_gift_serial = rec.serial_number
  where id = uid;

  return jsonb_build_object(
    'equipped', true,
    'id', rec.id,
    'image_key', rec.image_key,
    'image_data', rec.image_data,
    'title', rec.title,
    'serial_number', rec.serial_number
  );
end;
$$;

grant execute on function public.equip_profile_gift(uuid) to authenticated;

-- 10. Update admin_upsert_market_item() to support max_supply & clear_max_supply
drop function if exists public.admin_upsert_market_item(uuid, text, text, text, text, bigint, text, text, text, boolean, int);
drop function if exists public.admin_upsert_market_item(uuid, text, text, text, text, bigint, text, text, text, boolean, int, int, boolean);

create or replace function public.admin_upsert_market_item(
  item_id uuid default null,
  item_slug text default null,
  item_kind text default 'gift',
  item_title text default '',
  item_description text default '',
  item_price bigint default 100,
  item_image_key text default null,
  item_image_data text default null,
  item_rarity text default 'common',
  item_is_active boolean default true,
  item_sort_order int default 100,
  item_max_supply int default null,
  clear_max_supply boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.market_items%rowtype;
  clean_slug text;
  clean_title text := left(trim(coalesce(item_title, '')), 80);
  clean_max int := case when coalesce(item_max_supply, 0) > 0 then item_max_supply else null end;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden';
  end if;
  if clean_title = '' then
    raise exception 'Укажите название товара';
  end if;
  if coalesce(item_price, 0) < 1 then
    raise exception 'Цена должна быть не меньше 1 поинта';
  end if;

  if item_id is not null then
    update public.market_items
    set kind = item_kind,
        title = clean_title,
        description = left(trim(coalesce(item_description, '')), 300),
        price = item_price,
        image_key = case when item_image_key is not null then nullif(trim(item_image_key), '') else image_key end,
        image_data = case when item_image_data is not null then nullif(item_image_data, '') else image_data end,
        rarity = item_rarity,
        is_active = coalesce(item_is_active, true),
        sort_order = coalesce(item_sort_order, sort_order),
        max_supply = case
          when coalesce(clear_max_supply, false) then null
          when clean_max is not null then clean_max
          else max_supply
        end
    where id = item_id
    returning * into saved;
    if not found then
      raise exception 'Товар не найден';
    end if;
  else
    clean_slug := lower(regexp_replace(coalesce(nullif(trim(item_slug), ''), 'custom_' || substr(gen_random_uuid()::text, 1, 8)), '[^a-z0-9_]+', '_', 'g'));
    insert into public.market_items (
      slug, kind, title, description, price, image_key, image_data, rarity, is_active, sort_order, max_supply
    )
    values (
      clean_slug, item_kind, clean_title, left(trim(coalesce(item_description, '')), 300),
      item_price, nullif(trim(coalesce(item_image_key, '')), ''), nullif(coalesce(item_image_data, ''), ''),
      item_rarity, coalesce(item_is_active, true), coalesce(item_sort_order, 100), clean_max
    )
    returning * into saved;
  end if;

  return row_to_json(saved)::jsonb;
end;
$$;

grant execute on function public.admin_upsert_market_item(uuid, text, text, text, text, bigint, text, text, text, boolean, int, int, boolean) to authenticated;



-- SoundHub v1.6.1: Account-bound instant Realtime likes across Phone & PC

create table if not exists public.user_liked_tracks (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null,
  track_data jsonb not null,
  liked_at timestamptz not null default now(),
  primary key (user_id, track_id)
);

create index if not exists idx_user_liked_tracks_user_time
  on public.user_liked_tracks (user_id, liked_at desc);

alter table public.user_liked_tracks replica identity full;

alter table public.user_liked_tracks enable row level security;
alter table public.user_liked_tracks force row level security;

drop policy if exists user_liked_tracks_all_self on public.user_liked_tracks;
create policy user_liked_tracks_all_self on public.user_liked_tracks
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.user_liked_tracks to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.user_liked_tracks;
exception when duplicate_object then null;
end $$;

-- user_library_sync must NOT be in realtime: every save re-sent the whole library to all
-- devices, which saved it again (endless loop, gigabytes of egress).
do $$
begin
  alter publication supabase_realtime drop table public.user_library_sync;
exception when undefined_object then null;
end $$;

insert into public.user_liked_tracks (user_id, track_id, track_data, liked_at)
select
  s.user_id,
  (t.elem->>'id')::text as track_id,
  t.elem as track_data,
  now() - (t.ord * interval '1 second') as liked_at
from public.user_library_sync s
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(s.liked_tracks) = 'array' then s.liked_tracks else '[]'::jsonb end
) with ordinality as t(elem, ord)
where coalesce(t.elem->>'id', '') <> ''
on conflict (user_id, track_id) do nothing;

-- ─── v1.8.0: hidden wall + own devices ("continue here") ─────────────────────────
-- Idempotent; everything below this line is applied on its own after a data restore.
alter table public.profiles add column if not exists hide_wall boolean not null default false;

drop policy if exists profile_comments_select_auth on public.profile_comments;
create policy profile_comments_select_auth on public.profile_comments
  for select to authenticated
  using (
    not public.is_blocked_pair(auth.uid(), profile_id)
    and not public.is_blocked_pair(auth.uid(), author_id)
    and (
      auth.uid() = profile_id
      or auth.uid() = author_id
      or public.is_admin(auth.uid())
      or not exists (select 1 from public.profiles p where p.id = profile_id and p.hide_wall)
    )
  );

drop policy if exists profile_comments_insert_auth on public.profile_comments;
create policy profile_comments_insert_auth on public.profile_comments
  for insert to authenticated
  with check (
    auth.uid() = author_id
    and not public.is_blocked_pair(auth.uid(), profile_id)
    and not public.is_profile_banned(auth.uid())
    and (
      auth.uid() = profile_id
      or not exists (select 1 from public.profiles p where p.id = profile_id and p.hide_wall)
    )
  );

create table if not exists public.playback_devices (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  device_id text not null check (char_length(device_id) between 8 and 64),
  platform text not null check (platform in ('desktop', 'ios', 'android')),
  is_playing boolean not null default false,
  position_sec int not null default 0 check (position_sec between 0 and 86400),
  -- current track first, then what is up next
  tracks jsonb not null default '[]'::jsonb
    check (jsonb_typeof(tracks) = 'array' and octet_length(tracks::text) <= 40000),
  -- set by another device of the same user that took playback over
  paused_by text check (paused_by is null or char_length(paused_by) <= 64),
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

drop trigger if exists trg_playback_devices_updated on public.playback_devices;
-- v1.8.2: remote control. Another device of the same user writes it, the target runs it and clears it.
alter table public.playback_devices add column if not exists command text
  check (command is null or command in ('play', 'pause', 'next', 'prev'));

create trigger trg_playback_devices_updated
  before update on public.playback_devices
  for each row execute function public.touch_updated_at();

alter table public.playback_devices enable row level security;
alter table public.playback_devices force row level security;
drop policy if exists playback_devices_all_self on public.playback_devices;
create policy playback_devices_all_self on public.playback_devices
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
revoke all on public.playback_devices from anon;
grant select, insert, update, delete on public.playback_devices to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.playback_devices;
exception when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';

-- v1.8.2: monthly listening per device, for the month / year recap. Only the user can read it.
create table if not exists public.listening_months (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  device_id text not null check (char_length(device_id) between 8 and 64),
  -- '2026-00' = listened before months were counted, belongs to the year only
  month text not null check (month ~ '^20[0-9]{2}-(0[0-9]|1[0-2])$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 250000),
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id, month)
);
drop trigger if exists trg_listening_months_updated on public.listening_months;
create trigger trg_listening_months_updated
  before update on public.listening_months
  for each row execute function public.touch_updated_at();
alter table public.listening_months enable row level security;
alter table public.listening_months force row level security;
drop policy if exists listening_months_all_self on public.listening_months;
create policy listening_months_all_self on public.listening_months
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
revoke all on public.listening_months from anon;
grant select, insert, update, delete on public.listening_months to authenticated;

notify pgrst, 'reload schema';

-- A closed app never says it stopped. Activity is written on every track change, so a row that is
-- older than its track (plus 5 minutes) is no longer playing. ponytail: one track on repeat also goes quiet.
create or replace function public.expire_listening_activity() returns void
language sql security definer set search_path = '' as $$
  update public.listening_activity set is_playing = false
  where is_playing and updated_at < now() - make_interval(secs => greatest(coalesce(track_duration, 0), 300) + 300);
$$;
revoke all on function public.expire_listening_activity() from public, anon, authenticated;
create extension if not exists pg_cron;
select cron.schedule('expire-listening-activity', '* * * * *', 'select public.expire_listening_activity()');
select cron.schedule('trim-cron-log', '10 4 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);

-- Shared mix with one friend. Likes stay private: only an accepted friend gets a few of them, a new part every day,
-- and nobody who hides what they listen to takes part.
create or replace function public.taste_artists(u uuid) returns table(artist text, n bigint)
language sql stable security definer set search_path = '' as $$
  select a, count(*) from (
    select btrim(regexp_split_to_table(lower(left(track_data->>'artist', 160)), '\s*(?:,|&|×)\s*|\s+f(?:ea)?t\.?\s+')) as a
    from public.user_liked_tracks where user_id = u
  ) s where a <> '' group by a
$$;
revoke all on function public.taste_artists(uuid) from public, anon, authenticated;

create or replace function public.friend_mix(friend uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  mine int; theirs int; score float8; common jsonb; tracks jsonb;
begin
  if me is null or friend is null or not public.are_friends(me, friend) then return null; end if;
  if exists (select 1 from public.profiles where id in (me, friend) and not coalesce(share_activity, true)) then
    return jsonb_build_object('hidden', true);
  end if;
  select count(*) into mine from public.user_liked_tracks where user_id = me;
  select count(*) into theirs from public.user_liked_tracks where user_id = friend;
  if least(mine, theirs) < 5 then
    return jsonb_build_object('few', true, 'mine', mine < 5);
  end if;
  with a as (select * from public.taste_artists(me)), b as (select * from public.taste_artists(friend)),
       c as (select a.artist, a.n an, b.n bn from a join b using (artist))
  select sqrt(coalesce((select sum(ln(1 + an) * ln(1 + bn)) from c), 0)
           / nullif(sqrt((select sum(ln(1 + n) ^ 2) from a) * (select sum(ln(1 + n) ^ 2) from b)), 0)),
         coalesce((select jsonb_agg(artist) from (select artist from c order by least(an, bn) desc, an + bn desc, artist limit 12) t), '[]')
    into score, common;
  -- songs by artists both like go first, the rest changes every day
  select coalesce(jsonb_agg(t.track_data), '[]') into tracks from (
    select l.track_data from public.user_liked_tracks l
    where l.user_id = friend
    order by exists (select 1 from jsonb_array_elements_text(common) x where strpos(lower(l.track_data->>'artist'), x) > 0) desc,
             md5(l.track_id || current_date::text || me::text)
    limit 20) t;
  return jsonb_build_object('match', round(coalesce(score, 0) * 100), 'common', common, 'tracks', tracks);
end $$;
revoke all on function public.friend_mix(uuid) from public, anon;
grant execute on function public.friend_mix(uuid) to authenticated;
notify pgrst, 'reload schema';

-- ============================================================
-- 2026-12-28 security fixes
-- ============================================================
-- A new profile may not arrive with points, badges or bans already set.
create or replace function public.protect_profile_insert_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('soundhub.rpc_bypass', true), '') = '1' then return new; end if;
  if auth.uid() is not null and not public.is_admin(auth.uid()) then
    new.badges := '{}'; new.extra_usernames := '{}'; new.extra_username_slots := 0;
    new.points_balance := 0; new.points_earned_total := 0; new.points_last_claim_at := null;
    new.points_today := 0; new.points_today_date := null;
    new.equipped_gift_id := null; new.equipped_gift_key := null; new.equipped_gift_data := null;
    new.equipped_gift_title := null; new.equipped_gift_serial := null;
    new.chat_ban_until := null; new.chat_ban_reason := ''; new.profile_ban_until := null; new.profile_ban_reason := '';
  end if;
  return new;
end $$;
drop trigger if exists trg_profiles_protect_insert on public.profiles;
create trigger trg_profiles_protect_insert before insert on public.profiles
  for each row execute function public.protect_profile_insert_fields();

-- Accepting a request may only change its status, never who sent it.
revoke update on public.friendships from authenticated, anon;
grant update (status) on public.friendships to authenticated;

-- "Forgot password" tells the user when no account uses the address.
create or replace function public.email_registered(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users where email = lower(trim(p_email)));
$$;
revoke all on function public.email_registered(text) from public;
grant execute on function public.email_registered(text) to anon, authenticated;

-- Ids of playlists deleted on some device. Its own column, so clients that do not know it never erase it.
alter table public.user_library_sync add column if not exists deleted_playlists jsonb not null default '[]'::jsonb;

-- ─── Chat reactions ────────────────────────────────────────────────────────────
-- One reaction per person per message. Taking a reaction back stores an empty emoji instead of
-- deleting the row: realtime sends row deletes to every subscriber, updates only to the two participants.
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  emoji      text not null check (emoji in ('', '❤️', '🔥', '😂', '😮', '😢', '👍')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.message_reactions enable row level security;
alter table public.message_reactions force row level security;

-- Runs as the owner so the check does not depend on the caller's own view of messages
create or replace function public.is_message_participant(mid uuid, uid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.messages m where m.id = mid and uid in (m.sender_id, m.recipient_id));
$$;
revoke all on function public.is_message_participant(uuid, uuid) from public, anon;
grant execute on function public.is_message_participant(uuid, uuid) to authenticated;

drop policy if exists message_reactions_select on public.message_reactions;
create policy message_reactions_select on public.message_reactions
  for select to authenticated
  using (public.is_message_participant(message_id, auth.uid()));

drop policy if exists message_reactions_insert on public.message_reactions;
create policy message_reactions_insert on public.message_reactions
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_message_participant(message_id, auth.uid()));

drop policy if exists message_reactions_update on public.message_reactions;
create policy message_reactions_update on public.message_reactions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_message_participant(message_id, auth.uid()));

grant select, insert, update on public.message_reactions to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.message_reactions;
exception when duplicate_object then null;
end $$;

-- ─── Playlist by link ──────────────────────────────────────────────────────────
-- A playlist shared by a link. Nobody can list the table: reading goes through get_shared_playlist(id),
-- so a playlist is visible only to those who have its link. Writing goes through share_playlist().
create table if not exists public.shared_playlists (
  id         text primary key default translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_'),
  owner      uuid not null references public.profiles(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  cover      text check (cover is null or (cover ~ '^https://' and char_length(cover) <= 500)),
  tracks     jsonb not null check (jsonb_typeof(tracks) = 'array' and jsonb_array_length(tracks) <= 1000 and octet_length(tracks::text) <= 400000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shared_playlists_owner_idx on public.shared_playlists(owner);

alter table public.shared_playlists enable row level security;
alter table public.shared_playlists force row level security;
revoke all on public.shared_playlists from anon, authenticated;

-- The owner may see and remove their own links
drop policy if exists shared_playlists_own_select on public.shared_playlists;
create policy shared_playlists_own_select on public.shared_playlists
  for select to authenticated using (owner = auth.uid());
drop policy if exists shared_playlists_own_delete on public.shared_playlists;
create policy shared_playlists_own_delete on public.shared_playlists
  for delete to authenticated using (owner = auth.uid());
grant select, delete on public.shared_playlists to authenticated;

-- Makes a link, or refreshes the caller's own one when p_id is theirs. Returns the id of the link.
create or replace function public.share_playlist(p_id text, p_name text, p_cover text, p_tracks jsonb)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_name text := left(coalesce(nullif(trim(p_name), ''), 'Playlist'), 120);
  v_cover text := case when p_cover ~ '^https://' and char_length(p_cover) <= 500 then p_cover end;
  v_id text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_tracks is null or jsonb_typeof(p_tracks) <> 'array' then raise exception 'Bad track list'; end if;
  if jsonb_array_length(p_tracks) > 1000 then raise exception 'Too many tracks (1000 at most)'; end if;
  if octet_length(p_tracks::text) > 400000 then raise exception 'Playlist is too large'; end if;

  update public.shared_playlists
     set name = v_name, cover = v_cover, tracks = p_tracks, updated_at = now()
   where id = p_id and owner = me
   returning id into v_id;
  if v_id is not null then return v_id; end if;

  if (select count(*) from public.shared_playlists where owner = me) >= 100 then
    raise exception 'Too many shared playlists (100 at most)';
  end if;
  insert into public.shared_playlists (owner, name, cover, tracks)
  values (me, v_name, v_cover, p_tracks)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.share_playlist(text, text, text, jsonb) from public, anon;
grant execute on function public.share_playlist(text, text, text, jsonb) to authenticated;

-- Anyone with the link reads the playlist; null when there is no such link.
create or replace function public.get_shared_playlist(p_id text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'cover', s.cover, 'tracks', s.tracks, 'updatedAt', s.updated_at,
    'ownerName', p.display_name, 'ownerUsername', p.username)
  from public.shared_playlists s join public.profiles p on p.id = s.owner
  where s.id = p_id;
$$;
revoke all on function public.get_shared_playlist(text) from public;
grant execute on function public.get_shared_playlist(text) to anon, authenticated;

-- Referrals and the "invite a friend" contest
create table if not exists public.referrals (
  invitee_id uuid primary key references auth.users(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  counted_at timestamptz
);
create index if not exists referrals_inviter_idx on public.referrals(inviter_id);
alter table public.referrals enable row level security;

create table if not exists public.contests (
  key text primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  drawn_at timestamptz,
  winners uuid[] not null default '{}'
);
alter table public.contests enable row level security;

create table if not exists public.contest_contacts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  telegram text not null,
  updated_at timestamptz not null default now()
);
alter table public.contest_contacts enable row level security;

-- An invited friend counts once they have listened for about 10 minutes (30 points).
-- Both get 600 points; the inviter is paid for the first 10 friends only.
create or replace function public.referral_count(inv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.referrals%rowtype; paid int;
begin
  update public.referrals set counted_at = now()
    where invitee_id = inv and counted_at is null returning * into r;
  if not found then return; end if;
  perform set_config('soundhub.rpc_bypass', '1', true);
  update public.profiles set points_balance = points_balance + 600,
    points_earned_total = points_earned_total + 600 where id = inv;
  select count(*) into paid from public.referrals where inviter_id = r.inviter_id and counted_at is not null;
  if paid <= 10 then
    update public.profiles set points_balance = points_balance + 600,
      points_earned_total = points_earned_total + 600 where id = r.inviter_id;
  end if;
end $$;
revoke all on function public.referral_count(uuid) from public, anon, authenticated;

create or replace function public.trg_referral_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.referral_count(new.id);
  return null;
end $$;
drop trigger if exists trg_profiles_referral_count on public.profiles;
create trigger trg_profiles_referral_count after update of points_earned_total on public.profiles
  for each row when (old.points_earned_total < 30 and new.points_earned_total >= 30)
  execute function public.trg_referral_count();

create or replace function public.set_inviter(p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me public.profiles%rowtype; inviter uuid;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select * into me from public.profiles where id = uid;
  if not found then raise exception 'Profile not found'; end if;
  if exists (select 1 from public.referrals where invitee_id = uid) then raise exception 'ref_already_set'; end if;
  if me.created_at < now() - interval '7 days' then raise exception 'ref_too_late'; end if;
  select id into inviter from public.profiles
    where lower(username) = lower(ltrim(trim(coalesce(p_username, '')), '@')) limit 1;
  if inviter is null then raise exception 'ref_not_found'; end if;
  if inviter = uid then raise exception 'ref_self'; end if;
  if exists (select 1 from public.referrals where invitee_id = inviter and inviter_id = uid) then
    raise exception 'ref_self';
  end if;
  insert into public.referrals (invitee_id, inviter_id) values (uid, inviter);
  if me.points_earned_total >= 30 then perform public.referral_count(uid); end if;
end $$;
revoke all on function public.set_inviter(text) from public, anon;
grant execute on function public.set_inviter(text) to authenticated;

create or replace function public.set_contest_telegram(p_telegram text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t text := ltrim(trim(coalesce(p_telegram, '')), '@');
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if t !~ '^[A-Za-z0-9_]{4,32}$' then raise exception 'ref_bad_telegram'; end if;
  insert into public.contest_contacts (user_id, telegram) values (uid, t)
    on conflict (user_id) do update set telegram = excluded.telegram, updated_at = now();
end $$;
revoke all on function public.set_contest_telegram(text) from public, anon;
grant execute on function public.set_contest_telegram(text) to authenticated;

-- One ticket per person who invited at least one counted friend inside the contest dates.
-- The first call after the end draws 6 random ticket holders, once.
create or replace function public.get_referral_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.contests%rowtype; res jsonb; me public.profiles%rowtype;
begin
  select * into c from public.contests where key = 'invite-friend';
  if found and c.drawn_at is null and now() >= c.ends_at then
    update public.contests set drawn_at = now(), winners = array(
      select t.inviter_id from (
        select distinct r.inviter_id from public.referrals r
        where r.counted_at >= c.starts_at and r.counted_at < c.ends_at
          and not public.is_admin(r.inviter_id) and not public.is_profile_banned(r.inviter_id)
      ) t order by random() limit 6)
    where key = 'invite-friend' and drawn_at is null;
    select * into c from public.contests where key = 'invite-friend';
  end if;
  res := jsonb_build_object('contest', case when c.key is null then null else jsonb_build_object(
    'starts_at', c.starts_at, 'ends_at', c.ends_at, 'drawn', c.drawn_at is not null,
    'participants', (select count(distinct r.inviter_id) from public.referrals r
      where r.counted_at >= c.starts_at and r.counted_at < c.ends_at and not public.is_admin(r.inviter_id)),
    'winners', coalesce((select jsonb_agg(jsonb_build_object('place', w.ord, 'user_id', p.id,
        'username', p.username, 'display_name', p.display_name, 'avatar_data', p.avatar_data) order by w.ord)
      from unnest(c.winners) with ordinality w(id, ord) join public.profiles p on p.id = w.id), '[]'::jsonb)
  ) end);
  if uid is null then return res; end if;
  select * into me from public.profiles where id = uid;
  if not found then return res; end if;
  return res || jsonb_build_object('me', jsonb_build_object(
    'invited_by', (select p.username from public.referrals r join public.profiles p on p.id = r.inviter_id where r.invitee_id = uid),
    'can_set_inviter', me.created_at >= now() - interval '7 days'
      and not exists (select 1 from public.referrals where invitee_id = uid),
    'counted', (select count(*) from public.referrals where inviter_id = uid and counted_at is not null),
    'pending', (select count(*) from public.referrals where inviter_id = uid and counted_at is null),
    'has_ticket', c.key is not null and exists (select 1 from public.referrals r where r.inviter_id = uid
      and r.counted_at >= c.starts_at and r.counted_at < c.ends_at),
    'telegram', (select telegram from public.contest_contacts where user_id = uid)
  ));
end $$;
grant execute on function public.get_referral_state() to anon, authenticated;

-- ─── Friend streaks ──────────────────────────────────────────
-- A streak is the number of consecutive UTC days on which both sides sent each other at least one message
-- (a shared track is a message too). `days` is the run that ends today or yesterday, `best` the longest ever.
-- ponytail: counted from public.messages on every call, no extra table or trigger on the chat path.
-- A deleted message can shorten a streak; move to a per-pair daily table if that or the scan cost matters.
create or replace function public.get_friend_streaks()
returns table(peer_id uuid, days int, today_done boolean, best int)
language sql stable security definer set search_path = public as $$
  with d as (
    select case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end as peer,
           (m.created_at at time zone 'UTC')::date as day,
           bool_or(m.sender_id = auth.uid()) as i_sent,
           bool_or(m.sender_id <> auth.uid()) as they_sent
    from public.messages m
    where auth.uid() in (m.sender_id, m.recipient_id)
    group by 1, 2
  ), mutual as (
    select peer, day, day - (row_number() over (partition by peer order by day))::int as grp
    from d where i_sent and they_sent
  ), runs as (
    select peer, count(*)::int as len, max(day) as last_day from mutual group by peer, grp
  ), t as (select (now() at time zone 'UTC')::date as today)
  select r.peer,
         coalesce(max(r.len) filter (where r.last_day >= t.today - 1), 0)::int,
         coalesce(bool_or(r.last_day = t.today), false),
         max(r.len)::int
  from runs r cross join t
  group by r.peer;
$$;
revoke all on function public.get_friend_streaks() from public;
grant execute on function public.get_friend_streaks() to authenticated;
