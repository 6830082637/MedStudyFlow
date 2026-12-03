BEGIN;

-- Imported scientific and clinical study questions can be longer than 500 characters.
-- Keep a generous but finite cap; no existing prompt text is rewritten or truncated.
ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_prompt_check;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_prompt_check
  CHECK (char_length(btrim(prompt)) BETWEEN 1 AND 10000);

COMMENT ON CONSTRAINT questions_prompt_check ON public.questions IS
  'Question and Flashcard prompts must contain 1 to 10000 characters after trimming.';

-- QuizGen supports MCQ sets with up to five choices (A-E), stored as answer indexes 0-4.
ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_answer_check;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_answer_check
  CHECK (answer BETWEEN 0 AND 4);

COMMENT ON CONSTRAINT questions_answer_check ON public.questions IS
  'Answer index supports four-choice legacy questions and five-choice typed MCQ sets (0-4).';

COMMIT;
