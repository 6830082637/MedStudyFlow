-- MyCourseVille Near-real-time iCalendar polling.
-- Feed URLs and internal polling secrets are stored in Supabase Vault only.
begin;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table if not exists public.mycourseville_calendar_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  feed_secret_id uuid not null,
  calendar_name text not null default 'MyCourseVille',
  default_subject_id uuid references public.subjects(id) on delete set null,
  selected_event_keys text[] not null default '{}'::text[],
  auto_include_new_events boolean not null default false,
  enabled boolean not null default true,
  etag text,
  feed_last_modified text,
  last_synced_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  last_event_count integer not null default 0 check (last_event_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mycourseville_calendar_connections enable row level security;
revoke all on table public.mycourseville_calendar_connections from public, anon, authenticated;
grant select, insert, update, delete on public.mycourseville_calendar_connections to service_role;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'mcv_project_url') then
    perform vault.create_secret(
      'https://bhyvqrxszfvnskayjozv.supabase.co',
      'mcv_project_url',
      'Internal Supabase Functions URL for scheduled MyCourseVille polling'
    );
  end if;
  if not exists (select 1 from vault.secrets where name = 'mcv_cron_secret') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'mcv_cron_secret',
      'Internal authentication token for scheduled MyCourseVille polling'
    );
  end if;
end
$$;

create or replace function public.mcv_store_calendar_connection(
  p_user_id uuid,
  p_feed_url text,
  p_publishable_key text,
  p_calendar_name text,
  p_default_subject_id uuid default null,
  p_selected_event_keys text[] default '{}'::text[],
  p_auto_include_new_events boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_feed_secret_id uuid;
  v_publishable_secret_id uuid;
begin
  if p_user_id is null or coalesce(p_feed_url, '') = '' or coalesce(p_publishable_key, '') = '' then
    raise exception 'Missing calendar connection values';
  end if;

  if p_default_subject_id is not null and not exists (
    select 1 from public.subjects
    where id = p_default_subject_id and user_id = p_user_id
  ) then
    raise exception 'Selected subject does not belong to this account';
  end if;

  if coalesce(array_length(p_selected_event_keys, 1), 0) < 1
     or array_length(p_selected_event_keys, 1) > 2000 then
    raise exception 'Select at least one Calendar event and no more than 2000';
  end if;

  select feed_secret_id into v_feed_secret_id
  from public.mycourseville_calendar_connections
  where user_id = p_user_id
  for update;

  if v_feed_secret_id is null then
    select id into v_feed_secret_id
    from vault.secrets
    where name = 'mcv_feed_' || p_user_id::text
    limit 1;
  end if;

  if v_feed_secret_id is null then
    v_feed_secret_id := vault.create_secret(
      p_feed_url,
      'mcv_feed_' || p_user_id::text,
      'Private MyCourseVille iCalendar URL for one MedStudyFlow account'
    );
  else
    perform vault.update_secret(
      v_feed_secret_id,
      p_feed_url,
      'mcv_feed_' || p_user_id::text,
      'Private MyCourseVille iCalendar URL for one MedStudyFlow account',
      null
    );
  end if;

  select id into v_publishable_secret_id
  from vault.secrets where name = 'mcv_publishable_key' limit 1;

  if v_publishable_secret_id is null then
    perform vault.create_secret(
      p_publishable_key,
      'mcv_publishable_key',
      'Supabase publishable key used only by the scheduled Calendar Function gateway'
    );
  else
    perform vault.update_secret(
      v_publishable_secret_id,
      p_publishable_key,
      'mcv_publishable_key',
      'Supabase publishable key used only by the scheduled Calendar Function gateway',
      null
    );
  end if;

  insert into public.mycourseville_calendar_connections (
    user_id, feed_secret_id, calendar_name, default_subject_id,
    selected_event_keys, auto_include_new_events, enabled, last_error, updated_at
  ) values (
    p_user_id, v_feed_secret_id, coalesce(nullif(p_calendar_name, ''), 'MyCourseVille'),
    p_default_subject_id, p_selected_event_keys, coalesce(p_auto_include_new_events, false),
    true, null, now()
  )
  on conflict (user_id) do update set
    feed_secret_id = excluded.feed_secret_id,
    calendar_name = excluded.calendar_name,
    default_subject_id = excluded.default_subject_id,
    selected_event_keys = excluded.selected_event_keys,
    auto_include_new_events = excluded.auto_include_new_events,
    enabled = true,
    etag = null,
    feed_last_modified = null,
    last_error = null,
    updated_at = now();

  return jsonb_build_object('connected', true);
end;
$$;

create or replace function public.mcv_read_calendar_feed(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'feed_url', secret.decrypted_secret,
    'calendar_name', connection.calendar_name,
    'default_subject_id', connection.default_subject_id,
    'selected_event_keys', connection.selected_event_keys,
    'auto_include_new_events', connection.auto_include_new_events,
    'etag', connection.etag,
    'feed_last_modified', connection.feed_last_modified
  )
  from public.mycourseville_calendar_connections as connection
  join vault.decrypted_secrets as secret on secret.id = connection.feed_secret_id
  where connection.user_id = p_user_id and connection.enabled = true
  limit 1;
$$;

create or replace function public.mcv_set_calendar_selection(
  p_user_id uuid,
  p_selected_event_keys text[],
  p_auto_include_new_events boolean,
  p_default_subject_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(array_length(p_selected_event_keys, 1), 0) < 1
     or array_length(p_selected_event_keys, 1) > 2000 then
    raise exception 'Select at least one Calendar event and no more than 2000';
  end if;
  if p_default_subject_id is not null and not exists (
    select 1 from public.subjects where id = p_default_subject_id and user_id = p_user_id
  ) then
    raise exception 'Selected subject does not belong to this account';
  end if;
  update public.mycourseville_calendar_connections
  set selected_event_keys = p_selected_event_keys,
      auto_include_new_events = coalesce(p_auto_include_new_events, false),
      default_subject_id = p_default_subject_id,
      etag = null,
      feed_last_modified = null,
      last_error = null,
      updated_at = now()
  where user_id = p_user_id and enabled = true;
  return jsonb_build_object('updated', found);
end;
$$;

create or replace function public.mcv_remove_calendar_connection(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_feed_secret_id uuid;
begin
  select feed_secret_id into v_feed_secret_id
  from public.mycourseville_calendar_connections
  where user_id = p_user_id;
  if v_feed_secret_id is not null then
    delete from vault.secrets where id = v_feed_secret_id;
  end if;
  delete from public.mycourseville_calendar_connections where user_id = p_user_id;
  return jsonb_build_object('connected', false);
end;
$$;

create or replace function public.mcv_check_cron_secret(p_candidate text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'mcv_cron_secret' and decrypted_secret = p_candidate
  );
$$;

revoke all on function public.mcv_store_calendar_connection(uuid, text, text, text, uuid, text[], boolean) from public, anon, authenticated;
revoke all on function public.mcv_read_calendar_feed(uuid) from public, anon, authenticated;
revoke all on function public.mcv_set_calendar_selection(uuid, text[], boolean, uuid) from public, anon, authenticated;
revoke all on function public.mcv_remove_calendar_connection(uuid) from public, anon, authenticated;
revoke all on function public.mcv_check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.mcv_store_calendar_connection(uuid, text, text, text, uuid, text[], boolean) to service_role;
grant execute on function public.mcv_read_calendar_feed(uuid) to service_role;
grant execute on function public.mcv_set_calendar_selection(uuid, text[], boolean, uuid) to service_role;
grant execute on function public.mcv_remove_calendar_connection(uuid) to service_role;
grant execute on function public.mcv_check_cron_secret(text) to service_role;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in select jobid from cron.job where jobname = 'mcv-calendar-poll'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'mcv-calendar-poll',
    '*/5 * * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'mcv_project_url')
          || '/functions/v1/mycourseville-calendar-sync',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'mcv_publishable_key'),
          'x-mcv-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'mcv_cron_secret')
        ),
        body := '{"action":"poll"}'::jsonb,
        timeout_milliseconds := 60000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'mcv_publishable_key');
    $job$
  );
end
$$;

commit;
