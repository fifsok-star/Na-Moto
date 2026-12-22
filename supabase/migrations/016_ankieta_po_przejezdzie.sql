-- Na Moto: zakończenie przejazdu i ankieta z oceną trasy (1–5). Można uruchamiać wielokrotnie.
alter table public.rides add column if not exists finished_at timestamptz;

create table if not exists public.ride_ratings (
  ride_id uuid not null references public.rides(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  pace text check (pace in ('slow', 'ok', 'fast')),
  best text[] not null default '{}' check (cardinality(best) <= 6 and best <@ array['bends', 'views', 'crew', 'stops', 'road', 'weather']),
  again boolean,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  primary key (ride_id, user_id)
);
alter table public.ride_ratings enable row level security;

create or replace function public.can_rate_ride(r uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_approved() and public.is_participant(r) and exists (select 1 from public.rides where id = r and finished_at is not null);
$$;
revoke execute on function public.can_rate_ride(uuid) from public, anon;
grant execute on function public.can_rate_ride(uuid) to authenticated;

drop policy if exists "oceny: odczyt" on public.ride_ratings;
create policy "oceny: odczyt" on public.ride_ratings for select to authenticated using (public.is_approved() and public.is_participant(ride_id));
drop policy if exists "oceny: dodawanie" on public.ride_ratings;
create policy "oceny: dodawanie" on public.ride_ratings for insert to authenticated with check (user_id = auth.uid() and public.can_rate_ride(ride_id));
drop policy if exists "oceny: zmiana" on public.ride_ratings;
create policy "oceny: zmiana" on public.ride_ratings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_rate_ride(ride_id));

revoke all on public.ride_ratings from anon, authenticated;
grant select on public.ride_ratings to authenticated;
grant insert (ride_id, user_id, stars, pace, best, again, note), update (ride_id, user_id, stars, pace, best, again, note) on public.ride_ratings to authenticated;
grant all on public.ride_ratings to service_role;

-- Kończy organizator, prowadzący albo zamykający, po godzinie wyjazdu. Wiadomość na czacie wysyła też powiadomienie.
create or replace function public.finish_ride(rid uuid)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare r public.rides;
begin
  if not public.is_approved() then raise exception 'Brak uprawnień'; end if;
  select * into r from public.rides where id = rid for update;
  if r.id is null or not public.is_participant(rid) or not coalesce(auth.uid() in (r.organizer, r.leader, r.sweep), false) then
    raise exception 'Przejazd kończy organizator, prowadzący albo zamykający'; end if;
  if r.finished_at is not null then return r.finished_at; end if;
  if r.depart_at > now() then raise exception 'Ten przejazd jeszcze się nie zaczął'; end if;
  update public.rides set finished_at = now() where id = rid returning finished_at into r.finished_at;
  insert into public.messages (ride_id, user_id, body) values (rid, auth.uid(), '🏁 Koniec przejazdu! Dzięki za wspólną jazdę. Jak trasa? Oceńcie ją w ankiecie na czacie.');
  return r.finished_at;
end $$;
revoke execute on function public.finish_ride(uuid) from public, anon;
grant execute on function public.finish_ride(uuid) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ride_ratings') then
    alter publication supabase_realtime add table public.ride_ratings;
  end if;
end $$;
