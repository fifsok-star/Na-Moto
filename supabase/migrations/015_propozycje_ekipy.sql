-- Na Moto: propozycje wypadów w ekipie (głosowanie i tworzenie przejazdu). Można uruchamiać wielokrotnie. Wymaga pliku 014.
create table if not exists public.crew_plans (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  note text check (char_length(note) <= 500),
  start_at timestamptz,
  route_id uuid references public.routes(id) on delete set null,
  ride_id uuid references public.rides(id) on delete set null, -- przejazd utworzony z propozycji
  created_at timestamptz not null default now()
);
create table if not exists public.crew_plan_votes (
  plan_id uuid not null references public.crew_plans(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  vote text not null check (vote in ('yes', 'maybe', 'no')),
  primary key (plan_id, user_id)
);
create index if not exists crew_plans_crew on public.crew_plans(crew_id, created_at desc);
create index if not exists crew_plans_route on public.crew_plans(route_id);
alter table public.crew_plans enable row level security;
alter table public.crew_plan_votes enable row level security;

create or replace function public.in_plan_crew(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.crew_plans where id = p and public.in_crew(crew_id));
$$;
-- Trasa zaproponowana ekipie jest widoczna dla jej członków
create or replace function public.crew_route(r uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.crew_plans where route_id = r and public.in_crew(crew_id));
$$;
create or replace function public.my_route(r uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.routes where id = r and owner = auth.uid());
$$;
create or replace function public.my_ride(r uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rides where id = r and organizer = auth.uid());
$$;
revoke execute on function public.in_plan_crew(uuid), public.crew_route(uuid), public.my_route(uuid), public.my_ride(uuid) from public, anon;
grant execute on function public.in_plan_crew(uuid), public.crew_route(uuid), public.my_route(uuid), public.my_ride(uuid) to authenticated;

drop policy if exists "wypady: odczyt" on public.crew_plans;
create policy "wypady: odczyt" on public.crew_plans for select to authenticated using (public.in_crew(crew_id));
drop policy if exists "wypady: dodawanie" on public.crew_plans;
create policy "wypady: dodawanie" on public.crew_plans for insert to authenticated
  with check (user_id = auth.uid() and public.in_crew(crew_id) and ride_id is null and (route_id is null or public.my_route(route_id)));
drop policy if exists "wypady: przejazd" on public.crew_plans;
create policy "wypady: przejazd" on public.crew_plans for update to authenticated
  using (public.in_crew(crew_id) and ride_id is null) with check (public.in_crew(crew_id) and public.my_ride(ride_id));
drop policy if exists "wypady: usuwanie" on public.crew_plans;
create policy "wypady: usuwanie" on public.crew_plans for delete to authenticated
  using (public.is_approved() and (user_id = auth.uid() or public.owns_crew(crew_id)));

drop policy if exists "głosy: odczyt" on public.crew_plan_votes;
create policy "głosy: odczyt" on public.crew_plan_votes for select to authenticated using (public.in_plan_crew(plan_id));
drop policy if exists "głosy: dodawanie" on public.crew_plan_votes;
create policy "głosy: dodawanie" on public.crew_plan_votes for insert to authenticated with check (user_id = auth.uid() and public.in_plan_crew(plan_id));
drop policy if exists "głosy: zmiana" on public.crew_plan_votes;
create policy "głosy: zmiana" on public.crew_plan_votes for update to authenticated
  using (user_id = auth.uid() and public.in_plan_crew(plan_id)) with check (user_id = auth.uid());

revoke all on public.crew_plans, public.crew_plan_votes from anon, authenticated;
grant select, delete on public.crew_plans to authenticated;
grant insert (crew_id, title, note, start_at, route_id), update (ride_id) on public.crew_plans to authenticated;
grant select on public.crew_plan_votes to authenticated;
grant insert (plan_id, user_id, vote), update (plan_id, user_id, vote) on public.crew_plan_votes to authenticated;
grant all on public.crew_plans, public.crew_plan_votes to service_role;

drop policy if exists "trasy: odczyt" on public.routes;
create policy "trasy: odczyt" on public.routes
  for select using (public.is_approved() and (owner = auth.uid()
    or exists (select 1 from public.rides r where r.route_id = routes.id and public.can_see_ride(r.id))
    or public.crew_route(id)));

-- Autor od razu jest „za”, a ekipa dostaje wiadomość na czacie (i powiadomienie)
create or replace function public.crew_plan_added()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.crew_plan_votes (plan_id, user_id, vote) values (new.id, new.user_id, 'yes') on conflict do nothing;
  insert into public.crew_messages (crew_id, user_id, body) values (new.crew_id, new.user_id, '💡 Proponuję wypad: ' || new.title || '. Dajcie znać w zakładce Ekipa, czy jedziecie!');
  return new;
end $$;
drop trigger if exists crew_plan_added on public.crew_plans;
create trigger crew_plan_added after insert on public.crew_plans for each row execute function public.crew_plan_added();
create or replace function public.crew_plan_ready()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.crew_messages (crew_id, user_id, body) select new.crew_id, r.organizer, '🏍️ Przejazd gotowy: ' || r.title || '. Zapraszam!' from public.rides r where r.id = new.ride_id;
  return new;
end $$;
drop trigger if exists crew_plan_ready on public.crew_plans;
create trigger crew_plan_ready after update of ride_id on public.crew_plans for each row when (old.ride_id is null and new.ride_id is not null) execute function public.crew_plan_ready();
revoke execute on function public.crew_plan_added(), public.crew_plan_ready() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['crew_plans', 'crew_plan_votes'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
