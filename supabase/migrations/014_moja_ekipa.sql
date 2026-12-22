-- Na Moto: moja ekipa (znajomi i wspólny czat). Można uruchamiać wielokrotnie.
create table if not exists public.crews (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Moja ekipa' check (char_length(btrim(name)) between 1 and 40),
  owner uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.crew_members (
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid default auth.uid() references public.profiles(id) on delete set null,
  joined_at timestamptz, -- puste = zaproszony, jeszcze nie przyjął
  created_at timestamptz not null default now(),
  primary key (crew_id, user_id)
);
create table if not exists public.crew_messages (
  id bigint generated always as identity primary key,
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists crew_members_user on public.crew_members(user_id);
create index if not exists crew_messages_crew on public.crew_messages(crew_id, created_at desc);
alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
alter table public.crew_messages enable row level security;

-- Członek (przyjął zaproszenie) i osoba, która widzi ekipę (także zaproszona)
create or replace function public.in_crew(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_approved() and exists (select 1 from public.crew_members where crew_id = c and user_id = auth.uid() and joined_at is not null);
$$;
create or replace function public.sees_crew(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_approved() and exists (select 1 from public.crew_members where crew_id = c and user_id = auth.uid());
$$;
create or replace function public.owns_crew(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_approved() and exists (select 1 from public.crews where id = c and owner = auth.uid());
$$;
revoke execute on function public.in_crew(uuid), public.sees_crew(uuid), public.owns_crew(uuid) from public, anon;
grant execute on function public.in_crew(uuid), public.sees_crew(uuid), public.owns_crew(uuid) to authenticated;

drop policy if exists "ekipa: odczyt" on public.crews;
create policy "ekipa: odczyt" on public.crews for select to authenticated using (public.is_approved() and (owner = auth.uid() or public.sees_crew(id)));
drop policy if exists "ekipa: zakładanie" on public.crews;
create policy "ekipa: zakładanie" on public.crews for insert to authenticated with check (public.is_approved() and owner = auth.uid());
drop policy if exists "ekipa: nazwa" on public.crews;
create policy "ekipa: nazwa" on public.crews for update to authenticated using (public.is_approved() and owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "ekipa: usuwanie" on public.crews;
create policy "ekipa: usuwanie" on public.crews for delete to authenticated using (public.is_approved() and owner = auth.uid());

drop policy if exists "członkowie: odczyt" on public.crew_members;
create policy "członkowie: odczyt" on public.crew_members for select to authenticated using (public.sees_crew(crew_id));
drop policy if exists "członkowie: zapraszanie" on public.crew_members;
create policy "członkowie: zapraszanie" on public.crew_members for insert to authenticated
  with check (public.in_crew(crew_id) and invited_by = auth.uid() and joined_at is null
    and exists (select 1 from public.profiles p where p.id = user_id and p.status = 'approved'));
drop policy if exists "członkowie: przyjęcie" on public.crew_members;
create policy "członkowie: przyjęcie" on public.crew_members for update to authenticated
  using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid());
drop policy if exists "członkowie: wyjście" on public.crew_members;
create policy "członkowie: wyjście" on public.crew_members for delete to authenticated
  using (public.is_approved() and ((user_id = auth.uid() and not public.owns_crew(crew_id)) or (public.owns_crew(crew_id) and user_id <> auth.uid())));

drop policy if exists "czat ekipy: odczyt" on public.crew_messages;
create policy "czat ekipy: odczyt" on public.crew_messages for select to authenticated using (public.in_crew(crew_id));
drop policy if exists "czat ekipy: pisanie" on public.crew_messages;
create policy "czat ekipy: pisanie" on public.crew_messages for insert to authenticated with check (user_id = auth.uid() and public.in_crew(crew_id));

revoke all on public.crews, public.crew_members, public.crew_messages from anon, authenticated;
grant select, delete on public.crews to authenticated;
grant insert (name), update (name) on public.crews to authenticated;
grant select, delete on public.crew_members to authenticated;
grant insert (crew_id, user_id), update (joined_at) on public.crew_members to authenticated;
grant select on public.crew_messages to authenticated;
grant insert (crew_id, body) on public.crew_messages to authenticated;
grant all on public.crews, public.crew_members, public.crew_messages to service_role;

-- Założyciel od razu jest członkiem
create or replace function public.crew_owner_joins()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.crew_members (crew_id, user_id, invited_by, joined_at) values (new.id, new.owner, new.owner, now()) on conflict do nothing;
  return new;
end $$;
drop trigger if exists crew_owner_joins on public.crews;
create trigger crew_owner_joins after insert on public.crews for each row execute function public.crew_owner_joins();

-- Powiadomienia: zaproszenie do ekipy i wiadomości na czacie
create extension if not exists pg_net;
create or replace function public.push_crew()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://tiprylxqumfkgivnhxmo.supabase.co/functions/v1/notify',
    body := jsonb_build_object('table', TG_TABLE_NAME, 'id', case when TG_TABLE_NAME = 'crew_members' then (to_jsonb(new)->>'crew_id') || ':' || (to_jsonb(new)->>'user_id') else to_jsonb(new)->>'id' end),
    headers := '{"Content-Type":"application/json"}'::jsonb
  );
  return new;
end $$;
drop trigger if exists push_crew_invite on public.crew_members;
create trigger push_crew_invite after insert on public.crew_members for each row when (new.joined_at is null) execute function public.push_crew();
drop trigger if exists push_crew_message on public.crew_messages;
create trigger push_crew_message after insert on public.crew_messages for each row execute function public.push_crew();
revoke execute on function public.crew_owner_joins(), public.push_crew() from public, anon, authenticated;

-- Zmiany na żywo w otwartej aplikacji
do $$ declare t text; begin
  foreach t in array array['crew_members', 'crew_messages'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
