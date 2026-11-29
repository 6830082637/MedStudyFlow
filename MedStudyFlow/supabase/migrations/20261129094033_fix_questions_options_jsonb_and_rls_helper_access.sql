-- Applied to medstudyflow-db on 2026-11-29 (Supabase migration version 20261129094033).
-- Keep QuizGen options as a flexible JSONB array for Flashcards, typed exams,
-- and Spaced Repetition metadata.
ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_options_check;

ALTER TABLE public.questions
  ALTER COLUMN options TYPE jsonb
  USING to_jsonb(options);

ALTER TABLE public.questions
  ALTER COLUMN options SET DEFAULT '[]'::jsonb;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_options_is_array
  CHECK (jsonb_typeof(options) = 'array');

COMMENT ON COLUMN public.questions.options IS
  'JSON array for QuizGen options and Flashcard Spaced Repetition metadata.';

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS questions_subject_id_idx
  ON public.questions (subject_id);
