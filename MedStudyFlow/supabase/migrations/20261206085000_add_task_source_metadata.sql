-- Add safe provenance metadata to tasks imported from external calendars.
-- Never store MyCourseVille feed URLs, passwords or session tokens here.
begin;

alter table public.tasks
  add column if not exists source_metadata jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.tasks'::regclass
      and conname = 'tasks_source_metadata_object_check'
  ) then
    alter table public.tasks
      add constraint tasks_source_metadata_object_check
      check (jsonb_typeof(source_metadata) = 'object');
  end if;
end
$$;

comment on column public.tasks.source_metadata is
  'Optional external task provenance (for example MyCourseVille iCalendar UID). Must not contain private calendar feed URLs or credentials.';

commit;
