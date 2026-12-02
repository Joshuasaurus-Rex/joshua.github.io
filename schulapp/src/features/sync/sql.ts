/** Einmaliges Einrichtungs-Skript für das eigene Supabase-Projekt (SQL Editor). */
export const SETUP_SQL = `-- SchulApp Cloud-Sync: einmal im Supabase "SQL Editor" ausführen
create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  table_name text not null,
  uid text not null,
  data jsonb not null default '{}'::jsonb,
  modified bigint not null default 0,
  deleted boolean not null default false,
  server_ts timestamptz not null default clock_timestamp(),
  primary key (user_id, table_name, uid)
);
create index if not exists records_user_ts on public.records (user_id, server_ts);
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.records to authenticated;
alter table public.records enable row level security;
drop policy if exists "eigene Daten" on public.records;
create policy "eigene Daten" on public.records for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.set_server_ts() returns trigger
language plpgsql as $$ begin new.server_ts := clock_timestamp(); return new; end $$;
drop trigger if exists records_server_ts on public.records;
create trigger records_server_ts before insert or update on public.records
  for each row execute function public.set_server_ts();

insert into storage.buckets (id, name, public) values ('blobs', 'blobs', false) on conflict (id) do nothing;
drop policy if exists "blobs lesen" on storage.objects;
drop policy if exists "blobs anlegen" on storage.objects;
drop policy if exists "blobs ändern" on storage.objects;
create policy "blobs lesen" on storage.objects for select
  using (bucket_id = 'blobs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "blobs anlegen" on storage.objects for insert
  with check (bucket_id = 'blobs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "blobs ändern" on storage.objects for update
  using (bucket_id = 'blobs' and (storage.foldername(name))[1] = auth.uid()::text);
`;
