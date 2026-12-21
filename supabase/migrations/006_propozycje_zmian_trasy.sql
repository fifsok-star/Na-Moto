-- Na Moto: propozycje zmian trasy we wspólnych przejazdach (twórca akceptuje). Można uruchamiać wielokrotnie.

create table if not exists public.route_proposals (
  id          uuid primary key default gen_random_uuid(),
  ride_id     uuid not null references public.rides(id) on delete cascade,
  author      uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  note        text check (note is null or char_length(note) <= 500),
  route       jsonb not null,
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references public.profiles(id) on delete set null
);
create index if not exists route_proposals_ride_idx on public.route_proposals (ride_id, created_at desc);
alter table public.route_proposals enable row level security;

drop policy if exists "propozycje: odczyt" on public.route_proposals;
create policy "propozycje: odczyt" on public.route_proposals
  for select using (public.is_approved() and public.can_see_ride(ride_id));
drop policy if exists "propozycje: dodawanie" on public.route_proposals;
create policy "propozycje: dodawanie" on public.route_proposals
  for insert with check (public.is_approved() and author = auth.uid() and status = 'pending'
    and (public.is_participant(ride_id) or exists (select 1 from public.rides where id = ride_id and organizer = auth.uid())));
drop policy if exists "propozycje: wycofanie" on public.route_proposals;
create policy "propozycje: wycofanie" on public.route_proposals
  for delete using (author = auth.uid() and status = 'pending');

grant select, insert, delete on public.route_proposals to authenticated;
grant all on public.route_proposals to service_role;

-- Akceptacja: tylko twórca przejazdu (lub admin). Tworzy nową wersję trasy i podpina ją pod przejazd.
create or replace function public.accept_proposal(pid uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare p public.route_proposals; r public.rides; nid uuid; who text;
begin
  select * into p from public.route_proposals where id = pid;
  if not found then raise exception 'Nie ma takiej propozycji'; end if;
  select * into r from public.rides where id = p.ride_id;
  if r.organizer <> auth.uid() and not public.is_admin() then
    raise exception 'Tylko twórca przejazdu może akceptować zmiany trasy';
  end if;
  if p.status <> 'pending' then raise exception 'Ta propozycja została już rozpatrzona'; end if;

  insert into public.routes (owner, name, kind, points, geometry, distance_m, duration_s, winkle, pois, is_public)
  values (r.organizer, coalesce(p.route->>'name', r.title), coalesce(p.route->>'kind', 'ab'), p.route->'points', p.route->'geometry',
          (p.route->>'distance_m')::int, (p.route->>'duration_s')::int, nullif(p.route->>'winkle', '')::numeric,
          coalesce(p.route->'pois', '[]'::jsonb), true)
  returning id into nid;

  update public.rides set route_id = nid where id = r.id;
  update public.route_proposals set status = 'accepted', decided_at = now(), decided_by = auth.uid() where id = pid;

  select display_name into who from public.profiles where id = p.author;
  insert into public.messages (ride_id, user_id, body) values (r.id, auth.uid(),
    case when p.author = auth.uid()
      then '🗺️ Zmieniłem trasę przejazdu' || coalesce(': ' || nullif(p.note, ''), '')
      else '✅ Zaakceptowałem zmianę trasy od ' || coalesce(who, 'uczestnika') || coalesce(': ' || nullif(p.note, ''), '') end);
  return nid;
end $$;

create or replace function public.reject_proposal(pid uuid, reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p public.route_proposals; r public.rides; who text;
begin
  select * into p from public.route_proposals where id = pid;
  if not found then raise exception 'Nie ma takiej propozycji'; end if;
  select * into r from public.rides where id = p.ride_id;
  if r.organizer <> auth.uid() and not public.is_admin() then
    raise exception 'Tylko twórca przejazdu może odrzucać zmiany trasy';
  end if;
  if p.status <> 'pending' then raise exception 'Ta propozycja została już rozpatrzona'; end if;
  update public.route_proposals set status = 'rejected', decided_at = now(), decided_by = auth.uid() where id = pid;
  select display_name into who from public.profiles where id = p.author;
  insert into public.messages (ride_id, user_id, body) values (r.id, auth.uid(),
    '✖ Odrzuciłem propozycję zmiany trasy od ' || coalesce(who, 'uczestnika') || coalesce(' – ' || nullif(trim(reason), ''), ''));
end $$;

grant execute on function public.accept_proposal(uuid), public.reject_proposal(uuid, text) to authenticated;

-- Nowe propozycje na żywo
do $$ begin
  alter publication supabase_realtime add table public.route_proposals;
exception when duplicate_object then null; end $$;
