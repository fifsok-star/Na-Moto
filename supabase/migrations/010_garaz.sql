-- Na Moto: garaż (pojazdy, przebieg, serwis). Każdy widzi i zmienia tylko swoje pojazdy.
-- Można uruchamiać wielokrotnie.
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  year int check (year between 1900 and 2100),
  drive text not null default 'chain' check (drive in ('chain','belt','shaft')),
  photo text check (photo is null or (photo like 'data:image/jpeg;base64,%' and char_length(photo) < 700000)),
  odometer int not null default 0 check (odometer between 0 and 2000000),
  odometer_at timestamptz not null default now(),
  auto_km boolean not null default true,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and pg_column_size(items) < 60000),
  log jsonb not null default '[]'::jsonb check (jsonb_typeof(log) = 'array' and pg_column_size(log) < 300000),
  created_at timestamptz not null default now()
);
create index if not exists vehicles_owner on public.vehicles(owner, created_at);
alter table public.vehicles enable row level security;

drop policy if exists "garaz tylko moj" on public.vehicles;
create policy "garaz tylko moj" on public.vehicles for all to authenticated
  using (owner = auth.uid() and public.is_approved())
  with check (owner = auth.uid() and public.is_approved());

revoke all on public.vehicles from anon;
grant select, insert, update, delete on public.vehicles to authenticated;
