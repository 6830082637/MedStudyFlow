-- Allow the trusted server-side Calendar Sync function to read and upsert tasks.
-- This does not grant task-table access to anon or authenticated; RLS remains enabled.
GRANT SELECT, INSERT, UPDATE ON TABLE public.tasks TO service_role;
