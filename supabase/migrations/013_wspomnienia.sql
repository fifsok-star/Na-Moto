-- Na Moto: wspomnienia, czyli zdjęcia przypięte do trasy lub przejazdu. Można uruchamiać wielokrotnie.
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid references public.rides(id) on delete cascade,
  route_id uuid references public.routes(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  caption text check (char_length(caption) <= 200),
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  taken_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((ride_id is null) <> (route_id is null))
);
create index if not exists memories_ride on public.memories(ride_id, taken_at);
create index if not exists memories_route on public.memories(route_id, taken_at);
alter table public.memories enable row level security;

-- Zdjęcia z przejazdu widzą jego uczestnicy, zdjęcia z prywatnej trasy tylko jej właściciel
create or replace function public.can_see_memory(r uuid, t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_approved() and (
    (r is not null and (public.is_participant(r) or exists (select 1 from public.rides where id = r and organizer = auth.uid())))
    or (t is not null and exists (select 1 from public.routes where id = t and owner = auth.uid())));
$$;
revoke execute on function public.can_see_memory(uuid, uuid) from public, anon;
grant execute on function public.can_see_memory(uuid, uuid) to authenticated;

drop policy if exists "wspomnienia: odczyt" on public.memories;
create policy "wspomnienia: odczyt" on public.memories for select to authenticated
  using (public.can_see_memory(ride_id, route_id));
drop policy if exists "wspomnienia: dodawanie" on public.memories;
create policy "wspomnienia: dodawanie" on public.memories for insert to authenticated
  with check (user_id = auth.uid() and split_part(path, '/', 1) = auth.uid()::text and public.can_see_memory(ride_id, route_id));
drop policy if exists "wspomnienia: zmiana własnych" on public.memories;
create policy "wspomnienia: zmiana własnych" on public.memories for update to authenticated
  using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid());
drop policy if exists "wspomnienia: usuwanie" on public.memories;
create policy "wspomnienia: usuwanie" on public.memories for delete to authenticated
  using (user_id = auth.uid() and public.is_approved());

revoke all on public.memories from anon, authenticated;
grant select, delete on public.memories to authenticated;
grant insert (ride_id, route_id, path, caption, lat, lon, taken_at) on public.memories to authenticated;
grant update (caption, lat, lon) on public.memories to authenticated;
grant all on public.memories to service_role;

-- Prywatny magazyn zdjęć: pliki <użytkownik>/<zdjęcie>.jpg i miniatura <zdjęcie>_t.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memories', 'memories', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "wspomnienia pliki: odczyt" on storage.objects;
create policy "wspomnienia pliki: odczyt" on storage.objects for select to authenticated
  using (bucket_id = 'memories' and (split_part(name, '/', 1) = auth.uid()::text
    or exists (select 1 from public.memories m where m.path = regexp_replace(objects.name, '(_t)?\.jpg$', ''))));
drop policy if exists "wspomnienia pliki: wysyłanie" on storage.objects;
create policy "wspomnienia pliki: wysyłanie" on storage.objects for insert to authenticated
  with check (bucket_id = 'memories' and split_part(name, '/', 1) = auth.uid()::text and public.is_approved());
drop policy if exists "wspomnienia pliki: usuwanie" on storage.objects;
create policy "wspomnienia pliki: usuwanie" on storage.objects for delete to authenticated
  using (bucket_id = 'memories' and split_part(name, '/', 1) = auth.uid()::text);
