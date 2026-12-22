-- Na Moto: SOS, czyli pomoc na trasie. Można uruchamiać wielokrotnie.
-- Sygnał widzą zatwierdzeni użytkownicy, najwyżej przez 12 h. Po odwołaniu pozycja, telefon i opis są kasowane.
create table if not exists public.sos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('breakdown','crash','fuel','tire','other')),
  note text check (char_length(note) <= 300),
  phone text check (phone ~ '^[0-9+ ]{5,20}$'),
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  accuracy int check (accuracy >= 0),
  pos_at timestamptz,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index if not exists sos_one_active on public.sos(user_id) where resolved_at is null;

create table if not exists public.sos_helpers (
  sos_id uuid not null references public.sos(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  dist_m int check (dist_m >= 0),
  created_at timestamptz not null default now(),
  primary key (sos_id, user_id)
);

alter table public.sos enable row level security;
alter table public.sos_helpers enable row level security;

drop policy if exists "sos: odczyt" on public.sos;
create policy "sos: odczyt" on public.sos for select to authenticated
  using (public.is_approved() and (user_id = auth.uid() or created_at > now() - interval '12 hours'));
drop policy if exists "sos: wysyłanie" on public.sos;
create policy "sos: wysyłanie" on public.sos for insert to authenticated
  with check (user_id = auth.uid() and public.is_approved());
drop policy if exists "sos: zmiana własnego" on public.sos;
create policy "sos: zmiana własnego" on public.sos for update to authenticated
  using (user_id = auth.uid() and public.is_approved() and resolved_at is null) with check (user_id = auth.uid());

drop policy if exists "sos pomoc: odczyt" on public.sos_helpers;
create policy "sos pomoc: odczyt" on public.sos_helpers for select to authenticated using (public.is_approved());
drop policy if exists "sos pomoc: jadę" on public.sos_helpers;
create policy "sos pomoc: jadę" on public.sos_helpers for insert to authenticated
  with check (user_id = auth.uid() and public.is_approved()
    and exists (select 1 from public.sos s where s.id = sos_id and s.resolved_at is null and s.user_id <> auth.uid()));
drop policy if exists "sos pomoc: rezygnacja" on public.sos_helpers;
create policy "sos pomoc: rezygnacja" on public.sos_helpers for delete to authenticated using (user_id = auth.uid());

revoke all on public.sos, public.sos_helpers from anon, authenticated;
grant select on public.sos, public.sos_helpers to authenticated;
grant insert (kind, note, phone, lat, lon, accuracy, pos_at) on public.sos to authenticated;
grant update (note, phone, lat, lon, accuracy, pos_at, resolved_at) on public.sos to authenticated;
grant insert (sos_id, dist_m) on public.sos_helpers to authenticated;
grant delete on public.sos_helpers to authenticated;
grant all on public.sos, public.sos_helpers to service_role;

-- Nowy sygnał zamyka stary, zapomniany; odwołanie kasuje pozycję, telefon i opis
create or replace function public.sos_tidy()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'INSERT' then
    delete from public.sos where user_id = new.user_id and resolved_at is null and created_at < now() - interval '12 hours';
  elsif new.resolved_at is not null then
    new.resolved_at := now(); new.lat := null; new.lon := null; new.accuracy := null; new.pos_at := null; new.phone := null; new.note := null;
  end if;
  return new;
end $$;
drop trigger if exists sos_tidy on public.sos;
create trigger sos_tidy before insert or update on public.sos for each row execute function public.sos_tidy();

-- Powiadomienia: nowe SOS, ktoś jedzie z pomocą, SOS odwołane
create extension if not exists pg_net;
create or replace function public.push_sos()
returns trigger language plpgsql security definer set search_path = public as $$
declare t text; k text;
begin
  if TG_TABLE_NAME = 'sos_helpers' then t := 'sos_help'; k := new.sos_id::text || ':' || new.user_id::text;
  elsif TG_OP = 'UPDATE' then t := 'sos_done'; k := new.id::text;
  else t := 'sos'; k := new.id::text;
  end if;
  perform net.http_post(
    url := 'https://tiprylxqumfkgivnhxmo.supabase.co/functions/v1/notify',
    body := jsonb_build_object('table', t, 'id', k),
    headers := '{"Content-Type":"application/json"}'::jsonb
  );
  return new;
end $$;
drop trigger if exists push_sos_new on public.sos;
create trigger push_sos_new after insert on public.sos for each row execute function public.push_sos();
drop trigger if exists push_sos_done on public.sos;
create trigger push_sos_done after update of resolved_at on public.sos
  for each row when (old.resolved_at is null and new.resolved_at is not null) execute function public.push_sos();
drop trigger if exists push_sos_help on public.sos_helpers;
create trigger push_sos_help after insert on public.sos_helpers for each row execute function public.push_sos();
revoke execute on function public.sos_tidy(), public.push_sos() from public, anon, authenticated;

-- Zmiany na żywo w otwartej aplikacji
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sos') then
    alter publication supabase_realtime add table public.sos; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sos_helpers') then
    alter publication supabase_realtime add table public.sos_helpers; end if;
end $$;

-- Sprzątanie: sygnały starsze niż doba znikają
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('na-moto-sos', '20 * * * *', $$delete from public.sos where created_at < now() - interval '1 day'$$);
