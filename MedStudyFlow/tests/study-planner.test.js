'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const planner = require('../study-planner-core.js');

const START = '2026-11-30'; // Monday
const NOW = new Date(START + 'T09:00:00').getTime();

test('normalizes a daily study budget and selected weekdays safely', () => {
  assert.deepEqual(planner.normalizeSettings({
    dailyMinutes: 77,
    availableDays: [1, 1, 8, -1, 3, '5']
  }), {
    dailyMinutes: 75,
    availableDays: [1, 3, 5],
    horizonDays: 7
  });
  assert.deepEqual(planner.normalizeSettings({ dailyMinutes: 999, availableDays: [] }), {
    dailyMinutes: 360,
    availableDays: [],
    horizonDays: 7
  });
});

test('date keys reject impossible calendar dates', () => {
  assert.equal(planner.isValidDateKey('2026-11-30'), true);
  assert.equal(planner.isValidDateKey('2026-02-30'), false);
  assert.equal(planner.isValidDateKey('30-11-2026'), false);
});

test('allocates only on selected weekdays and never exceeds the daily time budget', () => {
  const result = planner.buildStudyPlan({
    tasks: [
      { id: 'task-1', title: 'Prepare hematology report', kind: 'งานที่ได้รับมอบหมาย', due: '2026-11-30' }
    ],
    settings: { dailyMinutes: 30, availableDays: [1, 3] },
    now: NOW,
    startDate: START
  });
  assert.equal(result.totalMinutes, 60);
  assert.deepEqual(result.sessions.map((item) => item.scheduledDate), ['2026-11-30', '2026-12-02']);
  assert.ok(result.days.every((day) => day.scheduledMinutes <= day.capacityMinutes));
  assert.ok(result.sessions.every((item) => [1, 3].includes(new Date(item.scheduledDate + 'T00:00:00').getDay())));
  assert.equal(result.sessions[0].minutes, 30);
  assert.equal(result.sessions[1].minutes, 30);
  assert.equal(result.sessions[1].isLate, true);
});

test('prioritizes earlier deadlines and does not mutate source task due dates', () => {
  const source = [
    { id: 'later', title: 'Later task', kind: 'อ่านหนังสือ', due: '2026-12-04', done: false },
    { id: 'today', title: 'Due today', kind: 'อ่านหนังสือ', due: START, done: false }
  ];
  const before = structuredClone(source);
  const result = planner.buildStudyPlan({
    tasks: source,
    settings: { dailyMinutes: 120, availableDays: [1, 2, 3, 4, 5, 6, 0] },
    now: NOW,
    startDate: START
  });
  assert.match(result.sessions[0].title, /Due today/);
  assert.deepEqual(source, before);
});

test('uses weak topics only with at least three answered questions and accuracy below 70%', () => {
  const result = planner.buildStudyPlan({
    weakTopics: [
      { topic: 'RBC Morphology', subject: 'Hematology', subjectId: 'hema', total: 4, accuracy: 50 },
      { topic: 'WBC Function', subjectId: 'hema', total: 2, accuracy: 0 },
      { topic: 'Enzymes', subjectId: 'chem', total: 5, accuracy: 70 }
    ],
    settings: { dailyMinutes: 120, availableDays: [1, 2, 3, 4, 5, 6, 0] },
    now: NOW,
    startDate: START
  });
  assert.equal(result.candidateCount, 1);
  assert.equal(result.sessions[0].sourceType, 'weak-topic');
  assert.match(result.sessions[0].reason, /50% จาก 4 คำตอบ/);
});

test('includes new and due flashcards, and groups cards by set', () => {
  const result = planner.buildStudyPlan({
    flashcardSets: [
      { id: 'set-1', title: 'RBC Morphology', subjectId: 'hema', dueCards: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }, { id: 'c5' }, { id: 'c6' }] },
      { id: 'set-2', title: 'Not due', dueCards: [] }
    ],
    settings: { dailyMinutes: 120, availableDays: [1, 2, 3, 4, 5, 6, 0] },
    now: NOW,
    startDate: START
  });
  assert.equal(result.candidateCount, 1);
  assert.equal(result.sessions[0].sourceType, 'flashcards');
  assert.equal(result.sessions[0].minutes, 30);
  assert.match(result.sessions[0].reason, /6 บัตร/);
});

test('does not schedule on days the learner marked unavailable and reports unscheduled work', () => {
  const result = planner.buildStudyPlan({
    tasks: [{ id: 'task-1', title: 'Exam preparation', kind: 'สอบ / Quiz', due: START }],
    settings: { dailyMinutes: 90, availableDays: [] },
    now: NOW,
    startDate: START
  });
  assert.equal(result.sessions.length, 0);
  assert.equal(result.unscheduled.length, 1);
  assert.equal(result.unscheduled[0].remainingMinutes, 90);
});

test('ignores completed tasks, previously generated sessions, invalid dates, and deadlines outside the horizon', () => {
  const result = planner.buildStudyPlan({
    tasks: [
      { id: 'done', title: 'Done already', kind: 'อ่านหนังสือ', due: START, done: true },
      { id: 'generated', title: 'Old generated plan', kind: planner.PLAN_TASK_KIND, due: START, done: false },
      { id: 'invalid', title: 'Bad date', kind: 'อ่านหนังสือ', due: '2026-02-31' },
      { id: 'far', title: 'Next month', kind: 'อ่านหนังสือ', due: '2027-01-01' }
    ],
    settings: { dailyMinutes: 90, availableDays: [1, 2, 3, 4, 5, 6, 0] },
    now: NOW,
    startDate: START
  });
  assert.equal(result.candidateCount, 0);
  assert.equal(result.sessions.length, 0);
  assert.equal(result.unscheduled.length, 0);
});
