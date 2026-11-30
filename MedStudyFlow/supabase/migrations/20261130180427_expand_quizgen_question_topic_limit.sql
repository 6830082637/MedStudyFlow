-- Allow encoded QuizGen set metadata to use the full title length accepted by the UI.
-- Ordinary question topics remain capped at 80 characters.
-- This changes only the validation constraint; existing question rows are preserved.
BEGIN;

ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_topic_check;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_topic_check
  CHECK (
    char_length(btrim(topic)) BETWEEN 1 AND
    CASE
      WHEN left(topic, char_length('__MSF_SET__|')) = '__MSF_SET__|'
        OR left(topic, char_length('__MSF_EXAM__|')) = '__MSF_EXAM__|'
      THEN 1024
      ELSE 80
    END
  );

COMMENT ON CONSTRAINT questions_topic_check ON public.questions IS
  'Ordinary topics are limited to 80 characters; encoded QuizGen set/exam metadata is limited to 1024 characters.';

COMMIT;
