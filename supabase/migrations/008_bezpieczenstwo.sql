-- Na Moto: dodatkowe zabezpieczenia. Można uruchamiać wielokrotnie.

-- Funkcję przypomnień woła tylko harmonogram w bazie
revoke execute on function public.send_ride_reminders() from public, anon, authenticated;

-- Funkcje administracyjne i akcje – tylko dla zalogowanych (nie dla anonimowych)
revoke execute on function public.set_user_status(uuid, text), public.set_user_admin(uuid, boolean),
  public.join_by_code(text), public.accept_proposal(uuid), public.reject_proposal(uuid, text) from public, anon;
grant execute on function public.set_user_status(uuid, text), public.set_user_admin(uuid, boolean),
  public.join_by_code(text), public.accept_proposal(uuid), public.reject_proposal(uuid, text) to authenticated;

-- Tabele techniczne: nikt poza serwerem
revoke all on public.push_log, public.app_secrets from anon, authenticated;
