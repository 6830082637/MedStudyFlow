-- Preserve provenance for tasks imported from external calendars when
-- older browser clients upsert task fields without source_metadata.
begin;

create or replace function public.preserve_task_source_metadata_legacy_clients()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.source_metadata := coalesce(new.source_metadata, '{}'::jsonb);

  if new.source_metadata = '{}'::jsonb
     and coalesce(old.source_metadata, '{}'::jsonb) <> '{}'::jsonb then
    new.source_metadata := old.source_metadata;
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_preserve_source_metadata_legacy_clients on public.tasks;

create trigger tasks_preserve_source_metadata_legacy_clients
before update on public.tasks
for each row
execute function public.preserve_task_source_metadata_legacy_clients();

comment on function public.preserve_task_source_metadata_legacy_clients() is
  'Keeps MyCourseVille import provenance when older MedStudyFlow clients upsert task fields without source_metadata.';

commit;