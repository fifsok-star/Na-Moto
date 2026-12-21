-- Na Moto: pozycje ekipy na żywo (Realtime Broadcast na prywatnym kanale).
-- Pozycje NIE są zapisywane w bazie – lecą tylko między telefonami uczestników.
-- Kanał „live:<id przejazdu>” może czytać i nadawać wyłącznie uczestnik tego przejazdu.
-- Można uruchamiać wielokrotnie.

create or replace function public.can_use_live(topic text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when topic ~ '^live:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.is_approved() and public.is_participant(substring(topic from 6)::uuid)
    else false
  end;
$$;
revoke execute on function public.can_use_live(text) from public, anon;
grant execute on function public.can_use_live(text) to authenticated;

drop policy if exists "na_moto live odbior" on realtime.messages;
create policy "na_moto live odbior" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.can_use_live((select realtime.topic())));

drop policy if exists "na_moto live nadawanie" on realtime.messages;
create policy "na_moto live nadawanie" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension = 'broadcast' and public.can_use_live((select realtime.topic())));
