-- GuildMe database schema for Supabase PostgreSQL.
-- Run this entire script in the Supabase SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'GuildMe member',
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.servers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  description text default '',
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.server_members (
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (server_id, user_id)
);

create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 40),
  type text not null default 'text' check (type in ('text')),
  created_at timestamptz not null default now(),
  unique (server_id, name)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_server_members_user on public.server_members(user_id);
create index if not exists idx_channels_server on public.channels(server_id);
create index if not exists idx_messages_channel_created on public.messages(channel_id, created_at);

create or replace function public.is_server_member(target_server uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.server_members
    where server_id = target_server and user_id = auth.uid()
  );
$$;

create or replace function public.is_channel_member(target_channel uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.channels c
    join public.server_members sm on sm.server_id = c.server_id
    where c.id = target_channel and sm.user_id = auth.uid()
  );
$$;

create or replace function public.is_server_admin(target_server uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.server_members
    where server_id = target_server
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

create or replace function public.create_server(server_name text, server_description text default '')
returns public.servers language plpgsql security definer set search_path = public
as $$
declare
  created_server public.servers;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if char_length(trim(server_name)) < 2 or char_length(trim(server_name)) > 40 then
    raise exception 'Server name must be 2–40 characters';
  end if;

  insert into public.servers (name, description, owner_id)
  values (trim(server_name), coalesce(server_description, ''), auth.uid())
  returning * into created_server;

  insert into public.server_members (server_id, user_id, role)
  values (created_server.id, auth.uid(), 'owner');

  return created_server;
end;
$$;

revoke all on function public.create_server(text, text) from public;
grant execute on function public.create_server(text, text) to authenticated;

create or replace function public.join_server(target_server uuid)
returns boolean language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not exists (select 1 from public.servers where id = target_server) then
    raise exception 'Server not found';
  end if;

  insert into public.server_members (server_id, user_id, role)
  values (target_server, auth.uid(), 'member')
  on conflict (server_id, user_id) do nothing;

  return true;
end;
$$;

revoke all on function public.join_server(uuid) from public;
grant execute on function public.join_server(uuid) to authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'display_name',''), split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.servers enable row level security;
alter table public.server_members enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Profiles visible to authenticated users" on public.profiles;
create policy "Profiles visible to authenticated users" on public.profiles
for select to authenticated using (true);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "Members can view their servers" on public.servers;
create policy "Members can view their servers" on public.servers
for select to authenticated using (public.is_server_member(id));
drop policy if exists "Authenticated users can create servers" on public.servers;

drop policy if exists "Members can view memberships in their servers" on public.server_members;
create policy "Members can view memberships in their servers" on public.server_members
for select to authenticated using (public.is_server_member(server_id));
drop policy if exists "Users can join a server" on public.server_members;
create policy "Users can join a server" on public.server_members
for insert to authenticated with check (user_id = auth.uid() and role = 'member');

drop policy if exists "Members can view channels" on public.channels;
create policy "Members can view channels" on public.channels
for select to authenticated using (public.is_server_member(server_id));
drop policy if exists "Members can create channels" on public.channels;
create policy "Members can create channels" on public.channels
for insert to authenticated with check (public.is_server_admin(server_id));

drop policy if exists "Members can view channel messages" on public.messages;
create policy "Members can view channel messages" on public.messages
for select to authenticated using (public.is_channel_member(channel_id));
drop policy if exists "Members can send channel messages" on public.messages;
create policy "Members can send channel messages" on public.messages
for insert to authenticated with check (
  user_id = auth.uid() and public.is_channel_member(channel_id)
);
drop policy if exists "Users can edit their own messages" on public.messages;
create policy "Users can edit their own messages" on public.messages
for update to authenticated using (
  user_id = auth.uid() and public.is_channel_member(channel_id)
) with check (
  user_id = auth.uid() and public.is_channel_member(channel_id)
);
drop policy if exists "Users can delete their own messages" on public.messages;
create policy "Users can delete their own messages" on public.messages
for delete to authenticated using (
  user_id = auth.uid() and public.is_channel_member(channel_id)
);

-- Enable realtime publication for chat messages.
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
when undefined_object then
  raise notice 'supabase_realtime publication not found; enable Realtime for messages in Supabase dashboard.';
end $$;
