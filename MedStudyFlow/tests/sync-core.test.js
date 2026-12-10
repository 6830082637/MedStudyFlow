'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../sync-core.js');
const uid = '10000000-0000-4000-8000-000000000001';
const userId = '20000000-0000-4000-8000-000000000002';

test('Flashcard and typed exam records round-trip without losing QuizGen markers or payloads', () => {
  const source = [
    { id: uid, subjectId: '', topic: '__MSF_SET__|study-set-1|RBC%20Morphology', prompt: 'What is a spherocyte?', options: [], answer: 0, explanation: 'A small, dense RBC without central pallor.', createdAt: 1795000000000 },
    { id: '10000000-0000-4000-8000-000000000003', subjectId: '', topic: '__MSF_EXAM__|exam-1|WBC%20Exam|MATCHING', prompt: 'Match each cell to its function', options: [JSON.stringify({ left: [{ id: 'L1', text: 'Neutrophil' }], right: [{ id: 'R1', text: 'Phagocytosis' }], pairs: { L1: 'R1' } })], answer: 0, explanation: 'Matching explanation', createdAt: 1795000000001 },
    { id: '10000000-0000-4000-8000-000000000004', subjectId: '', topic: '__MSF_EXAM__|exam-1|WBC%20Exam|SHORT_ANSWER', prompt: 'Which immunoglobulin is common in mucosal secretion?', options: ['IgA', 'Immunoglobulin A'], answer: 0, explanation: '', createdAt: 1795000000002 },
    { id: '10000000-0000-4000-8000-000000000005', subjectId: '', topic: '__MSF_SET__|study-set-1|RBC%20Morphology', prompt: 'Review scheduling metadata', options: [{ __msfSpacedRepetitionV1: true, dueAt: 1795000000000, intervalDays: 3, easeFactor: 2.5, repetitions: 2 }], answer: 0, explanation: '', createdAt: 1795000000003 }
  ];
  const rows = core.toRows('questions', source, userId);
  const restored = core.fromRows('questions', rows.map(row => ({ ...row, options: JSON.stringify(row.options) })));
  assert.equal(restored.length, 4);
  assert.equal(restored[0].topic, source[0].topic);
  assert.equal(restored[0].explanation, source[0].explanation);
  assert.deepEqual(restored[1].options, source[1].options);
  assert.deepEqual(restored[2].options, source[2].options);
  assert.equal(restored[2].topic, source[2].topic);
  assert.deepEqual(restored[3].options, source[3].options);
});

test('exam attempt review details survive JSONB string round-trip', () => {
  const attempt = { id: uid, title: 'WBC Exam', subject: 'Hematology', score: 8, total: 10, percent: 80, createdAt: 1795000000000, details: [
    { questionSnapshot: { prompt: 'Which cell produces antibodies?', options: ['A','B'], answer: 1 }, selected: 1, correct: true, answered: true },
    { sessionMeta: { mode: 'timed', elapsedSeconds: 420, correctCount: 8, wrongCount: 2, unansweredCount: 0 } }
  ] };
  const row = core.toRows('attempts', [attempt], userId)[0];
  const restored = core.fromRows('attempts', [{ ...row, details: JSON.stringify(row.details) }])[0];
  assert.deepEqual(restored.details, attempt.details);
  assert.equal(restored.percent, 80);
  assert.equal(row.user_id, userId);
});

test('fingerprints ignore row ordering but detect edits', () => {
  const first = { subjects: [], tasks: [], questions: [{ id: 'b', prompt: 'B' }, { id: 'a', prompt: 'A' }], attempts: [] };
  const reordered = { subjects: [], tasks: [], questions: [{ id: 'a', prompt: 'A' }, { id: 'b', prompt: 'B' }], attempts: [] };
  const edited = { ...reordered, questions: [{ id: 'a', prompt: 'Changed' }, { id: 'b', prompt: 'B' }] };
  assert.equal(core.stateFingerprint(first), core.stateFingerprint(reordered));
  assert.notEqual(core.stateFingerprint(first), core.stateFingerprint(edited));
});

test('three-way merge keeps independent local and Cloud additions', () => {
  const base = { subjects: [], tasks: [], questions: [], attempts: [] };
  const local = { ...base, questions: [{ id: 'local-q', prompt: 'Flashcard' }] };
  const remote = { ...base, attempts: [{ id: 'remote-a', title: 'Exam history' }] };
  const merged = core.mergeThreeWay(base, local, remote);
  assert.equal(merged.questions[0].prompt, 'Flashcard');
  assert.equal(merged.attempts[0].title, 'Exam history');
  assert.equal(core.findSyncConflicts(base, local, remote).length, 0);
});

test('same-record edits on both sides are surfaced as conflicts', () => {
  const base = { subjects: [], tasks: [], questions: [{ id: 'q1', prompt: 'Original' }], attempts: [] };
  const local = { ...base, questions: [{ id: 'q1', prompt: 'Local edit' }] };
  const remote = { ...base, questions: [{ id: 'q1', prompt: 'Cloud edit' }] };
  const conflicts = core.findSyncConflicts(base, local, remote);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].table, 'questions');
  const selected = core.mergeThreeWay(base, local, remote, new Map([['questions::q1', 'cloud']]));
  assert.equal(selected.questions[0].prompt, 'Cloud edit');
});

test('delete-versus-edit is a conflict and can preserve the edited copy', () => {
  const base = { subjects: [{ id: 's1', name: 'Original' }], tasks: [], questions: [], attempts: [] };
  const local = { subjects: [], tasks: [], questions: [], attempts: [] };
  const remote = { subjects: [{ id: 's1', name: 'Cloud edit' }], tasks: [], questions: [], attempts: [] };
  const conflicts = core.findSyncConflicts(base, local, remote);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].id, 's1');
  const selected = core.mergeThreeWay(base, local, remote, new Map([['subjects::s1', 'cloud']]));
  assert.equal(selected.subjects[0].name, 'Cloud edit');
});

test('explicit recovery merge unions rows and lets local version win for duplicate IDs', () => {
  const cloud = { subjects: [], tasks: [], questions: [{ id: 'q1', prompt: 'Cloud copy' }], attempts: [] };
  const local = { subjects: [], tasks: [], questions: [{ id: 'q1', prompt: 'Local copy' }, { id: 'q2', prompt: 'Local-only' }], attempts: [] };
  const merged = core.mergeStates(cloud, local);
  assert.equal(merged.questions.length, 2);
  assert.equal(merged.questions.find(item => item.id === 'q1').prompt, 'Local copy');
  assert.equal(merged.questions.find(item => item.id === 'q2').prompt, 'Local-only');
});


test('Bookmark rows round-trip with stable question IDs and both review flags', () => {
  const source = [{
    id: uid,
    isBookmarked: true,
    markedForReview: true,
    createdAt: 1795000000000,
    updatedAt: 1795000005000
  }];
  const row = core.toRows('bookmarks', source, userId)[0];
  assert.equal(row.id, uid);
  assert.equal(row.user_id, userId);
  assert.equal(row.is_bookmarked, true);
  assert.equal(row.marked_for_review, true);
  const restored = core.fromRows('bookmarks', [{
    ...row,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString()
  }])[0];
  assert.deepEqual(restored, {
    ...source[0],
    createdAt: Date.parse(row.created_at),
    updatedAt: Date.parse(row.updated_at)
  });
});

test('Bookmark changes participate in three-way conflict detection', () => {
  const base = { subjects: [], tasks: [], questions: [], attempts: [], bookmarks: [{ id: uid, isBookmarked: true, markedForReview: false }] };
  const local = { ...base, bookmarks: [{ id: uid, isBookmarked: true, markedForReview: true }] };
  const remote = { ...base, bookmarks: [{ id: uid, isBookmarked: false, markedForReview: false }] };
  const conflicts = core.findSyncConflicts(base, local, remote);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].table, 'bookmarks');
  const resolved = core.mergeThreeWay(base, local, remote, new Map([['bookmarks::' + uid, 'local']]));
  assert.equal(resolved.bookmarks[0].markedForReview, true);
});

test('unfinished exam draft round-trips as a separate cloud record', () => {
  const draft = {
    setId: 'exam-set-1',
    title: 'WBC Practice',
    subjectId: 'subject-1',
    questions: [{ id: uid, prompt: 'Which cell produces antibodies?', options: ['Neutrophil', 'Plasma cell'], answer: 1 }],
    answers: [1],
    answerStatus: [true],
    results: [null],
    index: 0,
    startedAt: 1795000000000,
    savedAt: 1795000005000,
    finished: false,
    mode: 'practice',
    durationMinutes: null
  };
  const source = [{
    id: '30000000-0000-4000-8000-000000000001',
    createdAt: draft.startedAt,
    updatedAt: draft.savedAt,
    version: 2,
    draft
  }];
  const row = core.toRows('exam_drafts', source, userId)[0];
  assert.equal(row.id, source[0].id);
  assert.notEqual(row.id, userId);
  assert.equal(row.user_id, userId);
  assert.equal(row.revision, 2);
  assert.equal(row.draft.finished, false);
  const restored = core.fromRows('exam_drafts', [{
    ...row,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString()
  }])[0];
  assert.deepEqual(restored, {
    ...source[0],
    createdAt: Date.parse(row.created_at),
    updatedAt: Date.parse(row.updated_at)
  });
});

test('multiple exam drafts round-trip with independent IDs and version metadata', () => {
  const source = [
    { id: '30000000-0000-4000-8000-000000000011', createdAt: 1000, updatedAt: 1200, version: 3, draft: { title: 'Draft A', mode: 'practice', setId: 'exam-a', questions: [{ id: uid }], answers: [0] } },
    { id: '30000000-0000-4000-8000-000000000012', createdAt: 1100, updatedAt: 1300, version: 1, draft: { title: 'Draft B', mode: 'timed', setId: 'exam-b', deadlineAt: 1800000000000, questions: [{ id: userId }], answers: [1] } }
  ];
  const rows = core.toRows('exam_drafts', source, userId);
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].id, rows[1].id);
  assert.ok(rows.every((row) => row.user_id === userId));
  assert.equal(rows[0].revision, 3);
  assert.equal(rows[1].mode, 'timed');
  const restored = core.fromRows('exam_drafts', rows.map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString(), updated_at: new Date(row.updated_at).toISOString() })));
  assert.deepEqual(restored.map((record) => record.id), source.map((record) => record.id));
  assert.deepEqual(restored.map((record) => record.version), [3, 1]);
});

test('exam draft edits on two devices are detected as a conflict, never as an attempt', () => {
  const draftId = '30000000-0000-4000-8000-000000000002';
  const baseDraft = { draftId, finished: false, answers: [null, null], answerStatus: [false, false], savedAt: 1000 };
  const base = { exam_drafts: [{ id: draftId, createdAt: 900, updatedAt: 1000, version: 1, draft: baseDraft }] };
  const local = { exam_drafts: [{ id: draftId, createdAt: 900, updatedAt: 1100, version: 1, draft: { ...baseDraft, answers: [1, null], answerStatus: [true, false], savedAt: 1100 } }] };
  const remote = { exam_drafts: [{ id: draftId, createdAt: 900, updatedAt: 1200, version: 2, draft: { ...baseDraft, answers: [null, 2], answerStatus: [false, true], savedAt: 1200 } }] };
  const conflicts = core.findSyncConflicts(base, local, remote);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].table, 'exam_drafts');
  const merged = core.mergeThreeWay(base, local, remote, new Map([['exam_drafts::' + draftId, 'remote']]));
  assert.deepEqual(merged.exam_drafts[0].draft.answers, [null, 2]);
  assert.deepEqual(merged.attempts || [], []);
});



test('encoded Thai Flashcard and exam titles up to the UI 100-character limit fit Cloud topic storage', () => {
  const title = 'ก'.repeat(100);
  const encodedTitle = encodeURIComponent(title);
  const setTopic = '__MSF_SET__|' + encodeURIComponent(uid) + '|' + encodedTitle;
  const examTopic = '__MSF_EXAM__|' + encodeURIComponent(uid) + '|' + encodedTitle + '|SHORT_ANSWER';
  const rows = core.toRows('questions', [
    { id: uid, topic: setTopic, prompt: 'Flashcard', options: [], answer: 0, explanation: '' },
    { id: '10000000-0000-4000-8000-000000000003', topic: examTopic, prompt: 'Exam question', options: ['Accepted'], answer: 0, explanation: '' }
  ], userId);

  assert.ok(Array.from(setTopic).length <= 1024);
  assert.ok(Array.from(examTopic).length <= 1024);
  assert.equal(rows[0].topic, setTopic);
  assert.equal(rows[1].topic, examTopic);
});

test('question topic validation keeps ordinary topics at 80 characters and rejects overlong markers', () => {
  assert.throws(
    () => core.toRows('questions', [{ id: uid, topic: 'ก'.repeat(81), prompt: 'Q' }], userId),
    /ขีดจำกัด 80 ตัวอักษร/
  );
  assert.throws(
    () => core.toRows('questions', [{ id: uid, topic: '__MSF_SET__|' + 'x'.repeat(1024), prompt: 'Q' }], userId),
    /ขีดจำกัด 1024 ตัวอักษร/
  );
});


test('MyCourseVille task source metadata survives Cloud Sync JSONB round-trip', () => {
  const task = {
    id: 'b4d9fdc7-0cf2-4e96-8d4c-63ea2c1f9103',
    title: 'ส่งรายงาน',
    subjectId: 'subject-1',
    due: '2026-12-10',
    kind: 'งานที่ได้รับมอบหมาย',
    notes: 'หมายเหตุของผู้เรียน',
    done: true,
    createdAt: Date.parse('2026-12-01T10:00:00.000Z'),
    sourceMetadata: {
      source: 'mycourseville',
      type: 'icalendar',
      uid: 'assignment-1',
      uidKey: 'assignment-1',
      importedTitle: 'ส่งรายงาน',
      importedDue: '2026-12-10',
      dueAt: '2026-12-10T17:00:00.000Z',
      allDay: false,
      timeZone: 'Asia/Bangkok',
      status: 'CONFIRMED'
    }
  };
  const [row] = core.toRows('tasks', [task], userId);
  const restored = core.fromRows('tasks', [{ ...row, source_metadata: JSON.stringify(row.source_metadata) }])[0];
  assert.deepEqual(restored.sourceMetadata, task.sourceMetadata);
  assert.equal(restored.done, true);
  assert.equal(restored.notes, 'หมายเหตุของผู้เรียน');
});


test('legacy tasks omit empty source metadata for pre-migration database compatibility', () => {
  const [row] = core.toRows('tasks', [{ id: 'legacy-task', title: 'Read chapter', createdAt: Date.now() }], userId);
  assert.equal(Object.hasOwn(row, 'source_metadata'), false);
});
