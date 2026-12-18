-- OscarTracker: comunidades y seguimiento compartido de películas.
-- Ejecutar una sola vez en Supabase SQL Editor.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  display_name text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1))
  )
  on conflict (id) do update set
    email = excluded.email,
    display_name = coalesce(public.profiles.display_name, excluded.display_name);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
after insert or update of email, raw_user_meta_data on auth.users
for each row execute procedure public.handle_new_user_profile();

-- Backfill para cuentas que ya existían antes de instalar esta mejora.
insert into public.profiles (id, email, display_name)
select id, lower(email), coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', split_part(email, '@', 1))
from auth.users
on conflict (id) do update set email = excluded.email;

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create table if not exists public.community_movie_tracking (
  community_id uuid not null references public.communities(id) on delete cascade,
  movie_id text not null,
  edition_id text not null,
  marked_by uuid not null references auth.users(id) on delete cascade,
  marked_at timestamptz not null default now(),
  primary key (community_id, movie_id, edition_id)
);

create index if not exists community_members_user_idx on public.community_members(user_id);
create index if not exists community_movie_tracking_edition_idx on public.community_movie_tracking(community_id, edition_id);

alter table public.profiles enable row level security;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.community_movie_tracking enable row level security;

create or replace function public.is_community_member(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.community_members where community_id = p_community_id and user_id = auth.uid());
$$;

create or replace function public.create_community(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_community_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  if char_length(trim(p_name)) not between 2 and 60 then raise exception 'El nombre debe tener entre 2 y 60 caracteres.'; end if;
  insert into public.communities(name, owner_id) values (trim(p_name), auth.uid()) returning id into new_community_id;
  insert into public.community_members(community_id, user_id, role) values (new_community_id, auth.uid(), 'owner');
  return new_community_id;
end;
$$;

drop policy if exists "profiles visible to self or community peers" on public.profiles;
create policy "profiles visible to self or community peers" on public.profiles
for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.community_members mine
    join public.community_members theirs on theirs.community_id = mine.community_id
    where mine.user_id = auth.uid() and theirs.user_id = profiles.id
  )
);

drop policy if exists "members can read their communities" on public.communities;
create policy "members can read their communities" on public.communities
for select to authenticated using (public.is_community_member(id));
drop policy if exists "authenticated users can create communities" on public.communities;
create policy "authenticated users can create communities" on public.communities
for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "owners can update their communities" on public.communities;
create policy "owners can update their communities" on public.communities
for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "owners can delete their communities" on public.communities;
create policy "owners can delete their communities" on public.communities
for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "members can read membership list" on public.community_members;
create policy "members can read membership list" on public.community_members
for select to authenticated using (public.is_community_member(community_id));
drop policy if exists "members can read shared movie checks" on public.community_movie_tracking;
create policy "members can read shared movie checks" on public.community_movie_tracking
for select to authenticated using (public.is_community_member(community_id));
drop policy if exists "members can mark shared movies" on public.community_movie_tracking;
create policy "members can mark shared movies" on public.community_movie_tracking
for insert to authenticated with check (marked_by = auth.uid() and public.is_community_member(community_id));
drop policy if exists "members can unmark shared movies" on public.community_movie_tracking;
create policy "members can unmark shared movie checks" on public.community_movie_tracking
for delete to authenticated using (public.is_community_member(community_id));

create or replace function public.add_community_member(p_community_id uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user uuid;
  target_email text := lower(trim(p_email));
begin
  if not exists (select 1 from public.communities c where c.id = p_community_id and c.owner_id = auth.uid()) then
    raise exception 'Solo el administrador de la comunidad puede agregar integrantes.';
  end if;
  select id into target_user from public.profiles where lower(email) = target_email;
  if target_user is null then
    raise exception 'No existe una cuenta registrada con ese correo. La persona debe crear su cuenta primero.';
  end if;
  insert into public.community_members (community_id, user_id, role)
  values (p_community_id, target_user, 'member')
  on conflict (community_id, user_id) do nothing;
  return jsonb_build_object('user_id', target_user, 'added', true);
end;
$$;

create or replace function public.remove_community_member(p_community_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.communities c where c.id = p_community_id and c.owner_id = auth.uid()) then
    raise exception 'Solo el administrador de la comunidad puede quitar integrantes.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Transfiere la administración o elimina la comunidad para salir como administrador.';
  end if;
  delete from public.community_members where community_id = p_community_id and user_id = p_user_id;
end;
$$;

grant execute on function public.create_community(text) to authenticated;
grant execute on function public.is_community_member(uuid) to authenticated;
grant execute on function public.add_community_member(uuid, text) to authenticated;
grant execute on function public.remove_community_member(uuid, uuid) to authenticated;


-- Permisos SQL; las políticas RLS anteriores limitan qué filas puede ver o modificar cada usuario.
grant select on public.profiles, public.communities, public.community_members, public.community_movie_tracking to authenticated;
grant insert, delete on public.community_movie_tracking to authenticated;
