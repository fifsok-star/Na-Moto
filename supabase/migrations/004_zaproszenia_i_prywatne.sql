-- Na Moto: prywatne przejazdy (tylko z linkiem / zaproszeniem) i zaproszenia. Można uruchamiać wielokrotnie.

alter table public.rides add column if not exists visibility text not null default 'public'
  check (visibility in ('public', 'link'));
alter table public.rides add column if not exists invite_code text not null default encode(gen_random_bytes(9), 'hex');
create unique index if not exists rides_invite_code_idx on public.rides (invite_code);

create table if not exists public.ride_invites (
  ride_id    uuid not null references public.rides(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (ride_id, user_id)
);
alter table public.ride_invites enable row level security;

-- Kto widzi przejazd: publiczny – wszyscy zatwierdzeni; prywatny – organizator, uczestnicy, zaproszeni, admin
create or replace function public.can_see_ride(r uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rides where id = r and (visibility = 'public' or organizer = auth.uid()))
      or exists (select 1 from public.ride_participants where ride_id = r and user_id = auth.uid())
      or exists (select 1 from public.ride_invites where ride_id = r and user_id = auth.uid())
      or public.is_admin();
$$;

drop policy if exists "przejazdy: odczyt" on public.rides;
create policy "przejazdy: odczyt" on public.rides
  for select using (public.is_approved() and public.can_see_ride(id));

drop policy if exists "uczestnicy: odczyt" on public.ride_participants;
create policy "uczestnicy: odczyt" on public.ride_participants
  for select using (public.is_approved() and public.can_see_ride(ride_id));

drop policy if exists "uczestnicy: dołącz" on public.ride_participants;
create policy "uczestnicy: dołącz" on public.ride_participants
  for insert with check (public.is_approved() and user_id = auth.uid() and public.can_see_ride(ride_id));

drop policy if exists "trasy: odczyt" on public.routes;
create policy "trasy: odczyt" on public.routes
  for select using (public.is_approved() and (owner = auth.uid()
    or exists (select 1 from public.rides r where r.route_id = routes.id and public.can_see_ride(r.id))));

drop policy if exists "zaproszenia: odczyt" on public.ride_invites;
create policy "zaproszenia: odczyt" on public.ride_invites
  for select using (public.is_approved() and (user_id = auth.uid() or invited_by = auth.uid() or public.can_see_ride(ride_id)));
drop policy if exists "zaproszenia: wysyłanie" on public.ride_invites;
create policy "zaproszenia: wysyłanie" on public.ride_invites
  for insert with check (public.is_approved() and invited_by = auth.uid()
    and (public.is_participant(ride_id) or exists (select 1 from public.rides where id = ride_id and organizer = auth.uid())));
drop policy if exists "zaproszenia: usuwanie" on public.ride_invites;
create policy "zaproszenia: usuwanie" on public.ride_invites
  for delete using (user_id = auth.uid() or invited_by = auth.uid() or public.is_admin());

grant select, insert, delete on public.ride_invites to authenticated;
grant update (title, description, meet_name, meet_lat, meet_lon, depart_at, max_riders, visibility) on public.rides to authenticated;
grant all on public.ride_invites to service_role;
grant execute on function public.can_see_ride(uuid) to authenticated;

-- Wejście z linku zaproszenia: zapisuje zaproszenie i zwraca id przejazdu
create or replace function public.join_by_code(code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not public.is_approved() then raise exception 'Konto nie jest jeszcze zatwierdzone'; end if;
  select id into rid from public.rides where invite_code = code;
  if rid is null then raise exception 'Link do przejazdu jest nieprawidłowy albo przejazd został usunięty'; end if;
  insert into public.ride_invites (ride_id, user_id, invited_by) values (rid, auth.uid(), auth.uid())
  on conflict do nothing;
  return rid;
end $$;
grant execute on function public.join_by_code(text) to authenticated;

-- Powiadomienia: o nowym przejeździe tylko gdy publiczny; zaproszenie – do zaproszonej osoby
create or replace function public.push_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare k text; t text := TG_TABLE_NAME;
begin
  if t = 'ride_participants' or t = 'ride_invites' then k := new.ride_id::text || ':' || new.user_id::text;
  elsif t = 'profiles' and TG_OP = 'UPDATE' then t := 'approved'; k := new.id::text;
  else k := new.id::text;
  end if;
  perform net.http_post(
    url := 'https://tiprylxqumfkgivnhxmo.supabase.co/functions/v1/notify',
    body := jsonb_build_object('table', t, 'id', k),
    headers := '{"Content-Type":"application/json"}'::jsonb
  );
  return new;
end $$;

drop trigger if exists push_rides on public.rides;
create trigger push_rides after insert on public.rides
  for each row when (new.visibility = 'public') execute function public.push_event();
drop trigger if exists push_invites on public.ride_invites;
create trigger push_invites after insert on public.ride_invites
  for each row when (new.invited_by <> new.user_id) execute function public.push_event();

-- Zaproszenia na żywo w dzwonku
do $$ begin
  alter publication supabase_realtime add table public.ride_invites;
exception when duplicate_object then null; end $$;
