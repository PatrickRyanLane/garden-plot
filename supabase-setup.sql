-- =====================================================================
-- ONE-TIME SUPABASE SETUP
-- Run this whole file in your Supabase project's SQL Editor.
-- Project Settings → SQL Editor → New query → paste → Run.
-- =====================================================================

-- 1) Create the table. The garden lives as a single row with id=1.
--    The `data` column is JSONB, which holds the whole garden state
--    as a JSON blob (plants, dimensions, etc).
create table if not exists public.gardens (
  id          bigint primary key,
  data        jsonb       not null,
  updated_at  timestamptz not null default now()
);

-- 2) Enable Row Level Security. Without RLS, the anon (public) key
--    can do anything; with RLS, only what our policies allow.
alter table public.gardens enable row level security;

-- 3) Permissive policies for a small trusted team.
--    Anyone with the anon key (i.e. anyone with the app URL) can read
--    and write the row. If you ever want stricter control, replace
--    these with policies that check auth.uid() and add Supabase Auth.
drop policy if exists "gardens_anon_select" on public.gardens;
drop policy if exists "gardens_anon_insert" on public.gardens;
drop policy if exists "gardens_anon_update" on public.gardens;

create policy "gardens_anon_select"
  on public.gardens for select
  to anon, authenticated
  using (true);

create policy "gardens_anon_insert"
  on public.gardens for insert
  to anon, authenticated
  with check (true);

create policy "gardens_anon_update"
  on public.gardens for update
  to anon, authenticated
  using (true)
  with check (true);

-- 4) Enable Realtime so updates push to subscribed clients.
--    (If this fails with "already exists", that's fine — ignore it.)
alter publication supabase_realtime add table public.gardens;
