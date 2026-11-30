begin;

create table if not exists public.exam_drafts (
  id uuid primary key references auth.users(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_drafts_owner_id_match check (id = user_id)
);

create index if not exists exam_drafts_user_updated_idx
  on public.exam_drafts (user_id, updated_at desc, id);

alter table public.exam_drafts enable row level security;

drop policy if exists medstudyflow_exam_drafts_owner_all on public.exam_drafts;
create policy medstudyflow_exam_drafts_owner_all on public.exam_drafts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.exam_drafts from anon;
grant select, insert, update, delete on table public.exam_drafts to authenticated;

alter publication supabase_realtime add table public.exam_drafts;

commit;
