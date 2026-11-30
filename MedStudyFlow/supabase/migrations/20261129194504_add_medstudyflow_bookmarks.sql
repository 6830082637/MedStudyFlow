begin;

create table if not exists public.bookmarks (
  id uuid primary key references public.questions(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  is_bookmarked boolean not null default true,
  marked_for_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookmarks_has_flag check (is_bookmarked or marked_for_review)
);

create index if not exists bookmarks_user_updated_idx
  on public.bookmarks (user_id, updated_at desc, id);

alter table public.bookmarks enable row level security;

drop policy if exists medstudyflow_bookmarks_owner_select on public.bookmarks;
create policy medstudyflow_bookmarks_owner_select
  on public.bookmarks for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists medstudyflow_bookmarks_owner_insert on public.bookmarks;
create policy medstudyflow_bookmarks_owner_insert
  on public.bookmarks for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.questions q
      where q.id = bookmarks.id and q.user_id = (select auth.uid())
    )
  );

drop policy if exists medstudyflow_bookmarks_owner_update on public.bookmarks;
create policy medstudyflow_bookmarks_owner_update
  on public.bookmarks for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.questions q
      where q.id = bookmarks.id and q.user_id = (select auth.uid())
    )
  );

drop policy if exists medstudyflow_bookmarks_owner_delete on public.bookmarks;
create policy medstudyflow_bookmarks_owner_delete
  on public.bookmarks for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.bookmarks from anon;
grant select, insert, update, delete on table public.bookmarks to authenticated;

comment on table public.bookmarks is
  'MedStudyFlow per-question Bookmark and Mark for Review flags; row ID matches the owner question ID for stable cross-device sync.';

commit;
