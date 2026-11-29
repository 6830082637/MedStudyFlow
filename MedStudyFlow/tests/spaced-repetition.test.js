'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const scheduler = require('../spaced-repetition.js');

const NOW = 1795000000000;

test('new Flashcards are due immediately and counted as new', () => {
  const cards = [{ id: 'new-1', options: [] }, { id: 'new-2', options: [] }];
  assert.equal(scheduler.isDue(cards[0].options, NOW), true);
  assert.deepEqual(scheduler.getStats(cards, NOW), {
    total: 2, due: 2, newCards: 2, scheduled: 0, mature: 0, nextDueAt: null
  });
});

test('Again schedules a short retry and increments lapses', () => {
  const result = scheduler.rate([], 'again', NOW);
  assert.equal(result.state.dueAt, NOW + 10 * 60 * 1000);
  assert.equal(result.state.repetitions, 0);
  assert.equal(result.state.reviewCount, 1);
  assert.equal(result.state.lapses, 1);
  assert.equal(result.state.easeFactor, 2.3);
  assert.equal(scheduler.isDue(result.options, NOW), false);
});

test('Good follows the 1 day, 3 day, then ease-factor interval progression', () => {
  const first = scheduler.rate([], 'good', NOW);
  assert.equal(first.state.intervalDays, 1);
  const second = scheduler.rate(first.options, 'good', NOW + scheduler.DAY_MS);
  assert.equal(second.state.intervalDays, 3);
  const third = scheduler.rate(second.options, 'good', NOW + 4 * scheduler.DAY_MS);
  assert.equal(third.state.intervalDays, 8);
  assert.equal(third.state.repetitions, 3);
});

test('Easy schedules cards later and increases the ease factor', () => {
  const first = scheduler.rate([], 'easy', NOW);
  assert.equal(first.state.intervalDays, 4);
  assert.equal(first.state.easeFactor, 2.65);
  const second = scheduler.rate(first.options, 'easy', NOW + 4 * scheduler.DAY_MS);
  assert.equal(second.state.intervalDays, 6);
  assert.equal(second.state.repetitions, 2);
});

test('Hard schedules sooner than Good and preserves non-scheduler option values', () => {
  const originalOptions = ['kept-value'];
  const hard = scheduler.rate(originalOptions, 'hard', NOW);
  const good = scheduler.rate(originalOptions, 'good', NOW);
  assert.equal(hard.state.intervalDays, 1);
  assert.equal(good.state.intervalDays, 1);
  const hardSecond = scheduler.rate(hard.options, 'hard', NOW + scheduler.DAY_MS);
  const goodSecond = scheduler.rate(good.options, 'good', NOW + scheduler.DAY_MS);
  assert.ok(hardSecond.state.intervalDays < goodSecond.state.intervalDays);
  assert.equal(hardSecond.options[0], 'kept-value');
  assert.equal(hardSecond.options.filter((item) => item?.[scheduler.META_KEY] === 1).length, 1);
});

test('sort prioritizes due cards before upcoming cards', () => {
  const due = { id: 'due', createdAt: NOW, options: [] };
  const future = scheduler.rate([], 'easy', NOW).options;
  const upcoming = { id: 'upcoming', createdAt: NOW, options: future };
  assert.deepEqual(scheduler.sortCards([upcoming, due], NOW).map((card) => card.id), ['due', 'upcoming']);
});

test('metadata can round-trip through Flashcard options JSON', () => {
  const rated = scheduler.rate([], 'good', NOW);
  const jsonRoundTrip = JSON.parse(JSON.stringify(rated.options));
  const restored = scheduler.getState(jsonRoundTrip, NOW);
  assert.equal(restored.reviewCount, 1);
  assert.equal(restored.dueAt, NOW + scheduler.DAY_MS);
  assert.equal(restored.lastRating, 'good');
});
