/* Spaced Repetition scheduler for MedStudyFlow Flashcards. */
(function attachSpacedRepetition(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedStudyFlowSpacedRepetition = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createSpacedRepetition() {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const AGAIN_DELAY_MS = 10 * 60 * 1000;
  const META_KEY = '__msfSpacedRepetitionV1';
  const RATINGS = Object.freeze(['again', 'hard', 'good', 'easy']);

  function isMeta(item) {
    return Boolean(item && typeof item === 'object' && item[META_KEY] === 1);
  }

  function findMeta(options) {
    return Array.isArray(options) ? options.find(isMeta) || null : null;
  }

  function normalizeState(meta, now = Date.now()) {
    const source = meta && typeof meta === 'object' ? meta : {};
    const repetitions = Math.max(0, Math.floor(Number(source.repetitions) || 0));
    const intervalDays = Math.max(0, Number(source.intervalDays) || 0);
    const easeFactor = Math.max(1.3, Math.min(3.5, Number(source.easeFactor) || 2.5));
    const dueAtRaw = Number(source.dueAt);
    return {
      isNew: !meta,
      repetitions,
      intervalDays,
      easeFactor,
      dueAt: Number.isFinite(dueAtRaw) && dueAtRaw > 0 ? dueAtRaw : now,
      lastReviewedAt: Number(source.lastReviewedAt) || null,
      reviewCount: Math.max(0, Math.floor(Number(source.reviewCount) || 0)),
      lapses: Math.max(0, Math.floor(Number(source.lapses) || 0)),
      lastRating: RATINGS.includes(source.lastRating) ? source.lastRating : null
    };
  }

  function getState(options, now = Date.now()) {
    return normalizeState(findMeta(options), now);
  }

  function isDue(options, now = Date.now()) {
    return getState(options, now).dueAt <= now;
  }

  function withState(options, state) {
    const preserved = Array.isArray(options) ? options.filter((item) => !isMeta(item)) : [];
    const clean = normalizeState({ ...state, isNew: false }, Number(state?.lastReviewedAt) || Date.now());
    const meta = {
      [META_KEY]: 1,
      repetitions: clean.repetitions,
      intervalDays: clean.intervalDays,
      easeFactor: clean.easeFactor,
      dueAt: clean.dueAt,
      lastReviewedAt: clean.lastReviewedAt,
      reviewCount: clean.reviewCount,
      lapses: clean.lapses,
      lastRating: clean.lastRating
    };
    return [...preserved, meta];
  }

  function rate(options, rating, now = Date.now()) {
    if (!RATINGS.includes(rating)) throw new Error('Unsupported spaced-repetition rating: ' + rating);
    const current = getState(options, now);
    const next = { ...current, isNew: false, reviewCount: current.reviewCount + 1, lastReviewedAt: now, lastRating: rating };

    if (rating === 'again') {
      next.repetitions = 0;
      next.intervalDays = AGAIN_DELAY_MS / DAY_MS;
      next.easeFactor = Math.max(1.3, current.easeFactor - 0.2);
      next.lapses = current.lapses + 1;
      next.dueAt = now + AGAIN_DELAY_MS;
    } else if (rating === 'hard') {
      next.repetitions = current.repetitions + 1;
      next.intervalDays = current.repetitions === 0 ? 1
        : Math.max(1, Math.ceil(current.intervalDays * 1.2));
      next.easeFactor = Math.max(1.3, current.easeFactor - 0.15);
      next.dueAt = now + next.intervalDays * DAY_MS;
    } else if (rating === 'good') {
      next.repetitions = current.repetitions + 1;
      next.intervalDays = current.repetitions === 0 ? 1
        : current.repetitions === 1 ? 3
          : Math.max(1, Math.ceil(current.intervalDays * current.easeFactor));
      next.dueAt = now + next.intervalDays * DAY_MS;
    } else {
      next.repetitions = current.repetitions + 1;
      next.intervalDays = current.repetitions === 0 ? 4
        : current.repetitions === 1 ? 6
          : Math.max(1, Math.ceil(current.intervalDays * current.easeFactor * 1.3));
      next.easeFactor = Math.min(3.5, current.easeFactor + 0.15);
      next.dueAt = now + next.intervalDays * DAY_MS;
    }

    const savedOptions = withState(options, next);
    return { options: savedOptions, state: getState(savedOptions, now) };
  }

  function sortCards(cards, now = Date.now()) {
    return [...(cards || [])].sort((a, b) => {
      const left = getState(a?.options, now);
      const right = getState(b?.options, now);
      const leftDueGroup = left.dueAt <= now ? 0 : 1;
      const rightDueGroup = right.dueAt <= now ? 0 : 1;
      return leftDueGroup - rightDueGroup || left.dueAt - right.dueAt ||
        Number(a?.createdAt || 0) - Number(b?.createdAt || 0);
    });
  }

  function getStats(cards, now = Date.now()) {
    const source = cards || [];
    const states = source.map((card) => getState(card?.options, now));
    const due = states.filter((item) => item.dueAt <= now);
    const newCards = states.filter((item) => item.isNew);
    const upcoming = states.filter((item) => item.dueAt > now);
    return {
      total: source.length,
      due: due.length,
      newCards: newCards.length,
      scheduled: upcoming.length,
      mature: states.filter((item) => !item.isNew && item.repetitions >= 3).length,
      nextDueAt: upcoming.length ? Math.min(...upcoming.map((item) => item.dueAt)) : null
    };
  }

  return Object.freeze({
    DAY_MS,
    AGAIN_DELAY_MS,
    META_KEY,
    RATINGS,
    getState,
    isDue,
    withState,
    rate,
    sortCards,
    getStats
  });
});
