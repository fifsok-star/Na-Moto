-- Na Moto: kto prowadzi grupę i kto ją zamyka (ustawia twórca przejazdu). Można uruchamiać wielokrotnie.
alter table public.rides add column if not exists leader uuid references auth.users(id) on delete set null;
alter table public.rides add column if not exists sweep uuid references auth.users(id) on delete set null;
grant update (leader, sweep) on public.rides to authenticated;
