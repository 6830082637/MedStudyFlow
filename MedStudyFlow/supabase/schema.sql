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
  done boolean not null default false
);

create table if not exists public.questions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  subject_id uuid references public.subjects(id) on delete set null,
  topic text not null default '',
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

create index if not exists subjects_user_created_idx on public.subjects (user_id, created_at, id);
create index if not exists tasks_user_created_idx on public.tasks (user_id, created_at, id);
create index if not exists questions_user_created_idx on public.questions (user_id, created_at, id);
create index if not exists questions_subject_id_idx on public.questions (subject_id);
create index if not exists attempts_user_created_idx on public.attempts (user_id, created_at, id);

alter table public.subjects enable row level security;
alter table public.tasks enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;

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

grant select, insert, update, delete on public.subjects, public.tasks, public.questions, public.attempts to authenticated;

commit;
