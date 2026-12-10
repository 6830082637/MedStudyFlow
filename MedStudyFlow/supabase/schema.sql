-- MedStudyFlow Supabase schema for a fresh project.
-- Run in Supabase SQL Editor only if these tables do not already exist.
-- This script does not reassign ownership of pre-existing rows.

begin;

create table if not exists public.subjects (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null default '',
  code text not null default '',
  description text not null default ''
);

create table if not exists public.tasks (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null default '',
  subject_id uuid references public.subjects(id) on delete set null,
  due date,
  kind text not null default 'อื่น ๆ',
  notes text not null default '',
  done boolean not null default false,
  source_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(source_metadata) = 'object')
);

create table if not exists public.questions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  subject_id uuid references public.subjects(id) on delete set null,
  topic text not null constraint questions_topic_check check (
    char_length(btrim(topic)) between 1 and
    case
      when left(topic, char_length('__MSF_SET__|')) = '__MSF_SET__|'
        or left(topic, char_length('__MSF_EXAM__|')) = '__MSF_EXAM__|'
      then 1024
      else 80
    end
  ),
  prompt text not null default '',
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  answer integer not null default 0,
  explanation text not null default ''
);

create table if not exists public.attempts (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null default 'แบบทดสอบ',
  subject text not null default 'ทุกวิชา',
  score integer not null default 0,
  total integer not null default 0,
  percent integer not null default 0,
  details jsonb not null default '[]'::jsonb
);


create table if not exists public.bookmarks (
  id uuid primary key references public.questions(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  is_bookmarked boolean not null default true,
  marked_for_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookmarks_has_flag check (is_bookmarked or marked_for_review)
);

-- Each unfinished exam has an independent UUID; user_id scopes access to an account.
-- revision supports compare-and-swap writes from multiple active devices.
create table if not exists public.exam_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_set_id text,
  subject_id uuid references public.subjects(id) on delete set null,
  title text not null default 'ข้อสอบที่ทำค้างไว้',
  mode text not null default 'practice' check (mode in ('practice', 'timed')),
  status text not null default 'in_progress' check (status in ('in_progress', 'expired')),
  deadline_at timestamptz,
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subjects_user_created_idx on public.subjects (user_id, created_at, id);
create index if not exists tasks_user_created_idx on public.tasks (user_id, created_at, id);
create index if not exists questions_user_created_idx on public.questions (user_id, created_at, id);
create index if not exists questions_subject_id_idx on public.questions (subject_id);
create index if not exists attempts_user_created_idx on public.attempts (user_id, created_at, id);
create index if not exists bookmarks_user_updated_idx on public.bookmarks (user_id, updated_at desc, id);
create index if not exists exam_drafts_user_updated_idx on public.exam_drafts (user_id, updated_at desc, id);
create index if not exists exam_drafts_user_subject_idx on public.exam_drafts (user_id, subject_id);

alter table public.subjects enable row level security;
alter table public.tasks enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.bookmarks enable row level security;
alter table public.exam_drafts enable row level security;

drop policy if exists medstudyflow_subjects_owner_all on public.subjects;
create policy medstudyflow_subjects_owner_all on public.subjects
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists medstudyflow_tasks_owner_all on public.tasks;
create policy medstudyflow_tasks_owner_all on public.tasks
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists medstudyflow_questions_owner_all on public.questions;
create policy medstudyflow_questions_owner_all on public.questions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists medstudyflow_attempts_owner_all on public.attempts;
create policy medstudyflow_attempts_owner_all on public.attempts
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists medstudyflow_bookmarks_owner_select on public.bookmarks;
create policy medstudyflow_bookmarks_owner_select on public.bookmarks
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists medstudyflow_bookmarks_owner_insert on public.bookmarks;
create policy medstudyflow_bookmarks_owner_insert on public.bookmarks
  for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.questions q where q.id = bookmarks.id and q.user_id = (select auth.uid())
  ));

drop policy if exists medstudyflow_bookmarks_owner_update on public.bookmarks;
create policy medstudyflow_bookmarks_owner_update on public.bookmarks
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (
    select 1 from public.questions q where q.id = bookmarks.id and q.user_id = (select auth.uid())
  ));

drop policy if exists medstudyflow_bookmarks_owner_delete on public.bookmarks;
create policy medstudyflow_bookmarks_owner_delete on public.bookmarks
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists medstudyflow_exam_drafts_owner_all on public.exam_drafts;
create policy medstudyflow_exam_drafts_owner_all on public.exam_drafts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.exam_drafts from anon;
grant select, insert, update, delete on public.subjects, public.tasks, public.questions, public.attempts, public.bookmarks, public.exam_drafts to authenticated;

-- Enable owner-scoped Realtime notifications for app data tables.
-- The client subscribes only to INSERT/UPDATE; deletes are detected by safe refreshes
-- because Supabase does not apply RLS policies to Realtime DELETE events.
alter publication supabase_realtime
  add table public.subjects, public.tasks, public.questions, public.attempts, public.bookmarks, public.exam_drafts;

commit;
