-- =====================================================================
--  Na Moto – schemat bazy Supabase
--  Wklej całość w Supabase → SQL Editor → Run (jednorazowo).
--  Konta użytkowników żyją TYLKO tutaj, nigdy w repozytorium.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Profile użytkowników ----------
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Motocyklista',
  bike         text,
  status       text not null default 'pending' check (status in ('pending','approved','blocked')),
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Profil tworzy się automatycznie przy rejestracji (status = pending)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, bike)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data->>'bike'), '')
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Funkcje pomocnicze (security definer = brak rekurencji w RLS)
create or replace function public.is_approved()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_admin and status = 'approved');
$$;

-- Zatwierdzanie / blokowanie kont – tylko admin
create or replace function public.set_user_status(target uuid, new_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Tylko admin może zmieniać status kont';
  end if;
  if new_status not in ('pending','approved','blocked') then
    raise exception 'Nieprawidłowy status';
  end if;
  if target = auth.uid() and new_status <> 'approved' then
    raise exception 'Nie możesz zablokować własnego konta';
  end if;
  update public.profiles set status = new_status where id = target;
end $$;

create or replace function public.set_user_admin(target uuid, make_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Tylko admin może nadawać uprawnienia';
  end if;
  if target = auth.uid() and not make_admin then
    raise exception 'Nie możesz odebrać sobie uprawnień admina';
  end if;
  update public.profiles set is_admin = make_admin where id = target;
end $$;

alter table public.profiles enable row level security;

drop policy if exists "profil: własny lub zatwierdzeni" on public.profiles;
create policy "profil: własny lub zatwierdzeni" on public.profiles
  for select using (id = auth.uid() or public.is_approved());

drop policy if exists "profil: edycja własnego" on public.profiles;
create policy "profil: edycja własnego" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Użytkownik może zmienić tylko nazwę i motocykl – NIE status ani is_admin
revoke update on public.profiles from authenticated, anon;
grant  update (display_name, bike) on public.profiles to authenticated;

-- ---------- Trasy ----------
create table if not exists public.routes (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  kind        text not null default 'ab' check (kind in ('ab','loop')),
  points      jsonb not null,             -- punkty użytkownika: [{lon,lat,name,type}]
  geometry    jsonb not null,             -- uproszczona linia: [[lon,lat],...]
  distance_m  integer not null,
  duration_s  integer not null,
  winkle      numeric(3,1),               -- ocena krętości 1–5
  pois        jsonb not null default '[]',
  is_public   boolean not null default false,
  created_at  timestamptz not null default now()
);

alter table public.routes enable row level security;

drop policy if exists "trasy: odczyt" on public.routes;
create policy "trasy: odczyt" on public.routes
  for select using (public.is_approved() and (owner = auth.uid() or is_public));

drop policy if exists "trasy: dodawanie" on public.routes;
create policy "trasy: dodawanie" on public.routes
  for insert with check (public.is_approved() and owner = auth.uid());

drop policy if exists "trasy: edycja" on public.routes;
create policy "trasy: edycja" on public.routes
  for update using (owner = auth.uid() or public.is_admin());

drop policy if exists "trasy: usuwanie" on public.routes;
create policy "trasy: usuwanie" on public.routes
  for delete using (owner = auth.uid() or public.is_admin());

-- ---------- Wspólne przejazdy ----------
create table if not exists public.rides (
  id          uuid primary key default gen_random_uuid(),
  route_id    uuid not null references public.routes(id) on delete cascade,
  organizer   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  description text check (char_length(description) <= 2000),
  meet_name   text not null,
  meet_lat    double precision not null,
  meet_lon    double precision not null,
  depart_at   timestamptz not null,
  max_riders  integer check (max_riders is null or max_riders between 2 and 100),
  created_at  timestamptz not null default now()
);

create table if not exists public.ride_participants (
  ride_id   uuid not null references public.rides(id) on delete cascade,
  user_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (ride_id, user_id)
);

create table if not exists public.messages (
  id         bigint generated always as identity primary key,
  ride_id    uuid not null references public.rides(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_ride_idx on public.messages (ride_id, created_at);

create or replace function public.is_participant(r uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ride_participants where ride_id = r and user_id = auth.uid());
$$;

-- Organizator automatycznie dołącza do swojego przejazdu, a trasa staje się publiczna
create or replace function public.handle_new_ride()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ride_participants (ride_id, user_id) values (new.id, new.organizer)
  on conflict do nothing;
  update public.routes set is_public = true where id = new.route_id;
  insert into public.messages (ride_id, user_id, body)
  values (new.id, new.organizer, '🏍️ Utworzyłem przejazd. Zbiórka: ' || new.meet_name);
  return new;
end $$;

drop trigger if exists on_ride_created on public.rides;
create trigger on_ride_created
  after insert on public.rides
  for each row execute function public.handle_new_ride();

-- Limit miejsc
create or replace function public.check_ride_capacity()
returns trigger language plpgsql security definer set search_path = public as $$
declare lim integer; cnt integer;
begin
  select max_riders into lim from public.rides where id = new.ride_id;
  if lim is not null then
    select count(*) into cnt from public.ride_participants where ride_id = new.ride_id;
    if cnt >= lim then raise exception 'Brak wolnych miejsc w tym przejeździe'; end if;
  end if;
  return new;
end $$;

drop trigger if exists ride_capacity on public.ride_participants;
create trigger ride_capacity
  before insert on public.ride_participants
  for each row execute function public.check_ride_capacity();

alter table public.rides enable row level security;
alter table public.ride_participants enable row level security;
alter table public.messages enable row level security;

drop policy if exists "przejazdy: odczyt" on public.rides;
create policy "przejazdy: odczyt" on public.rides
  for select using (public.is_approved());
drop policy if exists "przejazdy: dodawanie" on public.rides;
create policy "przejazdy: dodawanie" on public.rides
  for insert with check (public.is_approved() and organizer = auth.uid()
    and exists (select 1 from public.routes where id = route_id and owner = auth.uid()));
drop policy if exists "przejazdy: edycja" on public.rides;
create policy "przejazdy: edycja" on public.rides
  for update using (organizer = auth.uid() or public.is_admin());
drop policy if exists "przejazdy: usuwanie" on public.rides;
create policy "przejazdy: usuwanie" on public.rides
  for delete using (organizer = auth.uid() or public.is_admin());

drop policy if exists "uczestnicy: odczyt" on public.ride_participants;
create policy "uczestnicy: odczyt" on public.ride_participants
  for select using (public.is_approved());
drop policy if exists "uczestnicy: dołącz" on public.ride_participants;
create policy "uczestnicy: dołącz" on public.ride_participants
  for insert with check (public.is_approved() and user_id = auth.uid());
drop policy if exists "uczestnicy: opuść" on public.ride_participants;
create policy "uczestnicy: opuść" on public.ride_participants
  for delete using (user_id = auth.uid() or public.is_admin());

drop policy if exists "chat: odczyt" on public.messages;
create policy "chat: odczyt" on public.messages
  for select using (public.is_approved() and (public.is_participant(ride_id) or public.is_admin()));
drop policy if exists "chat: pisanie" on public.messages;
create policy "chat: pisanie" on public.messages
  for insert with check (public.is_approved() and user_id = auth.uid() and public.is_participant(ride_id));
drop policy if exists "chat: usuwanie" on public.messages;
create policy "chat: usuwanie" on public.messages
  for delete using (user_id = auth.uid() or public.is_admin());

-- Chat na żywo (Realtime)
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.ride_participants;
exception when duplicate_object then null; end $$;

-- =====================================================================
--  PO PIERWSZEJ REJESTRACJI zrób siebie adminem (podmień e-mail):
--
--  update public.profiles set status = 'approved', is_admin = true
--  where id = (select id from auth.users where email = 'twoj@email.pl');
-- =====================================================================

-- Admin widzi nowe rejestracje na żywo
do $$ begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null; end $$;

-- Uprawnienia i awatar (to samo co migrations/002)
alter table public.profiles add column if not exists avatar text
  check (avatar is null or char_length(avatar) <= 400000);
grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
revoke update on public.profiles from authenticated;
grant update (display_name, bike, avatar) on public.profiles to authenticated;
grant select, insert, update, delete on public.routes, public.rides, public.ride_participants, public.messages to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_approved(), public.is_admin(), public.is_participant(uuid),
  public.set_user_status(uuid, text), public.set_user_admin(uuid, boolean) to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
