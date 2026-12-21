-- Na Moto: uprawnienia dla zalogowanych (nowe projekty Supabase nie nadają ich automatycznie)
-- oraz kolumna na awatar. Można uruchamiać wielokrotnie.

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

-- Funkcja route (klucz serwisowy) musi móc odczytać status konta
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
