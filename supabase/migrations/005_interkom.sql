-- Na Moto: interkomy (profil + wymagania przejazdu + link do grupy Cardo). Można uruchamiać wielokrotnie.

alter table public.profiles add column if not exists intercom text;
alter table public.profiles add column if not exists intercom_model text check (intercom_model is null or char_length(intercom_model) <= 60);

alter table public.rides add column if not exists intercom text not null default 'none'
  check (intercom in ('none', 'nice', 'required'));
alter table public.rides add column if not exists cardo_link text
  check (cardo_link is null or (cardo_link ~* '^https://' and char_length(cardo_link) <= 500));
alter table public.rides add column if not exists intercom_note text
  check (intercom_note is null or char_length(intercom_note) <= 200);

revoke update on public.profiles from authenticated;
grant update (display_name, bike, avatar, settings, intercom, intercom_model) on public.profiles to authenticated;
grant update (intercom, cardo_link, intercom_note) on public.rides to authenticated;
