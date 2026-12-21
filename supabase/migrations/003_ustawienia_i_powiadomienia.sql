-- Na Moto: ustawienia użytkownika i powiadomienia push. Można uruchamiać wielokrotnie.

-- Ustawienia każdego użytkownika (powiadomienia, domyślny styl trasy, mapa…)
alter table public.profiles add column if not exists settings jsonb not null default '{}'::jsonb;
revoke update on public.profiles from authenticated;
grant update (display_name, bike, avatar, settings) on public.profiles to authenticated;

-- Urządzenia, na które wysyłamy powiadomienia
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  keys       jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push: własne" on public.push_subscriptions;
create policy "push: własne" on public.push_subscriptions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Tylko dla serwera: wysłane zdarzenia (każde raz) i klucze VAPID (funkcja tworzy je sama)
create table if not exists public.push_log (key text primary key, created_at timestamptz not null default now());
create table if not exists public.app_secrets (name text primary key, value jsonb not null);
alter table public.push_log enable row level security;
alter table public.app_secrets enable row level security;
revoke all on public.push_log, public.app_secrets from anon, authenticated;
grant all on all tables in schema public to service_role;

-- Wyzwalacze: baza sama woła funkcję "notify" po każdym zdarzeniu
create extension if not exists pg_net;

create or replace function public.push_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare k text; t text := TG_TABLE_NAME;
begin
  if t = 'ride_participants' then k := new.ride_id::text || ':' || new.user_id::text;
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

drop trigger if exists push_messages on public.messages;
create trigger push_messages after insert on public.messages for each row execute function public.push_event();
drop trigger if exists push_rides on public.rides;
create trigger push_rides after insert on public.rides for each row execute function public.push_event();
drop trigger if exists push_joins on public.ride_participants;
create trigger push_joins after insert on public.ride_participants for each row execute function public.push_event();
drop trigger if exists push_new_user on public.profiles;
create trigger push_new_user after insert on public.profiles for each row execute function public.push_event();
drop trigger if exists push_approved on public.profiles;
create trigger push_approved after update of status on public.profiles
  for each row when (old.status <> 'approved' and new.status = 'approved') execute function public.push_event();
