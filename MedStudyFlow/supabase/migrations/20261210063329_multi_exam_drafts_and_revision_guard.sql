begin;
-- Upgrade the original one-row-per-account table in place. Existing rows keep
-- their UUID and JSON payload; only account-level uniqueness is removed.
alter table public.exam_drafts drop constraint if exists exam_drafts_owner_id_match;
alter table public.exam_drafts drop constraint if exists exam_drafts_id_fkey;
alter table public.exam_drafts drop constraint if exists exam_drafts_user_id_key;
alter table public.exam_drafts alter column id set default gen_random_uuid();

alter table public.exam_drafts
  add column if not exists exam_set_id text,
  add column if not exists subject_id uuid,
  add column if not exists title text not null default 'ข้อสอบที่ทำค้างไว้',
  add column if not exists mode text not null default 'practice',
  add column if not exists status text not null default 'in_progress',
  add column if not exists deadline_at timestamptz,
  add column if not exists revision bigint not null default 1;

-- Backfill searchable metadata without changing saved answers, question snapshots,
-- annotations, timer values or any other contents of the original JSON payload.
update public.exam_drafts
set
  exam_set_id = nullif(draft->>'setId', ''),
  subject_id = case
    when coalesce(draft->>'subjectId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      then (draft->>'subjectId')::uuid
    else null
  end,
  title = coalesce(nullif(draft->>'title', ''), title),
  mode = case when draft->>'mode' = 'timed' then 'timed' else 'practice' end,
  status = case
    when draft->>'mode' = 'timed'
      and coalesce(draft->>'deadlineAt', '') ~ '^[0-9]+([.][0-9]+)?$'
      and (draft->>'deadlineAt')::numeric <= extract(epoch from clock_timestamp()) * 1000
      then 'expired'
    else 'in_progress'
  end,
  deadline_at = case
    when coalesce(draft->>'deadlineAt', '') ~ '^[0-9]+([.][0-9]+)?$'
      then to_timestamp((draft->>'deadlineAt')::double precision / 1000)
    else null
  end,
  revision = greatest(coalesce(revision, 1), 1);

alter table public.exam_drafts
  drop constraint if exists exam_drafts_mode_check,
  drop constraint if exists exam_drafts_status_check;
alter table public.exam_drafts
  add constraint exam_drafts_mode_check check (mode in ('practice', 'timed')),
  add constraint exam_drafts_status_check check (status in ('in_progress', 'expired'));

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'exam_drafts_subject_id_fkey'
      and conrelid = 'public.exam_drafts'::regclass
  ) then
    alter table public.exam_drafts
      add constraint exam_drafts_subject_id_fkey
      foreign key (subject_id) references public.subjects(id) on delete set null;
  end if;
end $$;

create index if not exists exam_drafts_user_updated_idx
  on public.exam_drafts (user_id, updated_at desc, id);
create index if not exists exam_drafts_user_subject_idx
  on public.exam_drafts (user_id, subject_id);

alter table public.exam_drafts enable row level security;
drop policy if exists medstudyflow_exam_drafts_owner_all on public.exam_drafts;
create policy medstudyflow_exam_drafts_owner_all on public.exam_drafts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.exam_drafts from anon;
grant select, insert, update, delete on public.exam_drafts to authenticated;
commit;
