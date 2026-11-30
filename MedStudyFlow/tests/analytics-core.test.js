'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const analytics = require('../analytics-core.js');
const spacedRepetition = require('../spaced-repetition.js');

const NOW = 1795000000000;
const DAY = analytics.DAY_MS;

const sampleAttempts = [
  {
    id: 'a1', title: 'Hematology · สอบจับเวลา', subject: 'Hematology',
    score: 4, total: 5, percent: 80, createdAt: NOW - 35 * DAY,
    details: [
      { questionId: 'q1', topic: 'RBC Morphology', correct: true, answered: true, questionSnapshot: { prompt: 'Q1' }, sessionMeta: { mode: 'timed', elapsedSeconds: 600 } },
      { questionId: 'q2', topic: 'RBC Morphology', correct: false, answered: true }
    ]
  },
  {
    id: 'a2', title: 'Hematology · โหมดฝึก', subject: 'Hematology',
    score: 2, total: 4, percent: 50, createdAt: NOW - 3 * DAY,
    details: [
      { questionId: 'q1', topic: 'RBC Morphology', correct: true, answered: true },
      { questionId: 'q2', topic: 'RBC Morphology', correct: false, answered: true },
      { questionId: 'q3', topic: 'WBC Function', correct: false, answered: false },
      { questionId: 'q4', topic: 'WBC Function', correct: true, answered: true }
    ]
  },
  {
    id: 'a3', title: 'Chemistry · Quiz', subject: 'Clinical Chemistry',
    score: 5, total: 5, percent: 100, createdAt: NOW - DAY,
    details: [
      { questionId: 'q5', topic: 'Enzymes', correct: true, answered: true },
      { questionId: 'q6', topic: 'Enzymes', correct: true, answered: true }
    ]
  }
];

const sampleQuestions = [
  { id: 'q1', topic: '__MSF_EXAM__|set-a|RBC%20Morphology|MCQ', options: [] },
  { id: 'q2', topic: '__MSF_EXAM__|set-a|RBC%20Morphology|MCQ', options: [] },
  { id: 'q3', topic: '__MSF_EXAM__|set-a|WBC%20Function|MCQ', options: [] },
  { id: 'q4', topic: '__MSF_EXAM__|set-a|WBC%20Function|MCQ', options: [] },
  { id: 'q5', topic: 'Enzymes', options: [] },
  { id: 'q6', topic: 'Enzymes', options: [] },
  { id: 'fc1', topic: '__MSF_SET__|set-1|RBC', options: spacedRepetition.rate([], 'good', NOW).options },
  { id: 'fc2', topic: '__MSF_SET__|set-1|RBC', options: [] }
];

test('range filter and previous period comparisons are calculated correctly', () => {
  const result = analytics.buildLearningAnalytics({
    attempts: sampleAttempts, questions: sampleQuestions, rangeDays: 30, now: NOW,
    scheduler: spacedRepetition
  });
  assert.equal(result.attempts, 2);
  assert.equal(result.previousAttempts, 1);
  assert.equal(result.averagePercent, 75);
  assert.equal(result.previousAveragePercent, 80);
  assert.equal(result.averageChange, -5);
});

test('topic marker titles are decoded and unanswered questions are excluded from accuracy', () => {
  const result = analytics.buildLearningAnalytics({
    attempts: sampleAttempts, questions: sampleQuestions, rangeDays: 0, now: NOW,
    scheduler: spacedRepetition
  });
  const rbc = result.topics.find((item) => item.topic === 'RBC Morphology');
  const wbc = result.topics.find((item) => item.topic === 'WBC Function');
  assert.equal(rbc.total, 4);
  assert.equal(rbc.correct, 2);
  assert.equal(rbc.accuracy, 50);
  assert.equal(wbc.total, 1);
  assert.equal(wbc.correct, 1);
  assert.equal(result.unansweredCount, 1);
  assert.equal(result.answeredCount, 7);
  assert.equal(result.accuracy, 71);
});

test('topic mastery labels require a minimum number of answered questions', () => {
  const attempts = [{
    title: 'Exam', subject: 'Hematology', score: 3, total: 3, percent: 100, createdAt: NOW,
    details: Array.from({ length: 3 }, (_, index) => ({ questionId: 'm' + index, topic: 'New Topic', correct: true }))
  }];
  const result = analytics.buildLearningAnalytics({ attempts, questions: [], rangeDays: 0, now: NOW });
  assert.equal(result.topics[0].status, 'กำลังพัฒนา');
  const mastered = analytics.buildLearningAnalytics({
    attempts: [{
      title: 'Exam', subject: 'Hematology', score: 5, total: 5, percent: 100, createdAt: NOW,
      details: Array.from({ length: 5 }, (_, index) => ({ questionId: 'm' + index, topic: 'Mastered', correct: true }))
    }], questions: [], rangeDays: 0, now: NOW
  });
  assert.equal(mastered.topics[0].status, 'ชำนาญ');
});

test('weekly activity reports attempts and answered question accuracy for recent eight weeks', () => {
  const result = analytics.buildLearningAnalytics({
    attempts: sampleAttempts, questions: sampleQuestions, rangeDays: 0, now: NOW,
    scheduler: spacedRepetition
  });
  assert.equal(result.weekly.length, 8);
  assert.equal(result.weekly.reduce((sum, week) => sum + week.attempts, 0), 3);
  assert.equal(result.weekly.reduce((sum, week) => sum + week.total, 0), result.answeredCount);
});

test('mode groups include timed and practice sessions', () => {
  const result = analytics.buildLearningAnalytics({
    attempts: sampleAttempts, questions: sampleQuestions, rangeDays: 0, now: NOW
  });
  assert.ok(result.modes.some((item) => item.name === 'สอบจับเวลา'));
  assert.ok(result.modes.some((item) => item.name === 'โหมดฝึก'));
});

test('spaced repetition metrics summarize due, scheduled, mature, and lapses', () => {
  const result = analytics.buildLearningAnalytics({
    attempts: [], questions: sampleQuestions, rangeDays: 0, now: NOW,
    scheduler: spacedRepetition
  });
  assert.equal(result.spaced.total, 2);
  assert.equal(result.spaced.newCards, 1);
  assert.equal(result.spaced.dueNow, 1);
  assert.equal(result.spaced.scheduled, 1);
  assert.equal(result.spaced.mature, 0);
  assert.equal(result.spaced.reviewCount, 1);
});


test('Advanced Exam Analytics separates wrong answers from unanswered and groups by subject, topic, type, and mode', () => {
  const examQuestion = (id, topic, prompt) => ({
    id,
    topic,
    prompt,
    options: ['A', 'B', 'C', 'D'],
    answer: 0,
    explanation: 'Saved exam explanation.'
  });
  const questions = [
    examQuestion('exam-q1', '__MSF_EXAM__|exam-1|RBC%20Morphology|MCQ', 'Which RBC has a target appearance?'),
    examQuestion('exam-q2', '__MSF_EXAM__|exam-1|RBC%20Morphology|TRUE_FALSE', 'A mature RBC has a nucleus.'),
    examQuestion('exam-q3', '__MSF_EXAM__|exam-2|Enzymes|SHORT_ANSWER', 'Which enzyme converts starch to maltose?')
  ];
  const attempts = [
    {
      id: 'exam-attempt-1', title: 'Hematology · สอบจับเวลา', subject: 'Hematology',
      score: 0, total: 2, percent: 0, createdAt: NOW - DAY,
      details: [
        { questionId: 'exam-q1', topic: 'RBC Morphology', correct: false, answered: true, questionSnapshot: questions[0], sessionMeta: { mode: 'timed', elapsedSeconds: 600 } },
        { questionId: 'exam-q2', topic: 'RBC Morphology', correct: false, answered: false, questionSnapshot: questions[1] }
      ]
    },
    {
      id: 'exam-attempt-2', title: 'Hematology · โหมดฝึก', subject: 'Hematology',
      score: 1, total: 2, percent: 50, createdAt: NOW - 2 * DAY,
      details: [
        { questionId: 'exam-q1', topic: 'RBC Morphology', correct: false, answered: true, questionSnapshot: questions[0], sessionMeta: { mode: 'practice', elapsedSeconds: 300 } },
        { questionId: 'exam-q2', topic: 'RBC Morphology', correct: true, answered: true, questionSnapshot: questions[1] }
      ]
    },
    {
      id: 'exam-attempt-3', title: 'Clinical Chemistry · โหมดฝึก', subject: 'Clinical Chemistry',
      score: 1, total: 1, percent: 100, createdAt: NOW - 3 * DAY,
      details: [
        { questionId: 'exam-q3', topic: 'Enzymes', correct: true, answered: true, questionSnapshot: questions[2], sessionMeta: { mode: 'practice', elapsedSeconds: 240 } }
      ]
    },
    {
      id: 'exam-attempt-legacy', title: 'Legacy quiz', subject: 'Hematology',
      score: 8, total: 10, percent: 80, createdAt: NOW - 4 * DAY
    }
  ];
  const result = analytics.buildLearningAnalytics({
    attempts, questions, rangeDays: 0, now: NOW, scheduler: spacedRepetition
  });
  const exam = result.exam;

  assert.equal(exam.attempts, 4);
  assert.equal(exam.detailedAttempts, 3);
  assert.equal(exam.summaryOnlyAttempts, 1);
  assert.equal(exam.shownCount, 5);
  assert.equal(exam.answeredCount, 4);
  assert.equal(exam.correctCount, 2);
  assert.equal(exam.wrongCount, 2);
  assert.equal(exam.unansweredCount, 1);
  assert.equal(exam.accuracy, 50);
  assert.equal(exam.averageElapsedMinutes, 6.3);

  const mcq = exam.types.find((item) => item.name === 'ปรนัย');
  assert.equal(mcq.answered, 2);
  assert.equal(mcq.wrong, 2);
  assert.equal(mcq.unanswered, 0);
  assert.equal(mcq.accuracy, 0);
  const trueFalse = exam.types.find((item) => item.name === 'ถูก / ผิด');
  assert.equal(trueFalse.answered, 1);
  assert.equal(trueFalse.correct, 1);
  assert.equal(trueFalse.unanswered, 1);

  const hematology = exam.subjects.find((item) => item.name === 'Hematology');
  assert.equal(hematology.answered, 3);
  assert.equal(hematology.wrong, 2);
  assert.equal(hematology.unanswered, 1);
  const rbc = exam.topics.find((item) => item.topic === 'RBC Morphology');
  assert.equal(rbc.answered, 3);
  assert.equal(rbc.accuracy, 33);

  const timed = exam.modes.find((item) => item.name === 'สอบจับเวลา');
  const practice = exam.modes.find((item) => item.name === 'โหมดฝึก');
  assert.equal(timed.averageElapsedMinutes, 10);
  assert.equal(practice.attempts, 2);
  assert.equal(practice.averageElapsedMinutes, 4.5);

  assert.equal(exam.frequentMisses.length, 1);
  assert.equal(exam.frequentMisses[0].prompt, 'Which RBC has a target appearance?');
  assert.equal(exam.frequentMisses[0].wrong, 2);
  assert.equal(exam.frequentMisses[0].answered, 2);
});

test('Advanced Exam Analytics does not label a single incorrect answer as a frequently missed question', () => {
  const questionSnapshot = {
    id: 'one-off-question',
    topic: '__MSF_EXAM__|exam-one|RBC%20Morphology|MCQ',
    prompt: 'One-off question',
    options: ['A', 'B']
  };
  const result = analytics.buildExamAnalytics({
    attempts: [{
      id: 'one-off-attempt',
      subject: 'Hematology',
      createdAt: NOW,
      details: [{
        questionId: 'one-off-question',
        topic: 'RBC Morphology',
        correct: false,
        answered: true,
        questionSnapshot
      }]
    }],
    questions: []
  });
  assert.equal(result.wrongCount, 1);
  assert.equal(result.frequentMisses.length, 0);
});
