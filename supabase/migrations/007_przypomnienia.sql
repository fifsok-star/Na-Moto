-- Na Moto: przypomnienia 24 h przed przejazdem + potwierdzanie udziału. Można uruchamiać wielokrotnie.

alter table public.ride_participants add column if not exists confirmed_at timestamptz;
alter table public.rides add column if not exists reminder_sent_at timestamptz;

-- Uczestnik może zmienić u siebie tylko potwierdzenie
revoke update on public.ride_participants from authenticated;
grant update (confirmed_at) on public.ride_participants to authenticated;
drop policy if exists "uczestnicy: potwierdzenie" on public.ride_participants;
create policy "uczestnicy: potwierdzenie" on public.ride_participants
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Organizator automatycznie potwierdzony
create or replace function public.handle_new_ride()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ride_participants (ride_id, user_id, confirmed_at) values (new.id, new.organizer, now())
  on conflict do nothing;
  update public.routes set is_public = true where id = new.route_id;
  insert into public.messages (ride_id, user_id, body)
  values (new.id, new.organizer, '🏍️ Utworzyłem przejazd. Zbiórka: ' || new.meet_name);
  return new;
end $$;

-- Wysyła przypomnienia dla przejazdów, które startują w ciągu 24 h (każdy przejazd raz)
create or replace function public.send_ride_reminders()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from public.rides
           where reminder_sent_at is null and depart_at > now() and depart_at <= now() + interval '24 hours'
  loop
    update public.rides set reminder_sent_at = now() where id = r.id;
    perform net.http_post(
      url := 'https://tiprylxqumfkgivnhxmo.supabase.co/functions/v1/notify',
      body := jsonb_build_object('table', 'reminder', 'id', r.id::text),
      headers := '{"Content-Type":"application/json"}'::jsonb
    );
  end loop;
end $$;

-- Harmonogram: co 15 minut
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('na-moto-przypomnienia', '*/15 * * * *', 'select public.send_ride_reminders()');

-- Funkcję przypomnień woła tylko harmonogram (nie użytkownicy z zewnątrz)
revoke execute on function public.send_ride_reminders() from public, anon, authenticated;
