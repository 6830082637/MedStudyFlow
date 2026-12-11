const { test, expect } = require('@playwright/test');

async function preparePage(page) {
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* Supabase is mocked per test. */' })
  );
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* PDF.js is not used in these tests. */' })
  );
  await page.route('https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-chtml.js', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: [
        'window.MathJax = window.MathJax || {};',
        'window.MathJax.typesetPromise = async (nodes) => {',
        '  window.__MSF_MATHJAX_CALLS = (window.__MSF_MATHJAX_CALLS || 0) + 1;',
        '  return nodes;',
        '};',
        'window.MathJax.typesetClear = () => {};',
        "window.dispatchEvent(new Event('medstudyflow-mathjax-ready')); "
      ].join('\n')
    })
  );
  await page.addInitScript(() => {
    window.confirm = () => true;
    window.__MSF_NATIVE_SCROLL_TO__ = window.scrollTo.bind(window);
    window.scrollTo = () => {};
  });
}

async function openQuizGen(page) {
  await page.locator('.nav-item[data-page="quizgen"]').click();
  await expect(page.locator('.quizgen-library')).toBeVisible();
}

async function exitExamSession(page) {
  const exitAction = page.locator('[data-action="exam-session-exit"]').last();
  if (await exitAction.count() === 0) {
    await page.locator('[data-action="exam-session-menu-toggle"]').last().click();
  }
  await page.locator('[data-action="exam-session-exit"]').last().click();
}

async function installMockSupabase(page, { localState = null, remoteRows = null } = {}) {
  await preparePage(page);
  await page.addInitScript(({ localState: initialLocal, remoteRows: initialRemote }) => {
    if (initialLocal) {
      localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(initialLocal));
    }

    const ownerId = '20000000-0000-4000-8000-000000000002';
    const tables = ['subjects', 'tasks', 'questions', 'attempts', 'bookmarks', 'exam_drafts'];
    const database = Object.fromEntries(tables.map((table) => [
      table,
      Array.isArray(initialRemote?.[table]) ? initialRemote[table].map((row) => ({ ...row })) : []
    ]));
    let currentSession = null;
    let authListener = null;
    const realtimeChannels = [];

    function matches(row, filters) {
      return filters.every((filter) => {
        if (filter.kind === 'eq') return row[filter.column] === filter.value;
        if (filter.kind === 'in') return filter.values.includes(row[filter.column]);
        return true;
      });
    }

    function createQuery(table) {
      let operation = 'select';
      let payload = [];
      let returning = false;
      let filters = [];
      let sortOrders = [];
      let offset = 0;
      let end = 499;

      function execute() {
        if (!database[table]) return { data: null, count: null, error: { message: 'unknown table ' + table } };
        if (operation === 'upsert') {
          payload.forEach((record) => {
            const index = database[table].findIndex((item) => item.id === record.id);
            if (index >= 0) database[table][index] = { ...record };
            else database[table].push({ ...record });
          });
          return { data: null, error: null };
        }
        if (operation === 'insert') {
          if (payload.some((record) => database[table].some((item) => item.id === record.id))) {
            return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
          }
          payload.forEach((record) => database[table].push({ ...record }));
          return { data: returning ? payload.map((record) => ({ ...record })) : null, error: null };
        }
        if (operation === 'update') {
          if (table === 'exam_drafts' && window.__MSF_E2E_RACE_NEXT_DRAFT_WRITE__) {
            window.__MSF_E2E_RACE_NEXT_DRAFT_WRITE__ = false;
            const target = database[table].find((row) => matches(row, filters));
            if (target) {
              target.revision = Number(target.revision || 1) + 1;
              const answers = Array.isArray(target.draft?.answers) ? [...target.draft.answers] : [];
              if (answers.length) answers[0] = 0;
              target.draft = { ...target.draft, answers, savedAt: Date.now() };
            }
          }
          const changed = [];
          database[table].forEach((row, index) => {
            if (matches(row, filters)) {
              database[table][index] = { ...row, ...payload };
              changed.push({ ...database[table][index] });
            }
          });
          return { data: returning ? changed : null, error: null };
        }
        if (operation === 'delete') {
          const removed = database[table].filter((row) => matches(row, filters));
          database[table] = database[table].filter((row) => !matches(row, filters));
          return { data: returning ? removed.map((row) => ({ ...row })) : null, error: null };
        }
        let rows = database[table].filter((row) => matches(row, filters));
        for (const order of [...sortOrders].reverse()) {
          rows = [...rows].sort((a, b) => {
            const compared = String(a[order.column] ?? '').localeCompare(String(b[order.column] ?? ''));
            return order.ascending ? compared : -compared;
          });
        }
        return { data: rows.slice(offset, end + 1).map((row) => ({ ...row })), count: rows.length, error: null };
      }

      const query = {
        select() { if (operation === 'select') return query; returning = true; return query; },
        eq(column, value) { filters.push({ kind: 'eq', column, value }); return query; },
        in(column, values) {
          filters.push({ kind: 'in', column, values: Array.from(values || []) });
          return query;
        },
        order(column, options = {}) { sortOrders.push({ column, ascending: options.ascending !== false }); return query; },
        range(first, last) { offset = first; end = last; return Promise.resolve(execute()); },
        upsert(records) { operation = 'upsert'; payload = Array.isArray(records) ? records : [records]; return Promise.resolve(execute()); },
        insert(records) { operation = 'insert'; payload = Array.isArray(records) ? records : [records]; return query; },
        update(record) { operation = 'update'; payload = record || {}; return query; },
        delete() { operation = 'delete'; return query; },
        then(resolve, reject) { return Promise.resolve(execute()).then(resolve, reject); }
      };
      return query;
    }

    window.__MSF_E2E_CLOUD__ = database;
    window.__MSF_E2E_RACE_NEXT_DRAFT_WRITE__ = false;
    window.__MSF_E2E_REALTIME__ = {
      channels: realtimeChannels,
      emit(table, event = 'INSERT') {
        realtimeChannels.forEach((record) => {
          record.handlers
            .filter((handler) => handler.event === 'postgres_changes' && handler.filter.table === table && handler.filter.event === event)
            .forEach((handler) => handler.callback({
              eventType: event,
              schema: 'public',
              table,
              new: { user_id: ownerId },
              old: {}
            }));
        });
      }
    };
    window.supabase = {
      createClient() {
        return {
          from(table) { return createQuery(table); },
          channel(name) {
            const record = { name, handlers: [], statusListener: null };
            realtimeChannels.push(record);
            const channel = {
              on(event, filter, callback) {
                record.handlers.push({ event, filter, callback });
                return channel;
              },
              subscribe(callback) {
                record.statusListener = callback;
                if (callback) callback('SUBSCRIBED');
                return channel;
              },
              unsubscribe() {
                if (record.statusListener) record.statusListener('CLOSED');
                return Promise.resolve('ok');
              }
            };
            record.channel = channel;
            return channel;
          },
          removeChannel(channel) { return channel.unsubscribe(); },
          auth: {
            async getSession() { return { data: { session: currentSession }, error: null }; },
            onAuthStateChange(callback) {
              authListener = callback;
              return { data: { subscription: { unsubscribe() { authListener = null; } } } };
            },
            async signInWithPassword({ email }) {
              currentSession = {
                access_token: 'e2e-token',
                refresh_token: 'e2e-refresh',
                token_type: 'bearer',
                expires_in: 3600,
                user: { id: ownerId, email }
              };
              if (authListener) authListener('SIGNED_IN', currentSession);
              return { data: { session: currentSession }, error: null };
            },
            async signOut() {
              currentSession = null;
              if (authListener) authListener('SIGNED_OUT', null);
              return { error: null };
            }
          }
        };
      }
    };
  }, { localState, remoteRows });
}


test('App startup renders Dashboard and binds every workspace navigation item', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await preparePage(page);
  await page.goto('/');

  await expect(page.locator('#pageContent .welcome-row')).toBeVisible();
  await expect(page.locator('.brand-caption span')).toHaveText(['FLOW EVERY CLASS,', 'PASS EVERY TEST']);

  for (const route of ['analytics', 'recommendations', 'subjects', 'planner', 'labmate', 'quizgen', 'settings', 'dashboard']) {
    const nav = page.locator(`.nav-item[data-page="${route}"]`);
    await nav.click();
    await expect(page.locator('#pageContent h1').first()).toBeVisible();
    await expect(page.locator('#pageContent .app-render-error')).toHaveCount(0);
    await expect(nav).toHaveClass(/active/);
  }

  await page.locator('.nav-item[data-page="settings"]').click();
  await expect(page.locator('#exportData')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('Advanced Learning Analytics filters periods and combines topic, weekly, mode, and spaced review metrics', async ({ page }) => {
  const now = Date.now();
  const localState = {
    subjects: [],
    tasks: [],
    questions: [
      { id: '10000000-0000-4000-8000-000000000101', subjectId: '', topic: '__MSF_SET__|analytics-set|Analytics%20Flashcards', prompt: 'Target cell', options: [], answer: 0, explanation: 'Bullseye RBC', createdAt: now - 1000 },
      { id: '10000000-0000-4000-8000-000000000102', subjectId: '', topic: '__MSF_EXAM__|analytics-exam|RBC%20Morphology|MCQ', prompt: 'Which RBC is target cell?', options: ['A','B','C','D'], answer: 1, explanation: '', createdAt: now - 2000 }
    ],
    attempts: [
      {
        id: '10000000-0000-4000-8000-000000000111',
        title: 'Old Hematology Exam · สอบจับเวลา',
        subject: 'Hematology', score: 4, total: 5, percent: 80,
        createdAt: now - 45 * 24 * 60 * 60 * 1000,
        details: [
          { questionId: '10000000-0000-4000-8000-000000000102', topic: 'RBC Morphology', correct: true, answered: true, sessionMeta: { mode: 'timed', elapsedSeconds: 600 } },
          { questionId: '10000000-0000-4000-8000-000000000102', topic: 'RBC Morphology', correct: false, answered: true }
        ]
      },
      {
        id: '10000000-0000-4000-8000-000000000112',
        title: 'Recent Hematology Practice · โหมดฝึก',
        subject: 'Hematology', score: 4, total: 5, percent: 80,
        createdAt: now - 5 * 24 * 60 * 60 * 1000,
        details: [
          { questionId: '10000000-0000-4000-8000-000000000102', topic: 'RBC Morphology', correct: true, answered: true, sessionMeta: { mode: 'practice', elapsedSeconds: 300 } },
          { questionId: '10000000-0000-4000-8000-000000000102', topic: 'RBC Morphology', correct: true, answered: true },
          { questionId: '10000000-0000-4000-8000-000000000102', topic: 'RBC Morphology', correct: false, answered: false }
        ]
      },
      {
        id: '10000000-0000-4000-8000-000000000113',
        title: 'Clinical Chemistry Quiz',
        subject: 'Clinical Chemistry', score: 5, total: 5, percent: 100,
        createdAt: now - 24 * 60 * 60 * 1000,
        details: [
          { questionId: 'q-enzyme-1', topic: 'Enzymes', correct: true, answered: true },
          { questionId: 'q-enzyme-2', topic: 'Enzymes', correct: true, answered: true }
        ]
      }
    ]
  };
  await preparePage(page);
  await page.addInitScript((state) => {
    const seededKey = '__medstudyflow-planner-e2e-seeded';
    if (localStorage.getItem(seededKey) === '1') return;
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(state));
    localStorage.setItem(seededKey, '1');
  }, localState);
  await page.goto('/');
  await page.locator('.nav-item[data-page="analytics"]').click();
  await expect(page.locator('.analytics-range-toolbar')).toBeVisible();
  await expect(page.locator('.analytics-comparison-panel')).toBeVisible();
  await expect(page.locator('.analytics-weekly-chart')).toBeVisible();
  await expect(page.locator('.analytics-mastery-list')).toContainText('RBC Morphology');
  await expect(page.locator('.analytics-mode-list')).toContainText('สอบจับเวลา');
  await expect(page.locator('.analytics-mode-list')).toContainText('โหมดฝึก');
  await expect(page.locator('.analytics-spaced-metrics')).toContainText('ถึงกำหนดแล้ว');

  await page.locator('[data-action="analytics-range"][data-days="30"]').click();
  await expect(page.locator('.analytics-range-switch [data-days="30"]')).toHaveClass(/is-active/);
  await expect(page.locator('.heading-stat strong')).toHaveText('2');
  await expect(page.locator('.analytics-exam-count')).toHaveText('2 ครั้ง');
  await page.locator('[data-action="analytics-range"][data-days="0"]').click();
  await expect(page.locator('.analytics-range-switch [data-days="0"]')).toHaveClass(/is-active/);
  await expect(page.locator('.heading-stat strong')).toHaveText('3');
  await expect(page.locator('.analytics-exam-count')).toHaveText('3 ครั้ง');
});


test('Advanced Exam Analytics separates wrong and unanswered outcomes and surfaces recurring missed questions', async ({ page }) => {
  const now = Date.now();
  const snapshot = (id, topic, prompt) => ({
    id,
    topic,
    prompt,
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    answer: 0,
    explanation: 'Saved exam explanation.'
  });
  const q1 = snapshot('analytics-exam-q1', '__MSF_EXAM__|exam-analytics-1|RBC%20Morphology|MCQ', 'Which RBC has a target appearance?');
  const q2 = snapshot('analytics-exam-q2', '__MSF_EXAM__|exam-analytics-1|RBC%20Morphology|TRUE_FALSE', 'A mature RBC has a nucleus.');
  const q3 = snapshot('analytics-exam-q3', '__MSF_EXAM__|exam-analytics-2|Enzymes|SHORT_ANSWER', 'Which enzyme converts starch to maltose?');
  const localState = {
    subjects: [],
    tasks: [],
    questions: [],
    bookmarks: [],
    attempts: [
      {
        id: 'analytics-exam-attempt-1',
        title: 'Hematology · สอบจับเวลา',
        subject: 'Hematology',
        score: 0, total: 2, percent: 0,
        createdAt: now - 24 * 60 * 60 * 1000,
        details: [
          { questionId: q1.id, topic: 'RBC Morphology', correct: false, answered: true, questionSnapshot: q1, sessionMeta: { mode: 'timed', elapsedSeconds: 600 } },
          { questionId: q2.id, topic: 'RBC Morphology', correct: false, answered: false, questionSnapshot: q2 }
        ]
      },
      {
        id: 'analytics-exam-attempt-2',
        title: 'Hematology · โหมดฝึก',
        subject: 'Hematology',
        score: 1, total: 2, percent: 50,
        createdAt: now - 2 * 24 * 60 * 60 * 1000,
        details: [
          { questionId: q1.id, topic: 'RBC Morphology', correct: false, answered: true, questionSnapshot: q1, sessionMeta: { mode: 'practice', elapsedSeconds: 300 } },
          { questionId: q2.id, topic: 'RBC Morphology', correct: true, answered: true, questionSnapshot: q2 }
        ]
      },
      {
        id: 'analytics-exam-attempt-3',
        title: 'Clinical Chemistry · โหมดฝึก',
        subject: 'Clinical Chemistry',
        score: 1, total: 1, percent: 100,
        createdAt: now - 3 * 24 * 60 * 60 * 1000,
        details: [
          { questionId: q3.id, topic: 'Enzymes', correct: true, answered: true, questionSnapshot: q3, sessionMeta: { mode: 'practice', elapsedSeconds: 240 } }
        ]
      },
      {
        id: 'analytics-exam-attempt-legacy',
        title: 'Legacy quiz',
        subject: 'Hematology',
        score: 8, total: 10, percent: 80,
        createdAt: now - 4 * 24 * 60 * 60 * 1000
      }
    ]
  };
  await preparePage(page);
  await page.addInitScript((state) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(state));
  }, localState);
  await page.goto('/');
  await page.locator('.nav-item[data-page="analytics"]').click();

  const panel = page.locator('.analytics-exam-panel');
  await expect(panel).toContainText('ADVANCED EXAM ANALYTICS');
  await expect(panel.locator('.analytics-exam-count')).toHaveText('4 ครั้ง');
  await expect(panel.locator('.analytics-exam-summary')).toContainText('50%');
  await expect(panel.locator('.analytics-exam-summary')).toContainText('ตอบผิด');
  await expect(panel.locator('.analytics-exam-summary')).toContainText('ไม่ได้ตอบ');
  await expect(panel.locator('.analytics-exam-summary')).toContainText('6.3 นาที');

  const breakdowns = panel.locator('.analytics-exam-grid');
  await expect(breakdowns.nth(0)).toContainText('ปรนัย');
  await expect(breakdowns.nth(0)).toContainText('ถูก / ผิด');
  await expect(breakdowns.nth(0)).toContainText('สอบจับเวลา');
  await expect(breakdowns.nth(0)).toContainText('โหมดฝึก');
  await expect(breakdowns.nth(1)).toContainText('Hematology');
  await expect(breakdowns.nth(1)).toContainText('RBC Morphology');

  await expect(panel.locator('.analytics-frequent-miss-row')).toHaveCount(1);
  await expect(panel.locator('.analytics-frequent-miss-row').first()).toContainText('Which RBC has a target appearance?');
  await expect(panel.locator('.analytics-frequent-miss-row').first()).toContainText('ผิด 2 / 2 ครั้ง');
  await expect(panel).toContainText('มีอีก 1 ครั้งที่บันทึกเฉพาะคะแนน');
});

test('Study Planner opens its monthly calendar view', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await expect(page.locator('#pageContent .welcome-row')).toBeVisible();
  await page.locator('.nav-item[data-page="planner"]').click();
  await expect(page.locator('#taskForm')).toBeVisible();
  await page.locator('[data-action="planner-view"][data-view="calendar"]').click();
  await expect(page.locator('.study-calendar-panel')).toBeVisible();
  await expect(page.locator('.study-calendar-days')).toBeVisible();
});

test('Flashcards can be created, reviewed, and are retained after reload', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  await page.locator('#studySetTitle').fill('E2E RBC Flashcards');
  await page.locator('#studySetRawText').fill('Spherocyte\tRound RBC without central pallor');
  await page.locator('#studySetImportForm button[type="submit"]').click();
  await expect(page.locator('.study-draft-panel')).toContainText('1 บัตร');
  await page.locator('[data-action="study-set-save"]').click();

  const flashcard = page.locator('.quizgen-flashcard-card').filter({ hasText: 'E2E RBC Flashcards' });
  await expect(flashcard).toBeVisible();
  await flashcard.locator('[data-action="study-set-start"]').click();
  await expect(page.locator('.study-flashcard')).toContainText('Spherocyte');
  await expect(page.locator('.study-flashcard-toolbar .study-flashcard-tool-button')).toHaveCount(5);
  await page.locator('[data-action="study-test-mode-enter"]').click();
  await expect(page.locator('.study-flashcard-toolbar')).toHaveCount(0);
  await expect(page.locator('.study-flashcard-navigation')).toHaveCount(0);
  await expect(page.locator('#sidebar')).toBeHidden();
  await page.locator('.study-flashcard').click();
  await expect(page.locator('.study-flashcard')).toContainText('Round RBC without central pallor');
  await page.locator('[data-action="study-card-rate"][data-rating="good"]').click();
  await expect(page.locator('.study-result-panel')).toBeVisible();
  await page.locator('[data-action="study-session-exit"]').click();

  await page.reload();
  await openQuizGen(page);
  await expect(page.locator('.quizgen-flashcard-card')).toContainText('E2E RBC Flashcards');
});


test('Spaced Repetition schedules reviewed cards and persists the next due date', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  await page.locator('#studySetTitle').fill('E2E Spaced Review');
  await page.locator('#studySetImportForm select[name="delimiter"]').selectOption('pipe');
  await page.locator('#studySetRawText').fill('Target cell|RBC with a central bullseye appearance');
  await page.locator('#studySetImportForm button[type="submit"]').click();
  await expect(page.locator('.study-draft-panel')).toContainText('1 บัตร');
  await page.locator('[data-action="study-set-save"]').click();

  await page.locator('[data-action="quizgen-view"][data-view="review"]').click();
  await expect(page.locator('.spaced-summary-card.is-due strong')).toHaveText('1');
  const dueSet = page.locator('.spaced-review-row').filter({ hasText: 'E2E Spaced Review' });
  await dueSet.locator('[data-action="study-set-start"]').click();
  await expect(page.locator('.study-flashcard')).toContainText('Target cell');

  await expect(page.locator('.page-heading')).not.toContainText('พลิกบัตร แล้วให้คะแนนความมั่นใจเพื่อกำหนดเวลาทบทวนครั้งถัดไป');
  await expect(page.locator('.study-session-progress')).toHaveCount(0);
  await expect(page.locator('.spaced-current-state')).toHaveCount(0);
  await expect(page.locator('.study-flashcard')).not.toContainText('คำถาม / คำศัพท์');
  await expect(page.locator('.study-card-bookmark-row')).toHaveCount(0);
  await expect(page.locator('.spaced-rating-actions')).toHaveCount(0);
  await expect(page.locator('.study-flashcard-navigation')).toContainText('1/1');
  await expect(page.locator('[data-action="study-card-prev"]')).toBeDisabled();
  await expect(page.locator('[data-action="study-card-next"]')).toBeDisabled();
  await expect(page.locator('.study-flashcard-toolbar .study-flashcard-tool-button')).toHaveCount(5);

  const bookmark = page.locator('.study-flashcard-bookmark');
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await expect(bookmark).toHaveClass(/is-active/);
  await expect(bookmark.locator('svg path')).toHaveAttribute('fill', 'currentColor');
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await expect(bookmark).not.toHaveClass(/is-active/);
  await expect(bookmark.locator('svg path')).toHaveAttribute('fill', 'none');

  const captureGeneralLayout = () => page.evaluate(() => {
    const rect = (selector) => {
      const item = document.querySelector(selector);
      const box = item.getBoundingClientRect();
      return { left: box.left, top: box.top, width: box.width, height: box.height };
    };
    const card = rect('.study-flashcard-wrap');
    const toolbar = rect('.study-flashcard-toolbar');
    const navigation = rect('.study-flashcard-navigation');
    const question = rect('.study-flashcard strong');
    return {
      cardCenter: card.left + card.width / 2,
      toolbarCenter: toolbar.left + toolbar.width / 2,
      navigationCenter: navigation.left + navigation.width / 2,
      questionCenter: question.left + question.width / 2,
      cardWidth: card.width,
      toolbarWidth: toolbar.width,
      progressCount: document.querySelectorAll('.study-session-progress').length,
      stateCount: document.querySelectorAll('.spaced-current-state').length,
      toolCount: document.querySelectorAll('.study-flashcard-toolbar .study-flashcard-tool-button').length,
      bookmarkInToolbar: Boolean(document.querySelector('.study-flashcard-toolbar .study-flashcard-bookmark')),
      toolRects: [...document.querySelectorAll('.study-flashcard-toolbar .study-flashcard-tool-button')].map((button) => {
        const box = button.getBoundingClientRect();
        return { left: box.left, top: box.top, width: box.width, height: box.height };
      }),
      tooltips: [...document.querySelectorAll('.study-flashcard-toolbar .study-flashcard-tool-button')].map((button) => button.dataset.tooltip),
      toolTitles: [...document.querySelectorAll('.study-flashcard-toolbar .study-flashcard-tool-button')].map((button) => button.title)
    };
  });

  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') {
      await page.locator('#themeToggle').click();
      await expect(page.locator('html')).toHaveClass(/dark/);
    } else {
      await expect(page.locator('html')).not.toHaveClass(/dark/);
    }
    const layout = await captureGeneralLayout();
    expect(Math.abs(layout.toolbarCenter - layout.cardCenter)).toBeLessThanOrEqual(1);
    expect(Math.abs(layout.navigationCenter - layout.cardCenter)).toBeLessThanOrEqual(1);
    expect(Math.abs(layout.questionCenter - layout.cardCenter)).toBeLessThanOrEqual(1);
    expect(layout.toolbarWidth).toBeCloseTo(Math.min(layout.cardWidth, 720), 0);
    expect(layout.progressCount).toBe(0);
    expect(layout.stateCount).toBe(0);
    expect(layout.toolCount).toBe(5);
    expect(layout.bookmarkInToolbar).toBe(true);
    expect(Math.max(...layout.toolRects.map((box) => box.top)) - Math.min(...layout.toolRects.map((box) => box.top))).toBeLessThan(1);
    expect(new Set(layout.toolRects.map((box) => Math.round(box.width))).size).toBe(1);
    expect(new Set(layout.toolRects.map((box) => Math.round(box.height))).size).toBe(1);
    const toolGaps = layout.toolRects.slice(1).map((box, index) => box.left - (layout.toolRects[index].left + layout.toolRects[index].width));
    expect(Math.max(...toolGaps) - Math.min(...toolGaps)).toBeLessThan(1);
    expect(layout.tooltips).toEqual(['Bookmark', 'Auto-play', 'Shuffle', 'Reset', 'Test Mode']);
    expect(layout.toolTitles).toEqual(['Bookmark', 'Auto-play', 'Shuffle', 'Reset', 'Test Mode']);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileToolbar = await page.evaluate(() => ({
    display: getComputedStyle(document.querySelector('.study-flashcard-toolbar')).display,
    count: document.querySelectorAll('.study-flashcard-toolbar .study-flashcard-tool-button').length,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }));
  expect(mobileToolbar.display).toBe('flex');
  expect(mobileToolbar.count).toBe(5);
  expect(mobileToolbar.overflow).toBe(false);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('light'));
  await expect(page.locator('html')).not.toHaveClass(/dark/);

  await page.locator('[data-action="study-test-mode-enter"]').click();
  await expect(page.locator('body')).toHaveClass(/study-test-focus-mode/);
  await expect(page.locator('#sidebar')).toBeHidden();
  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.locator('.study-flashcard-navigation')).toHaveCount(0);
  await expect(page.locator('.study-flashcard-toolbar')).toHaveCount(0);
  await expect(page.locator('.spaced-rating-actions')).toBeVisible();
  await expect(page.locator('.spaced-rating-button')).toHaveCount(4);
  await expect(page.locator('.spaced-rating-button').first()).toBeDisabled();

  await page.locator('[data-action="study-test-menu-toggle"]').click();
  await expect(page.locator('#studyTestSessionMenu')).toBeVisible();
  await expect(page.locator('#studyTestSessionMenu [role="menuitem"]')).toHaveCount(3);
  await expect(page.locator('#studyTestSessionMenu')).not.toContainText('ออกจากชุดทบทวน');
  await page.locator('[data-action="study-test-theme-toggle"]').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('#studyTestSessionMenu')).toBeVisible();
  await page.locator('[data-action="study-test-fullscreen-toggle"]').click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await page.locator('[data-action="study-test-menu-toggle"]').click();
  await page.locator('[data-action="study-test-return-general"]').click();
  await expect.poll(() => page.evaluate(() => !document.fullscreenElement)).toBe(true);
  await expect(page.locator('body')).not.toHaveClass(/study-test-focus-mode/);
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(page.locator('.study-flashcard-toolbar')).toHaveCount(1);
  await page.locator('[data-action="study-test-mode-enter"]').click();
  await page.locator('.study-flashcard').click();
  await expect(page.locator('[data-action="study-card-rate"][data-rating="good"]')).toBeEnabled();
  await page.locator('[data-action="study-card-rate"][data-rating="good"]').click();
  await expect(page.locator('.study-result-panel')).toContainText('ทบทวนแล้ว 1 ใบ');
  await page.locator('[data-action="study-session-exit"]').click();

  await page.locator('[data-action="quizgen-view"][data-view="review"]').click();
  await expect(page.locator('.spaced-summary-card.is-due strong')).toHaveText('0');
  await expect(page.locator('.spaced-upcoming-row')).toContainText('E2E Spaced Review');

  await page.reload();
  await openQuizGen(page);
  await page.locator('[data-action="quizgen-view"][data-view="review"]').click();
  await expect(page.locator('.spaced-summary-card.is-due strong')).toHaveText('0');
  await expect(page.locator('.spaced-upcoming-row')).toContainText('E2E Spaced Review');

  await page.locator('.quizgen-section-tabs [data-action="quizgen-view"][data-view="library"]').click();
  const savedSet = page.locator('.quizgen-flashcard-card').filter({ hasText: 'E2E Spaced Review' });
  await savedSet.locator('[data-action="quizgen-card-menu"]').click();
  await savedSet.locator('[data-action="quizgen-card-edit"]').click();
  await page.locator('[data-action="study-set-save"]').click();
  await page.locator('[data-action="quizgen-view"][data-view="review"]').click();
  await expect(page.locator('.spaced-summary-card.is-due strong')).toHaveText('0');
  await expect(page.locator('.spaced-upcoming-row')).toContainText('E2E Spaced Review');

  // Starting a fully scheduled set shows the no-due page: its heading text
  // stays visible, but the outer heading shell has no surface of its own.
  await page.locator('.quizgen-section-tabs [data-action="quizgen-view"][data-view="library"]').click();
  const fullyScheduledSet = page.locator('.quizgen-flashcard-card').filter({ hasText: 'E2E Spaced Review' });
  await fullyScheduledSet.locator('[data-action="study-set-start"]').click();
  await expect(page.locator('.spaced-no-due')).toBeVisible();
  await expect(page.locator('.spaced-no-due .eyebrow')).toHaveText('SPACED REPETITION');
  await expect(page.locator('.spaced-no-due h1')).toHaveText('E2E Spaced Review');
  await expect(page.locator('.spaced-no-due .muted')).toHaveText('ไม่มีบัตรที่ถึงกำหนดทบทวนในขณะนี้');
  await expect(page.locator('.spaced-empty')).toBeVisible();
  const noDueShell = await page.locator('.spaced-no-due').evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      background: style.backgroundColor,
      borderTopWidth: style.borderTopWidth,
      borderTopStyle: style.borderTopStyle,
      boxShadow: style.boxShadow
    };
  });
  expect(noDueShell.background).toBe('rgba(0, 0, 0, 0)');
  expect(noDueShell.borderTopWidth).toBe('0px');
  expect(noDueShell.boxShadow).toBe('none');
  await expect(page.locator('.spaced-empty h2')).toHaveText('ทบทวนครบแล้ว');
});


test('Spaced Flashcards card navigation and icon bookmark stay on the card', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  await page.locator('#studySetTitle').fill('E2E Spaced Navigation');
  await page.locator('#studySetImportForm select[name="delimiter"]').selectOption('pipe');
  await page.locator('#studySetRawText').fill('Target cell|RBC with a central bullseye appearance\nNeutrophil|WBC with a multilobed nucleus');
  await page.locator('#studySetImportForm button[type="submit"]').click();
  await expect(page.locator('.study-draft-panel')).toContainText('2 บัตร');
  await page.locator('[data-action="study-set-save"]').click();

  await page.locator('[data-action="quizgen-view"][data-view="review"]').click();
  await expect(page.locator('.spaced-summary-card.is-due strong')).toHaveText('2');
  const dueSet = page.locator('.spaced-review-row').filter({ hasText: 'E2E Spaced Navigation' });
  await dueSet.locator('[data-action="study-set-start"]').click();

  const navigation = page.locator('.study-flashcard-navigation');
  await expect(navigation).toContainText('1/2');
  const initialCardSizing = await page.evaluate(() => ({
    maxWidth: getComputedStyle(document.querySelector('.study-flashcard-wrap')).maxWidth,
    minHeight: getComputedStyle(document.querySelector('.study-flashcard')).minHeight
  }));
  expect(initialCardSizing.maxWidth).toBe('1080px');
  expect(initialCardSizing.minHeight).toBe('465px');
  const generalCentering = await page.evaluate(() => {
    const stage = document.querySelector('.study-flashcard-stage').getBoundingClientRect();
    const card = document.querySelector('.study-flashcard-wrap').getBoundingClientRect();
    return {
      cardCenterX: card.left + card.width / 2,
      contentCenterX: document.querySelector('.page-content').getBoundingClientRect().left +
        document.querySelector('.page-content').getBoundingClientRect().width / 2,
      stageCenterY: stage.top + stage.height / 2,
      viewportCenterY: window.innerHeight / 2
    };
  });
  expect(Math.abs(generalCentering.cardCenterX - generalCentering.contentCenterX)).toBeLessThanOrEqual(1);
  expect(Math.abs(generalCentering.stageCenterY - generalCentering.viewportCenterY)).toBeLessThan(70);
  await expect(navigation.locator('[data-action="study-card-prev"]')).toBeDisabled();
  await expect(navigation.locator('[data-action="study-card-next"]')).toBeEnabled();

  await page.locator('[data-action="study-card-next"]').click();
  await expect(navigation).toContainText('2/2');
  const secondCardBeforeShuffle = (await page.locator('.study-flashcard strong').textContent()).trim();
  await page.locator('[data-action="study-card-shuffle"]').click();
  await expect(navigation).toContainText('2/2');
  await expect(page.locator('.study-flashcard strong')).not.toHaveText(secondCardBeforeShuffle);
  const reorderedCardBeforeSecondShuffle = (await page.locator('.study-flashcard strong').textContent()).trim();
  await page.locator('[data-action="study-card-shuffle"]').click();
  await expect(navigation).toContainText('2/2');
  await expect(page.locator('.study-flashcard strong')).not.toHaveText(reorderedCardBeforeSecondShuffle);

  await page.locator('[data-action="study-card-reset"]').click();
  await expect(navigation).toContainText('1/2');
  await page.locator('[data-action="study-card-next"]').click();
  await expect(navigation).toContainText('2/2');
  await page.locator('[data-action="study-card-prev"]').click();
  await expect(navigation).toContainText('1/2');

  const bookmark = page.locator('.study-flashcard-bookmark');
  await expect(bookmark.locator('svg path')).toHaveAttribute('fill', 'none');
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await expect(bookmark.locator('svg path')).toHaveAttribute('fill', 'currentColor');
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await expect(bookmark.locator('svg path')).toHaveAttribute('fill', 'none');

  await page.locator('[data-action="study-test-mode-enter"]').click();
  await expect(page.locator('#sidebar')).toBeHidden();
  await expect(page.locator('.study-test-progress')).toHaveText('1/2');
  await expect(page.locator('.study-test-progress-label')).toHaveCSS('text-align', 'center');
  await expect(page.locator('.study-test-progress [role="progressbar"]')).toHaveAttribute('aria-valuenow', '1');
  const testCentering = await page.evaluate(() => {
    const stage = document.querySelector('.study-flashcard-stage').getBoundingClientRect();
    const card = document.querySelector('.study-flashcard-wrap').getBoundingClientRect();
    const progress = document.querySelector('.study-test-progress').getBoundingClientRect();
    return {
      cardCenterX: card.left + card.width / 2,
      contentCenterX: document.querySelector('.page-content').getBoundingClientRect().left +
        document.querySelector('.page-content').getBoundingClientRect().width / 2,
      stageCenterY: stage.top + stage.height / 2,
      viewportCenterY: window.innerHeight / 2,
      progressBottom: progress.bottom,
      cardTop: card.top
    };
  });
  expect(Math.abs(testCentering.cardCenterX - testCentering.contentCenterX)).toBeLessThanOrEqual(1);
  expect(Math.abs(testCentering.stageCenterY - testCentering.viewportCenterY)).toBeLessThan(70);
  expect(testCentering.progressBottom).toBeLessThan(testCentering.cardTop);
  await expect(page.locator('.study-flashcard-navigation')).toHaveCount(0);
  await expect(page.locator('.study-flashcard-toolbar')).toHaveCount(0);
  await expect(page.locator('[data-action="study-test-menu-toggle"]')).toBeVisible();
  await page.locator('[data-action="study-test-menu-toggle"]').click();
  await page.locator('[data-action="study-test-return-general"]').click();
  await expect(page.locator('.study-flashcard-navigation')).toBeVisible();
  await expect(page.locator('.study-test-progress')).toHaveCount(0);

  // Dark Mode rating fills must remain dark and distinct after revealing the answer.
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await page.locator('[data-action="study-test-mode-enter"]').click();
  await page.locator('.study-flashcard').click();
  await expect(page.locator('.study-flashcard')).toContainText('RBC with a central bullseye appearance');
  const darkRatingColors = await page.locator('.spaced-rating-button').evaluateAll((buttons) =>
    buttons.map((button) => getComputedStyle(button).backgroundColor)
  );
  expect(darkRatingColors).toEqual([
    'rgb(59, 38, 53)',
    'rgb(61, 51, 37)',
    'rgb(32, 58, 52)',
    'rgb(38, 55, 82)'
  ]);
  const darkRatingTextColors = await page.locator('.spaced-rating-button').evaluateAll((buttons) =>
    buttons.map((button) => getComputedStyle(button).color)
  );
  expect(new Set(darkRatingTextColors).size).toBe(4);
});


test('General and Test Flashcard modes keep independent card positions', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  await page.locator('#studySetTitle').fill('E2E Independent Flashcard Cursors');
  await page.locator('#studySetImportForm select[name="delimiter"]').selectOption('pipe');
  await page.locator('#studySetRawText').fill([
    'Card One|Answer One',
    'Card Two|Answer Two',
    'Card Three|Answer Three',
    'Card Four|Answer Four',
    'Card Five|Answer Five',
    'Card Six|Answer Six'
  ].join('\\n'));
  await page.locator('#studySetImportForm button[type="submit"]').click();
  await expect(page.locator('.study-draft-panel')).toContainText('6 บัตร');
  await page.locator('[data-action="study-set-save"]').click();

  const flashcardSet = page.locator('.quizgen-flashcard-card').filter({ hasText: 'E2E Independent Flashcard Cursors' });
  await flashcardSet.locator('[data-action="study-set-start"]').click();
  const generalNavigation = page.locator('.study-flashcard-navigation');
  await expect(generalNavigation).toContainText('1/6');

  for (let step = 0; step < 4; step += 1) {
    await page.locator('[data-action="study-card-next"]').click();
  }
  await expect(generalNavigation).toContainText('5/6');
  const generalCardFive = (await page.locator('.study-flashcard strong').innerText()).trim();

  // Test Mode has an independent cursor and starts at its own first card.
  await page.locator('[data-action="study-test-mode-enter"]').click();
  await expect(page.locator('.study-test-progress')).toHaveText('1/6');
  await expect(page.locator('.study-flashcard strong')).not.toHaveText(generalCardFive);

  // Progress Test Mode to card 2 without changing General Mode's saved position.
  await page.locator('.study-flashcard').click();
  await page.locator('[data-action="study-card-rate"][data-rating="good"]').click();
  await expect(page.locator('.study-test-progress')).toHaveText('2/6');
  const testCardTwo = (await page.locator('.study-flashcard strong').innerText()).trim();

  await page.locator('[data-action="study-test-menu-toggle"]').click();
  await page.locator('[data-action="study-test-return-general"]').click();
  await expect(generalNavigation).toContainText('5/6');
  await expect(page.locator('.study-flashcard strong')).toHaveText(generalCardFive);

  // Re-entering Test Mode restores its own card 2, not General Mode's card 5.
  await page.locator('[data-action="study-test-mode-enter"]').click();
  await expect(page.locator('.study-test-progress')).toHaveText('2/6');
  await expect(page.locator('.study-flashcard strong')).toHaveText(testCardTwo);

  // Switching back again still restores General Mode's independent card 5.
  await page.locator('[data-action="study-test-menu-toggle"]').click();
  await page.locator('[data-action="study-test-return-general"]').click();
  await expect(generalNavigation).toContainText('5/6');
  await expect(page.locator('.study-flashcard strong')).toHaveText(generalCardFive);
});


test('Spaced Flashcard Auto-play alternates question and answer every five seconds', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.install();
  await page.goto('/');
  await openQuizGen(page);
  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  await page.locator('#studySetTitle').fill('E2E Auto Play');
  await page.locator('#studySetImportForm select[name="delimiter"]').selectOption('pipe');
  await page.locator('#studySetRawText').fill('Target cell|RBC with a central bullseye appearance\nNeutrophil|WBC with a multilobed nucleus');
  await page.locator('#studySetImportForm button[type="submit"]').click();
  await page.locator('[data-action="study-set-save"]').click();
  await page.locator('[data-action="quizgen-view"][data-view="review"]').click();
  const dueSet = page.locator('.spaced-review-row').filter({ hasText: 'E2E Auto Play' });
  await dueSet.locator('[data-action="study-set-start"]').click();

  const autoPlay = page.locator('[data-action="study-auto-play-toggle"]');
  await expect(autoPlay).toHaveAttribute('aria-pressed', 'false');
  await autoPlay.click();
  await expect(autoPlay).toHaveAttribute('aria-pressed', 'true');
  await page.clock.fastForward(5000);
  await expect(page.locator('.study-flashcard')).toContainText('RBC with a central bullseye appearance');
  await page.clock.fastForward(5000);
  await expect(page.locator('.study-flashcard-navigation')).toContainText('2/2');
  await expect(page.locator('.study-flashcard')).toContainText('Neutrophil');
  await autoPlay.click();
  await expect(page.locator('[data-action="study-auto-play-toggle"]')).toHaveAttribute('aria-pressed', 'false');
});


test('typed exam submission is saved and reviewable from Exam History after reload', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-exam"]').click();
  await page.locator('#examSetImportForm input[name="title"]').fill('E2E WBC Exam');
  await page.locator('#examSetImportForm textarea[name="rawText"]').fill(
    '[MCQ]\nQUESTION: Which cell produces antibodies?\nA: Neutrophil\nB: Plasma cell\nC: Basophil\nD: Eosinophil\nANSWER: B\nEXPLANATION: Plasma cells produce antibodies.'
  );
  await page.locator('#examSetImportForm button[type="submit"]').click();
  await expect(page.locator('.exam-draft-panel')).toContainText('1 ข้อ');
  await page.locator('[data-action="exam-set-save"]').click();

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'E2E WBC Exam' });
  await expect(examCard).toBeVisible();
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await page.locator('#examQuestionAnswerForm button[type="submit"]').click();
  await expect(page.locator('.study-answer-feedback')).toContainText('ตอบถูกต้อง');
  await page.locator('[data-action="exam-session-submit"]').click();
  await expect(page.locator('.exam-result-summary')).toBeVisible();
  await expect(page.locator('.study-result-panel')).toContainText('100%');
  await page.locator('[data-action="exam-session-review-toggle"]').click();
  await expect(page.locator('.exam-result-review')).toContainText('Which cell produces antibodies?');
  await exitExamSession(page);

  await page.locator('[data-action="quizgen-view"][data-view="history"]').click();
  await expect(page.locator('.exam-history-row')).toContainText('E2E WBC Exam');
  await page.locator('.exam-history-row').click();
  await expect(page.locator('.study-result-panel')).toContainText('100%');
  await page.locator('[data-action="exam-history-review-toggle"]').click();
  await expect(page.locator('.exam-result-review')).toContainText('Plasma cells produce antibodies.');

  await page.reload();
  await openQuizGen(page);
  await page.locator('[data-action="quizgen-view"][data-view="history"]').click();
  await expect(page.locator('.exam-history-row')).toContainText('E2E WBC Exam');
});


test('Cloud autosync preserves an active Flashcard review and syncs its schedule', async ({ page }) => {
  const localState = {
    subjects: [],
    tasks: [],
    questions: [{
      id: '10000000-0000-4000-8000-000000000021',
      subjectId: '',
      topic: '__MSF_SET__|spaced-cloud-set|Spaced%20Cloud%20Review',
      prompt: 'What does a target cell look like?',
      options: [],
      answer: 0,
      explanation: 'A red cell with a central bullseye appearance.',
      createdAt: 1795000000000
    }],
    attempts: []
  };
  await installMockSupabase(page, { localState });
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect(page.locator('#cloudStatusLine')).toContainText('ซิงก์ล่าสุด');
  await page.locator('#cloudClose').click();

  await openQuizGen(page);
  const card = page.locator('.quizgen-flashcard-card').filter({ hasText: 'Spaced Cloud Review' });
  await card.locator('[data-action="study-set-start"]').click();
  await page.locator('[data-action="study-test-mode-enter"]').click();
  await page.locator('.study-flashcard').click();
  await page.locator('[data-action="study-card-rate"][data-rating="good"]').click();
  await expect(page.locator('.study-result-panel')).toBeVisible();

  await page.waitForTimeout(1400);
  await expect(page.locator('.study-result-panel')).toBeVisible();
  const records = await page.evaluate(() => ({
    local: JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}').questions || [],
    cloud: window.__MSF_E2E_CLOUD__.questions
  }));
  const localCard = records.local.find((item) => item.prompt === 'What does a target cell look like?');
  const cloudCard = records.cloud.find((item) => item.prompt === 'What does a target cell look like?');
  expect(localCard.options.some((item) => item && item.__msfSpacedRepetitionV1 === 1)).toBeTruthy();
  expect(cloudCard.options.some((item) => item && item.__msfSpacedRepetitionV1 === 1)).toBeTruthy();
});

test('Cloud Realtime refreshes remote changes and retries offline edits without overwriting either device', async ({ page }) => {
  await installMockSupabase(page, { localState: { subjects: [], tasks: [], questions: [], attempts: [], bookmarks: [] } });
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect(page.locator('#cloudStatusLine')).toContainText('รับการเพิ่ม/แก้ไข และตรวจรายการลบทุก 30 วินาที');

  await page.evaluate(() => {
    window.__MSF_PAGE_NODE_BEFORE_NOOP_SYNC__ = document.querySelector('#pageContent').firstElementChild;
    window.__MSF_E2E_REALTIME__.emit('tasks');
  });
  await page.waitForTimeout(1100);
  expect(await page.evaluate(() => window.__MSF_PAGE_NODE_BEFORE_NOOP_SYNC__ === document.querySelector('#pageContent').firstElementChild)).toBeTruthy();

  const filters = await page.evaluate(() => window.__MSF_E2E_REALTIME__.channels
    .flatMap((channel) => channel.handlers.map((handler) => handler.filter)));
  expect(filters).toHaveLength(12);
  expect(filters.every((filter) => filter.schema === 'public' && ['INSERT', 'UPDATE'].includes(filter.event))).toBeTruthy();
  expect(new Set(filters.map((filter) => filter.table + ':' + filter.event)).size).toBe(12);
  expect(filters.every((filter) => filter.filter === 'user_id=eq.20000000-0000-4000-8000-000000000002')).toBeTruthy();

  const localTask = {
    id: '30000000-0000-4000-8000-000000000001',
    subjectId: '',
    title: 'Offline task from this device',
    due: '2026-12-05',
    kind: 'อ่านหนังสือ',
    notes: 'Must be kept while offline.',
    done: false,
    createdAt: Date.now()
  };
  const remoteTask = {
    id: '30000000-0000-4000-8000-000000000002',
    user_id: '20000000-0000-4000-8000-000000000002',
    subject_id: null,
    title: 'Remote task from another device',
    due: '2026-12-06',
    kind: 'งานที่ได้รับมอบหมาย',
    notes: 'Arrived via Realtime signal.',
    done: false,
    created_at: new Date().toISOString()
  };

  await page.evaluate((task) => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    window.dispatchEvent(new Event('offline'));
    const bridge = window.MedStudyFlowBridge;
    const state = bridge.getState();
    state.tasks.push(task);
    bridge.replaceState(state);
    bridge.onLocalStateChanged();
  }, localTask);
  await expect.poll(() => page.evaluate(() =>
    localStorage.getItem('medstudyflow-cloud-sync-pending-20000000-0000-4000-8000-000000000002')
  )).toBe('1');

  await page.evaluate((task) => {
    window.__MSF_E2E_CLOUD__.tasks.push(task);
    window.__MSF_E2E_REALTIME__.emit('tasks');
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    window.dispatchEvent(new Event('online'));
  }, remoteTask);

  await expect.poll(async () => page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}');
    return (state.tasks || []).map((task) => task.title).sort();
  })).toEqual(['Offline task from this device', 'Remote task from another device']);

  await expect.poll(() => page.evaluate(() =>
    localStorage.getItem('medstudyflow-cloud-sync-pending-20000000-0000-4000-8000-000000000002')
  )).toBe(null);

  const cloudTitles = await page.evaluate(() => window.__MSF_E2E_CLOUD__.tasks.map((task) => task.title).sort());
  expect(cloudTitles).toEqual(['Offline task from this device', 'Remote task from another device']);

  // DELETE notifications are intentionally not subscribed to: focus refresh must detect
  // removals without relying on an event for which Supabase does not apply RLS.
  await page.evaluate(() => {
    window.__MSF_E2E_CLOUD__.tasks = window.__MSF_E2E_CLOUD__.tasks
      .filter((task) => task.title !== 'Remote task from another device');
    window.dispatchEvent(new Event('focus'));
  });
  await expect.poll(async () => page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}');
    return (state.tasks || []).map((task) => task.title);
  })).toEqual(['Offline task from this device']);
});

test('Cloud Sync uploads existing local Flashcards and exam history with matching account ownership', async ({ page }) => {
  const localState = {
    subjects: [],
    tasks: [],
    questions: [
      {
        id: '10000000-0000-4000-8000-000000000001',
        subjectId: '',
        topic: '__MSF_SET__|e2e-set|E2E%20Flashcards',
        prompt: 'What is a reticulocyte?',
        options: [],
        answer: 0,
        explanation: 'An immature red cell.',
        createdAt: 1795000000000
      },
      {
        id: '10000000-0000-4000-8000-000000000003',
        subjectId: '',
        topic: '__MSF_EXAM__|e2e-exam|E2E%20Exam|MCQ',
        prompt: 'Which cell produces antibodies?',
        options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
        answer: 1,
        explanation: 'Plasma cells produce antibodies.',
        createdAt: 1795000000001
      }
    ],
    attempts: [{
      id: '10000000-0000-4000-8000-000000000002',
      title: 'E2E Exam History',
      subject: 'Hematology',
      score: 1,
      total: 1,
      percent: 100,
      createdAt: 1795000000002,
      details: [{ questionSnapshot: { prompt: 'Which cell produces antibodies?' }, selected: 1, correct: true, answered: true, sessionMeta: { mode: 'timed', elapsedSeconds: 30 } }]
    }]
  };
  await installMockSupabase(page, { localState });
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect(page.locator('#cloudDiagnostics')).toBeVisible();
  await expect(page.locator('#cloudStatusLine')).toContainText('ซิงก์ล่าสุด');
  await page.locator('#cloudInspectData').click();

  const questionRow = page.locator('.cloud-diagnostics-table tbody tr').filter({ hasText: 'บัตร/ข้อสอบ' });
  const attemptRow = page.locator('.cloud-diagnostics-table tbody tr').filter({ hasText: 'ผลสอบ' });
  await expect(questionRow).toContainText('2');
  await expect(attemptRow).toContainText('1');
  const cloudRows = await page.evaluate(() => window.__MSF_E2E_CLOUD__);
  expect(cloudRows.questions).toHaveLength(2);
  expect(cloudRows.attempts).toHaveLength(1);
  expect(cloudRows.questions.every((row) => row.user_id === '20000000-0000-4000-8000-000000000002')).toBeTruthy();
});

test('a fresh device loads Flashcards and exam history from Cloud after sign-in', async ({ page }) => {
  const remoteRows = {
    subjects: [],
    tasks: [],
    questions: [{
      id: '10000000-0000-4000-8000-000000000011',
      user_id: '20000000-0000-4000-8000-000000000002',
      created_at: '2026-11-29T06:00:00.000Z',
      subject_id: null,
      topic: '__MSF_SET__|remote-set|Cloud%20Flashcards',
      prompt: 'Target cell',
      options: [],
      answer: 0,
      explanation: 'A cell with a bullseye appearance.'
    }],
    attempts: [{
      id: '10000000-0000-4000-8000-000000000012',
      user_id: '20000000-0000-4000-8000-000000000002',
      created_at: '2026-11-29T06:05:00.000Z',
      title: 'Cloud exam history',
      subject: 'Hematology',
      score: 1,
      total: 1,
      percent: 100,
      details: JSON.stringify([{ questionSnapshot: { prompt: 'Cloud question' }, selected: 0, correct: true, answered: true, sessionMeta: { mode: 'practice', elapsedSeconds: 12 } }])
    }],
    bookmarks: [{
      id: '10000000-0000-4000-8000-000000000011',
      user_id: '20000000-0000-4000-8000-000000000002',
      created_at: '2026-11-29T06:10:00.000Z',
      updated_at: '2026-11-29T06:10:00.000Z',
      is_bookmarked: true,
      marked_for_review: true
    }]
  };
  await installMockSupabase(page, { remoteRows });
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect(page.locator('#cloudStatusLine')).toContainText('อ่านข้อมูลได้');
  await page.locator('#cloudClose').click();
  await openQuizGen(page);
  await expect(page.locator('.quizgen-flashcard-card')).toContainText('Cloud Flashcards');
  await page.locator('[data-action="quizgen-view"][data-view="history"]').click();
  await expect(page.locator('.exam-history-row')).toContainText('Cloud exam history');
  await page.locator('[data-action="quizgen-view"][data-view="saved"]').click();
  const cloudSavedItem = page.locator('.saved-question-card').filter({ hasText: 'Target cell' });
  await expect(cloudSavedItem).toContainText('Bookmark');
  await expect(cloudSavedItem).toContainText('ต้องทบทวน');
});

test('exiting an unfinished Practice Exam returns to QuizGen library and keeps the draft resumable', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-exam"]').click();
  await page.locator('#examSetImportForm input[name="title"]').fill('E2E Practice Exit');
  await page.locator('#examSetImportForm textarea[name="rawText"]').fill(
    '[MCQ]\nQUESTION: Which cell produces antibodies?\nA: Neutrophil\nB: Plasma cell\nC: Basophil\nD: Eosinophil\nANSWER: B\nEXPLANATION: Plasma cells produce antibodies.'
  );
  await page.locator('#examSetImportForm button[type="submit"]').click();
  await expect(page.locator('.exam-draft-panel')).toContainText('1 ข้อ');
  await page.locator('[data-action="exam-set-save"]').click();

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'E2E Practice Exit' });
  await expect(examCard).toBeVisible();
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await expect(page.locator('#examQuestionAnswerForm')).toBeVisible();
  const stopwatch = page.locator('#practiceElapsedClock');
  await expect(stopwatch).toBeVisible();
  await expect(stopwatch).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  const stopwatchAppearance = await page.evaluate(() => {
    const clock = document.querySelector('#practiceElapsedClock');
    const properties = [
      'display', 'alignItems', 'justifyContent', 'minWidth', 'padding',
      'borderTopWidth', 'borderTopStyle', 'borderTopColor', 'borderRadius',
      'backgroundColor', 'boxShadow', 'color', 'fontFamily', 'fontSize',
      'fontWeight', 'letterSpacing', 'fontVariantNumeric', 'lineHeight', 'whiteSpace'
    ];
    const inspectAgainstTimedClock = () => {
      const reference = document.createElement('div');
      reference.className = 'exam-countdown';
      reference.style.position = 'absolute';
      reference.style.visibility = 'hidden';
      document.body.appendChild(reference);
      const readStyle = (element) => {
        const style = getComputedStyle(element);
        return Object.fromEntries(properties.map((property) => [property, style[property]]));
      };
      const result = { actual: readStyle(clock), timed: readStyle(reference) };
      reference.remove();
      return result;
    };
    const originalDark = document.documentElement.classList.contains('dark');
    let light, dark;
    try {
      document.documentElement.classList.remove('dark');
      light = inspectAgainstTimedClock();
      document.documentElement.classList.add('dark');
      dark = inspectAgainstTimedClock();
    } finally {
      document.documentElement.classList.toggle('dark', originalDark);
    }
    return {
      tagName: clock.tagName,
      className: clock.className,
      light,
      dark,
      hasLabel: Boolean(clock.querySelector('span'))
    };
  });
  expect(stopwatchAppearance.tagName).toBe('DIV');
  expect(stopwatchAppearance.className).toBe('exam-countdown');
  expect(stopwatchAppearance.light.actual).toEqual(stopwatchAppearance.light.timed);
  expect(stopwatchAppearance.dark.actual).toEqual(stopwatchAppearance.dark.timed);
  expect(stopwatchAppearance.light.actual.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(stopwatchAppearance.dark.actual.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(stopwatchAppearance.light.actual.borderTopWidth).toBe('0px');
  expect(stopwatchAppearance.dark.actual.borderTopWidth).toBe('0px');
  expect(stopwatchAppearance.light.actual.boxShadow).toBe('none');
  expect(stopwatchAppearance.dark.actual.boxShadow).toBe('none');
  expect(stopwatchAppearance.light.actual.padding).toBe('0px');
  expect(stopwatchAppearance.dark.actual.padding).toBe('0px');
  expect(stopwatchAppearance.hasLabel).toBe(false);
  const parseClock = (value) => {
    const [hours, minutes, seconds] = value.split(':').map(Number);
    return hours * 3600 + minutes * 60 + seconds;
  };
  await expect.poll(async () => parseClock(await stopwatch.innerText())).toBeGreaterThan(0);

  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await page.locator('#examQuestionAnswerForm button[type="submit"]').click();
  await expect(page.locator('.study-answer-feedback')).toContainText('ตอบถูกต้อง');

  const elapsedImmediatelyBeforeExit = parseClock(await stopwatch.innerText());
  await exitExamSession(page);
  await expect(page.locator('.welcome-row')).toBeVisible();

  const savedDraft = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft || null);
  expect(savedDraft).toBeTruthy();
  expect(savedDraft.finished).toBe(false);
  expect(savedDraft.answerStatus).toEqual([true]);
  expect(savedDraft.practiceElapsedMs).toBeGreaterThanOrEqual((elapsedImmediatelyBeforeExit - 1) * 1000);
  const savedElapsedSeconds = Math.floor(savedDraft.practiceElapsedMs / 1000);
  const formatClock = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainder = seconds % 60;
    return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
  };

  // Leaving the Practice page freezes the saved elapsed time.
  await page.waitForTimeout(1300);
  const pausedDraft = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft || null);
  expect(Math.floor(pausedDraft.practiceElapsedMs / 1000)).toBe(savedElapsedSeconds);

  await openQuizGen(page);
  await expect(page.locator('.quizgen-exam-card')).toContainText('E2E Practice Exit');
  await expect(page.locator('#examQuestionAnswerForm')).toHaveCount(0);
  await expect(page.locator('.exam-draft-center .time-value')).toHaveText(formatClock(savedElapsedSeconds));

  await page.locator('.nav-item[data-page="dashboard"]').click();
  await page.locator('[data-action="exam-session-resume"]').click();
  await expect(page.locator('.exam-page-heading')).toContainText('PRACTICE EXAM');
  await expect(page.locator('.study-answer-feedback')).toContainText('ตอบถูกต้อง');
  const resumedStopwatch = page.locator('#practiceElapsedClock');
  const elapsedAtResume = parseClock(await resumedStopwatch.innerText());
  await expect.poll(async () => parseClock(await resumedStopwatch.innerText())).toBeGreaterThan(elapsedAtResume);
});


test('QuizGen Draft Center resumes an unfinished exam directly from the library', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [{ id: 'clin-hema-subject', name: 'CLIN HEMA' }],
      tasks: [],
      questions: [],
      attempts: [],
      bookmarks: []
    }));
  });
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-exam"]').click();
  await page.locator('#examSetImportForm input[name="title"]').fill('E2E Draft Center Resume');
  await page.locator('#examSetImportForm select[name="subjectId"]').selectOption('clin-hema-subject');
  await page.locator('#examSetImportForm textarea[name="rawText"]').fill(
    '[MCQ]\nQUESTION: Which cell produces antibodies?\nA: Neutrophil\nB: Plasma cell\nC: Basophil\nD: Eosinophil\nANSWER: B\nEXPLANATION: Plasma cells produce antibodies.'
  );
  await page.locator('#examSetImportForm button[type="submit"]').click();
  await page.locator('[data-action="exam-set-save"]').click();

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'E2E Draft Center Resume' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await page.locator('#examQuestionAnswerForm button[type="submit"]').click();
  await exitExamSession(page);

  await openQuizGen(page);
  const draftCenter = page.locator('.exam-draft-center');
  await expect(draftCenter.locator('.edc-draft-counter')).toHaveText('DRAFT 1 / 1');
  const draftCard = draftCenter.locator('.exam-draft-item');
  await expect(draftCard.locator('.collapsed-copy strong')).toHaveAttribute('title', 'E2E Draft Center Resume');
  await expect(draftCard).toContainText('CLIN HEMA');
  await expect(draftCenter).toContainText('1 / 1 ข้อ');
  await expect(draftCenter).toContainText('บันทึกล่าสุด');
  await expect(draftCenter).toHaveCSS('position', 'fixed');
  await expect(draftCard).toHaveClass(/is-collapsed/);
  const draftBody = draftCard.locator('.draft-card-content');
  const draftToggle = draftCard.locator('[data-action="exam-draft-toggle"]');
  await expect(draftBody).toBeHidden();
  await draftToggle.click();
  await expect(draftBody).toBeVisible();
  await expect(draftToggle).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(600);
  await draftToggle.click();
  await expect(draftBody).toBeHidden();
  await expect(draftToggle).toHaveAttribute('aria-expanded', 'false');
  await draftToggle.click();
  await expect(draftBody).toBeVisible();
  await expect(draftCenter.locator('[data-action="exam-session-resume"]')).toBeVisible();
  await expect(draftCenter.locator('[data-action="exam-draft-discard"]')).toBeVisible();
  await expect(draftCenter.locator('[data-action="exam-draft-details-toggle"]')).toHaveCount(0);
  await expect(draftCenter.locator('.exam-draft-detail')).toHaveCount(0);

  await draftCenter.locator('[data-action="exam-session-resume"]').click();
  await expect(page.locator('.exam-page-heading')).toContainText('PRACTICE EXAM');
  await expect(page.locator('.study-answer-feedback')).toContainText('ตอบถูกต้อง');
});

test('QuizGen Draft Center discards a saved exam draft only after confirmation', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-exam"]').click();
  await page.locator('#examSetImportForm input[name="title"]').fill('E2E Draft Center Discard');
  await page.locator('#examSetImportForm textarea[name="rawText"]').fill(
    '[MCQ]\nQUESTION: Which cell produces antibodies?\nA: Neutrophil\nB: Plasma cell\nC: Basophil\nD: Eosinophil\nANSWER: B\nEXPLANATION: Plasma cells produce antibodies.'
  );
  await page.locator('#examSetImportForm button[type="submit"]').click();
  await page.locator('[data-action="exam-set-save"]').click();

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'E2E Draft Center Discard' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await exitExamSession(page);
  await openQuizGen(page);

  const draftCenter = page.locator('.exam-draft-center');
  await expect(draftCenter.locator('.collapsed-copy strong')).toHaveAttribute('title', 'E2E Draft Center Discard');
  await expect(draftCenter.locator('.edc-draft-counter')).toHaveText('DRAFT 1 / 1');
  await draftCenter.locator('[data-action="exam-draft-toggle"]').click();
  await expect(draftCenter.locator('.draft-card-content')).toBeVisible();
  await expect(draftCenter.locator('[data-action="exam-session-resume"]')).toBeVisible();
  await expect(draftCenter.locator('[data-action="exam-draft-discard"]')).toBeVisible();
  await expect(draftCenter.locator('[data-action="exam-draft-details-toggle"]')).toHaveCount(0);
  await page.evaluate(() => {
    const responses = [false, true];
    window.confirm = () => responses.shift() ?? false;
  });
  await draftCenter.locator('[data-action="exam-draft-discard"]').click();
  await expect(page.locator('.exam-draft-center')).toBeVisible();
  const preservedDraft = await page.evaluate(() => localStorage.getItem('medstudyflow-exam-drafts-v2'));
  expect(preservedDraft).toBeTruthy();

  await draftCenter.locator('[data-action="exam-draft-discard"]').click();
  await expect(page.locator('.exam-draft-center')).toHaveCount(0);
  const savedDraft = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]'));
  expect(savedDraft).toHaveLength(0);
  await expect(page.locator('.quizgen-library')).toBeVisible();
  await expect(page.locator('.quizgen-exam-card')).toContainText('E2E Draft Center Discard');
});


test('unfinished exam drafts sync to a second device without creating an exam attempt', async ({ page, browser }) => {
  const localState = {
    subjects: [],
    tasks: [],
    questions: [{
      id: '10000000-0000-4000-8000-000000000021',
      subjectId: '',
      topic: '__MSF_EXAM__|cloud-draft-exam|E2E%20Cloud%20Draft|MCQ',
      prompt: 'Which cell produces antibodies?',
      options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
      answer: 1,
      explanation: 'Plasma cells produce antibodies.',
      createdAt: 1795000001000
    }],
    attempts: [],
    bookmarks: []
  };
  await installMockSupabase(page, { localState });
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect(page.locator('#cloudStatusLine')).toContainText('ซิงก์ล่าสุด');
  await page.locator('#cloudClose').click();

  await openQuizGen(page);
  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'E2E Cloud Draft' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft?.answerStatus?.[0]
  )).toBe(true);

  await exitExamSession(page);
  await expect.poll(() => page.evaluate(() => window.__MSF_E2E_CLOUD__.exam_drafts.length)).toBe(1);
  const cloudState = await page.evaluate(() => ({
    drafts: window.__MSF_E2E_CLOUD__.exam_drafts.map((row) => ({ ...row })),
    attemptCount: window.__MSF_E2E_CLOUD__.attempts.length
  }));
  expect(cloudState.drafts[0].user_id).toBe('20000000-0000-4000-8000-000000000002');
  expect(cloudState.drafts[0].id).not.toBe(cloudState.drafts[0].user_id);
  expect(cloudState.drafts[0].revision).toBeGreaterThanOrEqual(1);
  expect(cloudState.drafts[0].draft.finished).toBe(false);
  expect(cloudState.drafts[0].draft.answerStatus[0]).toBe(true);
  expect(cloudState.drafts[0].draft.answers[0]).toBe(1);
  expect(cloudState.attemptCount).toBe(0);

  const secondDeviceContext = await browser.newContext();
  try {
    const secondDevice = await secondDeviceContext.newPage();
    await installMockSupabase(secondDevice, { remoteRows: { exam_drafts: cloudState.drafts } });
    await secondDevice.goto('/');
    await secondDevice.locator('#cloudAccountButton').click();
    await secondDevice.locator('#cloudEmail').fill('e2e@example.com');
    await secondDevice.locator('#cloudPassword').fill('test-password-123');
    await secondDevice.locator('#cloudLogin').click();
    await expect(secondDevice.locator('#cloudStatusLine')).toContainText('อ่านข้อมูลได้');
    await secondDevice.locator('#cloudClose').click();

    await openQuizGen(secondDevice);
    const draftCenter = secondDevice.locator('.exam-draft-center');
    await expect(draftCenter.locator('.collapsed-copy strong')).toHaveAttribute('title', 'E2E Cloud Draft');
    await expect(draftCenter).toContainText('1 / 1 ข้อ');
    const restoredDraft = await secondDevice.evaluate(() =>
      JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft || null
    );
    expect(restoredDraft.answerStatus[0]).toBe(true);
    expect(restoredDraft.answers[0]).toBe(1);
    const attempts = await secondDevice.evaluate(() =>
      JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}').attempts || []
    );
    expect(attempts).toHaveLength(0);

    await draftCenter.locator('[data-action="exam-draft-toggle"]').click();
    await expect(draftCenter.locator('.draft-card-content')).toBeVisible();
    await draftCenter.locator('[data-action="exam-session-resume"]').click();
    await expect(secondDevice.locator('.exam-page-heading')).toContainText('E2E Cloud Draft');
    await expect(secondDevice.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]')).toBeChecked();

    await secondDevice.locator('#examQuestionAnswerForm button[type="submit"]').click();
    await expect(secondDevice.locator('.study-answer-feedback')).toContainText('ตอบถูกต้อง');
    await secondDevice.locator('[data-action="exam-session-submit"]').click();
    await expect(secondDevice.locator('.study-result-panel')).toBeVisible();
    await expect.poll(() => secondDevice.evaluate(() => window.__MSF_E2E_CLOUD__.exam_drafts.length)).toBe(0);
    await expect.poll(() => secondDevice.evaluate(() => window.__MSF_E2E_CLOUD__.attempts.length)).toBe(1);
  } finally {
    await secondDeviceContext.close();
  }
});


test('Exam Draft Center retains multiple unfinished exams independently across reload, resume and delete', async ({ page }) => {
  await preparePage(page);
  const questions = [
    { id: '30000000-0000-4000-8000-000000000021', subjectId: '', topic: '__MSF_EXAM__|multi-draft-one|E2E%20Multi%20Draft%20One|MCQ', prompt: 'Draft one question?', options: ['A', 'B'], answer: 0, explanation: 'One', createdAt: 1000 },
    { id: '30000000-0000-4000-8000-000000000022', subjectId: '', topic: '__MSF_EXAM__|multi-draft-two|E2E%20Multi%20Draft%20Two|MCQ', prompt: 'Draft two question?', options: ['A', 'B'], answer: 1, explanation: 'Two', createdAt: 1001 }
  ];
  await page.addInitScript((items) => localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
    subjects: [], tasks: [], questions: items, attempts: [], bookmarks: []
  })), questions);
  await page.goto('/');
  await openQuizGen(page);

  for (const title of ['E2E Multi Draft One', 'E2E Multi Draft Two']) {
    const card = page.locator('.quizgen-exam-card').filter({ hasText: title });
    await card.locator('[data-action="exam-set-continue"]').click();
    await page.locator('[data-action="exam-launch-practice"]').click();
    await expect(page.locator('#examQuestionAnswerForm')).toBeVisible();
    await exitExamSession(page);
    await openQuizGen(page);
  }

  const initialDrafts = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]'));
  expect(initialDrafts).toHaveLength(2);
  expect(new Set(initialDrafts.map((item) => item.id)).size).toBe(2);
  const longDraftRecord = initialDrafts.find((item) => item.draft.title === 'E2E Multi Draft One');
  const otherDraftRecord = initialDrafts.find((item) => item.draft.title === 'E2E Multi Draft Two');
  expect(longDraftRecord).toBeTruthy();
  expect(otherDraftRecord).toBeTruthy();
  const longDraftOriginalTitle = longDraftRecord.draft.title;
  const otherDraftTitle = otherDraftRecord.draft.title;
  const longDraftTitle = longDraftOriginalTitle + ' — ' + 'Clinical Laboratory Classification '.repeat(2);
  longDraftRecord.draft.title = longDraftTitle;
  await page.evaluate((records) => localStorage.setItem('medstudyflow-exam-drafts-v2', JSON.stringify(records)), initialDrafts);
  await expect(page.locator('.exam-draft-center .exam-draft-item')).toHaveCount(2);

  await page.reload();
  await openQuizGen(page);
  const restoredCenter = page.locator('.exam-draft-center');
  await expect(restoredCenter.locator('.exam-draft-item')).toHaveCount(2);
  const feedStage = restoredCenter.locator('.exam-draft-feed-stage');
  const firstActiveId = await restoredCenter.locator('.exam-draft-item[aria-hidden="false"]').getAttribute('data-draft-id');
  const firstActive = restoredCenter.locator('.exam-draft-item[data-draft-id="' + firstActiveId + '"]');
  const hiddenCard = restoredCenter.locator('.exam-draft-item[aria-hidden="true"]');
  await expect(firstActive).toHaveClass(/is-collapsed/);
  await expect(hiddenCard).toHaveCount(1);
  await expect(hiddenCard.first()).toHaveCSS('visibility', 'hidden');
  await expect(firstActive).toHaveCSS('transition-property', /transform, opacity/);
  await expect(restoredCenter).not.toContainText('YOUR SAVED EXAMS');
  await expect(restoredCenter).not.toContainText('ข้อสอบที่ทำค้างไว้');
  await expect(restoredCenter).not.toContainText('บันทึกไว้ 2 ชุด');
  await expect(restoredCenter).not.toContainText('บันทึกในเครื่อง · Cloud Sync');
  await expect(restoredCenter).not.toContainText('เลื่อน Mouse Wheel หรือปัดขึ้นลง');
  await expect(restoredCenter).not.toContainText('ฉบับร่างยังไม่ถูกนับเป็นผลสอบจนกว่าจะส่งข้อสอบ');
  await expect(restoredCenter).not.toContainText('บันทึกฉบับร่าง');
  await expect(restoredCenter.locator('[data-action="exam-draft-details-toggle"]')).toHaveCount(0);
  await expect(restoredCenter.locator('.exam-draft-detail')).toHaveCount(0);
  await expect(restoredCenter.locator('.edc-draft-counter')).toHaveText(/DRAFT [12] \/ 2/);

  // QuizGen button actions may refresh the library, but must retain the same
  // floating Draft Center node whenever the visible draft records are unchanged.
  await restoredCenter.evaluate((node) => { window.__MSF_EDC_NODE__ = node; });
  await page.locator('[data-action="quizgen-filter"][data-filter="exams"]').click();
  expect(await page.evaluate(() =>
    window.__MSF_EDC_NODE__ === document.querySelector('.exam-draft-center')
  )).toBeTruthy();
  await page.locator('[data-action="quizgen-create-toggle"]').click();
  expect(await page.evaluate(() =>
    window.__MSF_EDC_NODE__ === document.querySelector('.exam-draft-center')
  )).toBeTruthy();
  await page.locator('[data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-filter"][data-filter="all"]').click();

  await expect(feedStage).toHaveCSS('overflow', 'visible');
  await expect(restoredCenter).not.toHaveClass(/panel/);
  await expect(feedStage).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(restoredCenter.locator('.exam-draft-feed-track')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(restoredCenter).toHaveCSS('position', 'fixed');
  await expect(restoredCenter).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(restoredCenter).toHaveCSS('border-top-width', '0px');
  await expect(restoredCenter).toHaveCSS('box-shadow', 'none');
  const compactBox = await firstActive.boundingBox();
  const compactHeight = Math.round(compactBox.height);
  expect(compactHeight).toBeLessThanOrEqual(60);
  expect(compactHeight).toBeGreaterThanOrEqual(50);
  expect(compactBox.width).toBeGreaterThan(440);
  const viewportHeight = await page.evaluate(() => window.innerHeight);
  const compactBaseOffset = viewportHeight - (compactBox.y + compactBox.height);
  const visibleDraftCount = () => restoredCenter.locator('.exam-draft-item').evaluateAll((nodes) =>
    nodes.filter((node) => getComputedStyle(node).visibility === 'visible').length
  );

  // Capture the actual animated height on an animation frame instead of using
  // fixed delays that can miss short transitions on faster CI runners.
  const captureDraftMorphSample = async (card, limits) => card.evaluate(async (node, bounds) => {
    const deadline = performance.now() + 650;
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    while (performance.now() < deadline) {
      const rect = node.getBoundingClientRect();
      const activeHeightAnimation = node.getAnimations().some((animation) =>
        animation.playState === 'running' &&
        animation.effect?.getKeyframes().some((keyframe) => Object.prototype.hasOwnProperty.call(keyframe, 'height'))
      );
      if (activeHeightAnimation && rect.height > bounds.minHeight + 1 && rect.height < bounds.maxHeight - 1) {
        const summaryContained = [
          '.collapsed-summary',
          '.collapsed-draft-icon',
          '.collapsed-copy',
          '.collapsed-copy strong'
        ].every((selector) => {
          const target = node.querySelector(selector);
          if (!target) return false;
          const box = target.getBoundingClientRect();
          return box.left >= rect.left - 1 && box.right <= rect.right + 1 &&
            box.top >= rect.top - 1 && box.bottom <= rect.bottom + 1;
        });
        return {
          height: rect.height,
          bottomOffset: window.innerHeight - rect.bottom,
          summaryContained
        };
      }
      await frame();
    }
    return null;
  }, limits);

  const expectCompactSummaryInsideCard = async (card) => {
    const bounds = await card.evaluate((node) => {
      const cardBox = node.getBoundingClientRect();
      const selectors = [
        '.collapsed-summary',
        '.collapsed-draft-icon',
        '.collapsed-copy',
        '.collapsed-copy strong'
      ];
      return selectors.map((selector) => {
        const box = node.querySelector(selector).getBoundingClientRect();
        return {
          left: box.left >= cardBox.left - 1,
          right: box.right <= cardBox.right + 1,
          top: box.top >= cardBox.top - 1,
          bottom: box.bottom <= cardBox.bottom + 1
        };
      });
    });
    expect(bounds.every((box) => box.left && box.right && box.top && box.bottom)).toBeTruthy();
  };

  // Verify the current collapsed card's summary remains inside the card while
  // it morphs open, then closes and opens again.
  await firstActive.locator('[data-action="exam-draft-toggle"]').click();
  await expect(firstActive.locator('.draft-card-content')).toBeVisible();
  const openingSample = await captureDraftMorphSample(firstActive, {
    minHeight: compactHeight,
    maxHeight: Number.MAX_SAFE_INTEGER
  });
  expect(openingSample).not.toBeNull();
  expect(openingSample.height).toBeGreaterThan(compactHeight);
  expect(openingSample.summaryContained).toBeTruthy();
  expect(Math.abs(openingSample.bottomOffset - compactBaseOffset)).toBeLessThan(3);
  await expectCompactSummaryInsideCard(firstActive);
  await page.waitForTimeout(430);
  const expandedBox = await firstActive.boundingBox();
  const expandedHeight = Math.round(expandedBox.height);
  expect(expandedHeight).toBeGreaterThan(compactHeight + 80);
  expect(Math.abs(expandedBox.width - compactBox.width)).toBeLessThan(1);
  const expandedBaseOffset = viewportHeight - (expandedBox.y + expandedBox.height);
  expect(Math.abs(expandedBaseOffset - compactBaseOffset)).toBeLessThan(2);
  expect(expandedBox.y).toBeGreaterThan(16);
  expect(expandedBox.y + expandedBox.height).toBeLessThanOrEqual(viewportHeight + 1);
  await expect(firstActive.locator('.draft-card-main')).toHaveCSS('overflow-y', 'auto');
  await expect(firstActive.locator('.draft-card-main')).toHaveCSS('scrollbar-width', 'none');

  await firstActive.locator('[data-action="exam-draft-toggle"]').click();
  await expect(firstActive.locator('.draft-card-content')).toBeHidden();
  const collapseSample = await captureDraftMorphSample(firstActive, {
    minHeight: compactHeight,
    maxHeight: expandedHeight
  });
  expect(collapseSample).not.toBeNull();
  expect(collapseSample.height).toBeLessThan(expandedHeight);
  expect(collapseSample.height).toBeGreaterThan(compactHeight);
  expect(collapseSample.summaryContained).toBeTruthy();
  expect(Math.abs(collapseSample.bottomOffset - compactBaseOffset)).toBeLessThan(3);
  await expectCompactSummaryInsideCard(firstActive);
  await page.waitForTimeout(430);
  const foldedBox = await firstActive.boundingBox();
  expect(Math.abs(foldedBox.height - compactHeight)).toBeLessThanOrEqual(2);
  const foldedBaseOffset = viewportHeight - (foldedBox.y + foldedBox.height);
  expect(Math.abs(foldedBaseOffset - compactBaseOffset)).toBeLessThan(2);

  // Reopen and verify the information area and pinned action buttons.
  await firstActive.locator('[data-action="exam-draft-toggle"]').click();
  await expect(firstActive.locator('.draft-card-content')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(firstActive.locator('[data-action="exam-session-resume"]')).toBeVisible();
  await expect(firstActive.locator('[data-action="exam-draft-discard"]')).toBeVisible();
  await expect(firstActive.locator('.draft-card-main')).toHaveCSS('overflow-y', 'auto');
  await expect(firstActive.locator('.draft-card-content')).toHaveCSS('display', 'flex');
  await expect(firstActive.locator('.draft-card-content')).toHaveCSS('height', /auto|\d+px/);
  const infoArea = firstActive.locator('.draft-card-main');
  const infoAreaFitsContent = await infoArea.evaluate((node) => node.scrollHeight <= node.clientHeight + 2);
  expect(infoAreaFitsContent).toBeTruthy();
  await expect(firstActive.locator('.action-row')).toHaveCSS('flex-shrink', '0');
  await expect(firstActive.locator('.action-row')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await expect(firstActive.locator('.action-row')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));

  const longDraftCard = restoredCenter.locator('.exam-draft-item[data-draft-id="' + longDraftRecord.id + '"]');
  const firstActiveTitle = await firstActive.locator('.collapsed-copy strong').getAttribute('title');
  if (firstActiveTitle !== longDraftTitle) {
    await feedStage.hover();
    const longDraftIndex = await longDraftCard.evaluate((node) =>
      Array.from(node.parentElement.querySelectorAll('.exam-draft-item')).indexOf(node)
    );
    await page.mouse.wheel(0, longDraftIndex === 1 ? 520 : -520);
    await expect(longDraftCard).toHaveAttribute('aria-hidden', 'false');
  }

  if (await longDraftCard.locator('.draft-card-content').isHidden()) {
    await longDraftCard.locator('[data-action="exam-draft-toggle"]').click();
  }
  await expect(longDraftCard.locator('.draft-card-content')).toBeVisible();
  await page.waitForTimeout(600);

  // 12 grapheme characters are shown plus three periods. Measure the expanded
  // title's actual rendered height at the standard desktop viewport.
  const fullDraftTitle = await longDraftCard.locator('.heading-copy h1').getAttribute('title');
  const displayedDraftTitle = await longDraftCard.locator('.heading-copy h1').innerText();
  expect(fullDraftTitle).toBe(longDraftTitle);
  expect(displayedDraftTitle.endsWith('...')).toBeTruthy();
  const displayedTitleLength = await longDraftCard.locator('.heading-copy h1').evaluate((node) => {
    const segmenter = new Intl.Segmenter('th', { granularity: 'grapheme' });
    return Array.from(segmenter.segment(node.textContent)).length;
  });
  expect(displayedTitleLength).toBe(15);
  const titleLayout = await longDraftCard.locator('.heading-copy h1').evaluate((node) => {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    const lineHeight = Number.parseFloat(style.lineHeight) || rect.height;
    return {
      width: rect.width,
      height: rect.height,
      lineHeight,
      wraps: rect.height > lineHeight + 1,
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth
    };
  });
  console.log('Exam Draft Center 12-character title layout:', JSON.stringify(titleLayout));
  expect(titleLayout.wraps).toBeFalsy();

  // Feed navigation starts from the long-title card. Move to the other draft,
  // then reverse direction to return to the long-title card.
  const longDraftIndex = await longDraftCard.evaluate((node) =>
    Array.from(node.parentElement.querySelectorAll('.exam-draft-item')).indexOf(node)
  );
  await longDraftCard.locator('[data-action="exam-draft-toggle"]').click();
  await expect(longDraftCard.locator('.draft-card-content')).toBeHidden();
  await page.waitForTimeout(500);
  await feedStage.hover();
  const toOtherDelta = longDraftIndex === 0 ? 520 : -520;
  await page.mouse.wheel(0, toOtherDelta);
  await expect(longDraftCard).toHaveClass(/is-sliding-out/);
  await expect.poll(visibleDraftCount).toBe(2);
  const otherActiveCard = restoredCenter.locator('.exam-draft-item[data-draft-id="' + otherDraftRecord.id + '"]');
  await expect(otherActiveCard).toHaveAttribute('aria-hidden', 'true');
  await page.waitForTimeout(600);
  await expect(otherActiveCard).toHaveAttribute('aria-hidden', 'false');
  await expect.poll(visibleDraftCount).toBe(1);
  await expect(restoredCenter.locator('.edc-draft-counter')).toHaveText('DRAFT ' + (longDraftIndex === 0 ? '2' : '1') + ' / 2');

  await feedStage.hover();
  await page.mouse.wheel(0, -toOtherDelta);
  await expect(otherActiveCard).toHaveClass(/is-sliding-out/);
  await expect.poll(visibleDraftCount).toBe(2);
  await page.waitForTimeout(600);
  await expect(longDraftCard).toHaveAttribute('aria-hidden', 'false');
  await expect.poll(visibleDraftCount).toBe(1);
  await expect(restoredCenter.locator('.edc-draft-counter')).toHaveText('DRAFT ' + (longDraftIndex + 1) + ' / 2');
  await expect(longDraftCard.locator('.heading-copy h1')).toHaveAttribute('title', longDraftTitle);
  if (await longDraftCard.locator('.draft-card-content').isHidden()) {
    await longDraftCard.locator('[data-action="exam-draft-toggle"]').click();
  }
  await expect(longDraftCard.locator('.draft-card-content')).toBeVisible();
  await expect(longDraftCard.locator('[data-action="exam-session-resume"]')).toBeVisible();

  // Resume the exact long-title draft, then verify it becomes a normal exam
  // attempt only after submission elsewhere in the existing lifecycle tests.
  await longDraftCard.locator('[data-action="exam-session-resume"]').click();
  await expect(page.locator('.exam-page-heading')).toContainText(longDraftOriginalTitle);
  await exitExamSession(page);
  await openQuizGen(page);

  const longDraftCardAfterResume = page.locator('.exam-draft-center .exam-draft-item[data-draft-id="' + longDraftRecord.id + '"]');
  if (await longDraftCardAfterResume.locator('.draft-card-content').isHidden()) {
    await longDraftCardAfterResume.locator('[data-action="exam-draft-toggle"]').click();
  }
  await expect(longDraftCardAfterResume.locator('.draft-card-content')).toBeVisible();
  await longDraftCardAfterResume.locator('[data-action="exam-draft-discard"]').click();
  await expect(page.locator('.exam-draft-center .exam-draft-item[data-draft-id="' + longDraftRecord.id + '"]')).toHaveCount(0);
  await expect(page.locator('.exam-draft-center .exam-draft-item')).toHaveCount(1);
  await expect(page.locator('.exam-draft-center .collapsed-copy strong')).toHaveAttribute('title', otherDraftTitle);
  await expect(page.locator('.exam-draft-center .edc-draft-counter')).toHaveText('DRAFT 1 / 1');
  const remaining = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]'));
  expect(remaining).toHaveLength(1);
  expect(remaining[0].draft.title).toBe(otherDraftTitle);
});


test('Cloud Sync stores and restores multiple independent exam drafts across devices', async ({ page, browser }) => {
  const questions = [
    { id: '30000000-0000-4000-8000-000000000061', subjectId: '', topic: '__MSF_EXAM__|cloud-multi-a|Cloud%20Multi%20A|MCQ', prompt: 'Question from draft A?', options: ['A', 'B'], answer: 0, explanation: '', createdAt: 1000 },
    { id: '30000000-0000-4000-8000-000000000062', subjectId: '', topic: '__MSF_EXAM__|cloud-multi-b|Cloud%20Multi%20B|MCQ', prompt: 'Question from draft B?', options: ['A', 'B'], answer: 1, explanation: '', createdAt: 1001 }
  ];
  const drafts = [
    {
      id: '30000000-0000-4000-8000-000000000063',
      createdAt: 1795000000000, updatedAt: 1795000001000, version: 1,
      draft: { draftId: '30000000-0000-4000-8000-000000000063', setId: 'cloud-multi-a', title: 'Cloud Multi A', subjectId: '',
        questions: [questions[0]], answers: [null], answerStatus: [false], results: [null], index: 0,
        startedAt: 1795000000000, savedAt: 1795000001000, finished: false, mode: 'practice', durationMinutes: null }
    },
    {
      id: '30000000-0000-4000-8000-000000000064',
      createdAt: 1795000002000, updatedAt: 1795000003000, version: 1,
      draft: { draftId: '30000000-0000-4000-8000-000000000064', setId: 'cloud-multi-b', title: 'Cloud Multi B', subjectId: '',
        questions: [questions[1]], answers: [1], answerStatus: [true], results: [null], index: 0,
        startedAt: 1795000002000, savedAt: 1795000003000, finished: false, mode: 'practice', durationMinutes: null }
    }
  ];
  await installMockSupabase(page, { localState: { subjects: [], tasks: [], questions, attempts: [], bookmarks: [] } });
  await page.addInitScript((records) => localStorage.setItem('medstudyflow-exam-drafts-v2', JSON.stringify(records)), drafts);
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect.poll(() => page.evaluate(() => window.__MSF_E2E_CLOUD__.exam_drafts.length)).toBe(2);
  await expect(page.locator('#cloudStatusLine')).toContainText('ซิงก์ล่าสุด');
  const cloudRows = await page.evaluate(() => window.__MSF_E2E_CLOUD__.exam_drafts.map((row) => ({ ...row })));
  expect(new Set(cloudRows.map((row) => row.id)).size).toBe(2);
  expect(cloudRows.every((row) => row.user_id === '20000000-0000-4000-8000-000000000002')).toBeTruthy();

  const secondContext = await browser.newContext();
  try {
    const second = await secondContext.newPage();
    await installMockSupabase(second, { remoteRows: { exam_drafts: cloudRows } });
    await second.goto('/');
    await second.locator('#cloudAccountButton').click();
    await second.locator('#cloudEmail').fill('e2e@example.com');
    await second.locator('#cloudPassword').fill('test-password-123');
    await second.locator('#cloudLogin').click();
    await expect(second.locator('#cloudStatusLine')).toContainText('อ่านข้อมูลได้');
    await second.locator('#cloudClose').click();
    await openQuizGen(second);
    await expect(second.locator('.exam-draft-center .exam-draft-item')).toHaveCount(2);
    await expect(second.locator('.exam-draft-center .exam-draft-item').nth(0).locator('.collapsed-copy strong')).toHaveAttribute('title', 'Cloud Multi B');
    await expect(second.locator('.exam-draft-center .exam-draft-item').nth(1).locator('.collapsed-copy strong')).toHaveAttribute('title', 'Cloud Multi A');
  } finally {
    await secondContext.close();
  }
});

test('timed Draft Center values show the clock without a duplicate remaining-time prefix', async ({ page }) => {
  await preparePage(page);
  const question = {
    id: '30000000-0000-4000-8000-000000000051',
    subjectId: '',
    topic: '__MSF_EXAM__|timed-display|Timed%20Display%20Draft|MCQ',
    prompt: 'Timed display question?',
    options: ['A', 'B'],
    answer: 1,
    explanation: '',
    createdAt: 1000
  };
  const draftId = '30000000-0000-4000-8000-000000000052';
  const now = Date.now();
  const draft = {
    draftId, setId: 'timed-display', title: 'Timed Display Draft', subjectId: '',
    questions: [question], answers: [null], answerStatus: [false], results: [null], index: 0,
    startedAt: now - 10000, savedAt: now, finished: false,
    mode: 'timed', durationMinutes: 5, deadlineAt: now + 240000
  };
  await page.addInitScript(({ item, examDraft, id }) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [item], attempts: [], bookmarks: []
    }));
    localStorage.setItem('medstudyflow-exam-drafts-v2', JSON.stringify([{
      id, createdAt: examDraft.startedAt, updatedAt: examDraft.savedAt, version: 1, draft: examDraft
    }]));
  }, { item: question, examDraft: draft, id: draftId });

  await page.goto('/');
  await openQuizGen(page);
  const draftCenter = page.locator('.exam-draft-center');
  await expect(draftCenter.locator('.time-value')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(draftCenter).not.toContainText('เหลือเวลา ');
});

test('expired timed exam drafts are submitted once when the app reopens', async ({ page }) => {
  await preparePage(page);
  const question = {
    id: '30000000-0000-4000-8000-000000000031',
    subjectId: '',
    topic: '__MSF_EXAM__|expired-draft|Expired%20Timed%20Draft|MCQ',
    prompt: 'Expired draft question?',
    options: ['A', 'B'],
    answer: 1,
    explanation: 'Timed out.',
    createdAt: 1000
  };
  const draftId = '30000000-0000-4000-8000-000000000032';
  const now = Date.now();
  const draft = {
    draftId, setId: 'expired-draft', title: 'Expired Timed Draft', subjectId: '',
    questions: [question], answers: [1], answerStatus: [true], results: [null], index: 0,
    startedAt: now - 120000, savedAt: now - 60000, finished: false,
    mode: 'timed', durationMinutes: 1, deadlineAt: now - 1000
  };
  await page.addInitScript(({ item, examDraft, id }) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [item], attempts: [], bookmarks: []
    }));
    localStorage.setItem('medstudyflow-exam-drafts-v2', JSON.stringify([{
      id, createdAt: examDraft.startedAt, updatedAt: examDraft.savedAt, version: 1, draft: examDraft
    }]));
  }, { item: question, examDraft: draft, id: draftId });

  await page.goto('/');
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}').attempts?.length || 0
  )).toBe(1);
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]').length
  )).toBe(0);
  await expect(page.locator('.exam-resume-panel')).toHaveCount(0);
  const savedAttempt = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}').attempts?.[0] || null
  );
  expect(savedAttempt.id).toBe(draftId);
  expect(savedAttempt.details[0].sessionMeta.finishReason).toBe('time-up');
  expect(savedAttempt.percent).toBe(100);

  // A second reload must not duplicate the completed attempt.
  await page.reload();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}').attempts?.length || 0
  )).toBe(1);
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]').length
  )).toBe(0);
  await expect(page.locator('.exam-resume-panel')).toHaveCount(0);
});


test('Cloud draft compare-and-swap refuses to overwrite a write arriving after the read', async ({ page }) => {
  const questions = [
    { id: '30000000-0000-4000-8000-000000000041', subjectId: '', topic: '__MSF_EXAM__|cas-draft|CAS%20Guard%20Exam|MCQ', prompt: 'Which option is correct?', options: ['Option A', 'Option B'], answer: 1, explanation: '', createdAt: 1000 },
    { id: '30000000-0000-4000-8000-000000000042', subjectId: '', topic: '__MSF_EXAM__|cas-draft|CAS%20Guard%20Exam|MCQ', prompt: 'Which option is also correct?', options: ['Option A', 'Option B'], answer: 0, explanation: '', createdAt: 1001 }
  ];
  await installMockSupabase(page, { localState: { subjects: [], tasks: [], questions, attempts: [], bookmarks: [] } });
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect(page.locator('#cloudStatusLine')).toContainText('ซิงก์ล่าสุด');
  await page.locator('#cloudClose').click();

  await openQuizGen(page);
  const exam = page.locator('.quizgen-exam-card').filter({ hasText: 'CAS Guard Exam' });
  await exam.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await expect.poll(() => page.evaluate(() => window.__MSF_E2E_CLOUD__.exam_drafts.length)).toBe(1);
  await page.evaluate(() => { window.__MSF_E2E_RACE_NEXT_DRAFT_WRITE__ = true; });
  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await page.locator('#examQuestionAnswerForm button[type="submit"]').click();

  await expect.poll(() => page.evaluate(() => window.__MSF_E2E_CLOUD__.exam_drafts[0]?.revision)).toBe(2);
  const localDraft = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')[0]?.draft);
  expect(localDraft.answers[0]).toBe(1);
  const cloudDraft = await page.evaluate(() => window.__MSF_E2E_CLOUD__.exam_drafts[0]?.draft);
  expect(cloudDraft.answers[0]).toBe(0);

  await expect(page.locator('#cloudStatusLine')).toContainText('ตรวจพบการแก้ไขร่างข้อสอบจากอุปกรณ์อื่นระหว่างบันทึก');
});

test('first login requires an explicit choice when local and Cloud exam drafts differ', async ({ page }) => {
  const ownerId = '20000000-0000-4000-8000-000000000002';
  const examQuestion = {
    id: '10000000-0000-4000-8000-000000000041',
    subjectId: '',
    topic: '__MSF_EXAM__|initial-conflict-exam|Initial%20Conflict%20Exam|MCQ',
    prompt: 'Select the correct plasma cell function.',
    options: ['Antibody production', 'Oxygen transport'],
    answer: 0,
    explanation: 'Plasma cells produce antibodies.',
    createdAt: 1795000000000
  };
  const localDraft = {
    setId: 'initial-conflict-exam',
    title: 'Initial Conflict Exam',
    subjectId: '',
    questions: [examQuestion],
    answers: [0],
    answerStatus: [true],
    results: [null],
    index: 0,
    startedAt: 1796000000000,
    savedAt: 1796000001000,
    finished: false,
    mode: 'practice',
    durationMinutes: null
  };
  const cloudDraft = {
    ...localDraft,
    answers: [1],
    answerStatus: [true],
    savedAt: 1796000002000
  };
  await installMockSupabase(page, {
    localState: { subjects: [], tasks: [], questions: [examQuestion], attempts: [], bookmarks: [] },
    remoteRows: {
      exam_drafts: [{
        id: ownerId,
        user_id: ownerId,
        created_at: new Date(localDraft.startedAt).toISOString(),
        updated_at: new Date(cloudDraft.savedAt).toISOString(),
        draft: cloudDraft
      }]
    }
  });
  await page.addInitScript((draft) => {
    localStorage.setItem('medstudyflow-exam-draft-v1', JSON.stringify(draft));
  }, localDraft);
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();

  const conflictPanel = page.locator('#cloudConflictPanel');
  await expect(conflictPanel).toBeVisible();
  const migratedDrafts = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]'));
  expect(migratedDrafts).toHaveLength(1);
  expect(migratedDrafts[0].id).toBe(ownerId);
  await expect(conflictPanel).toContainText('ร่างข้อสอบ');
  await expect(conflictPanel).toContainText('ตัวเลือก 1');
  await expect(conflictPanel).toContainText('ตัวเลือก 2');

  await conflictPanel.locator('select[data-conflict-index="0"]').selectOption('cloud');
  await conflictPanel.locator('#cloudResolveConflicts').click();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft?.answers?.[0]
  )).toBe(1);
  await expect.poll(() => page.evaluate(() =>
    window.__MSF_E2E_CLOUD__.exam_drafts[0]?.draft?.answers?.[0]
  )).toBe(1);
  const attempts = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}').attempts || []
  );
  expect(attempts).toHaveLength(0);
});
test('Bookmarks and Mark for Review work in QuizGen and sync to Cloud', async ({ page }) => {
  const localState = {
    subjects: [],
    tasks: [],
    questions: [
      {
        id: '10000000-0000-4000-8000-000000000031',
        subjectId: '',
        topic: '__MSF_SET__|bookmark-set|Saved%20RBC%20Cards',
        prompt: 'What is a target cell?',
        options: [],
        answer: 0,
        explanation: 'A red cell with a central bullseye appearance.',
        createdAt: 1795000000000
      },
      {
        id: '10000000-0000-4000-8000-000000000032',
        subjectId: '',
        topic: '__MSF_EXAM__|bookmark-exam|RBC%20Exam|MCQ',
        prompt: 'Which cell produces antibodies?',
        options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
        answer: 1,
        explanation: 'Plasma cells produce antibodies.',
        createdAt: 1795000000001
      }
    ],
    attempts: [],
    bookmarks: []
  };
  await installMockSupabase(page, { localState });
  await page.goto('/');
  await page.locator('#cloudAccountButton').click();
  await page.locator('#cloudEmail').fill('e2e@example.com');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.locator('#cloudLogin').click();
  await expect(page.locator('#cloudStatusLine')).toContainText('ซิงก์ล่าสุด');
  await page.locator('#cloudClose').click();

  await openQuizGen(page);
  const flashcardSet = page.locator('.quizgen-flashcard-card').filter({ hasText: 'Saved RBC Cards' });
  await flashcardSet.locator('[data-action="study-set-start"]').click();
  await expect(page.locator('.study-flashcard-wrap')).toBeVisible();
  await page.locator('[data-action="question-bookmark-toggle"]').click();
  await expect(page.locator('[data-action="question-bookmark-toggle"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-action="question-bookmark-toggle"]')).toHaveClass(/is-active/);
  await page.locator('[data-action="study-session-exit"]').click();

  const examSet = page.locator('.quizgen-exam-card').filter({ hasText: 'RBC Exam' });
  await examSet.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await expect(page.locator('.exam-single-question')).toContainText('Which cell produces antibodies?');
  await page.locator('[data-action="exam-question-review-toggle"]').click();
  await expect(page.locator('.exam-question-jump.is-marked-for-review')).toBeVisible();
  await page.locator('[data-action="question-bookmark-toggle"]').click();
  await expect(page.locator('[data-action="question-bookmark-toggle"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-action="question-bookmark-toggle"]')).toHaveClass(/is-active/);

  await page.waitForTimeout(1600);
  const cloudBookmarks = await page.evaluate(() => window.__MSF_E2E_CLOUD__.bookmarks);
  expect(cloudBookmarks).toHaveLength(2);
  expect(cloudBookmarks.every((row) => row.user_id === '20000000-0000-4000-8000-000000000002')).toBeTruthy();
  const examBookmark = cloudBookmarks.find((row) => row.id === '10000000-0000-4000-8000-000000000032');
  expect(examBookmark.is_bookmarked).toBeTruthy();
  expect(examBookmark.marked_for_review).toBeTruthy();

  await exitExamSession(page);
  await openQuizGen(page);
  await page.locator('[data-action="quizgen-view"][data-view="saved"]').click();
  await expect(page.locator('.saved-question-card')).toHaveCount(2);
  const savedExam = page.locator('.saved-question-card').filter({ hasText: 'Which cell produces antibodies?' });
  await expect(savedExam).toContainText('Bookmark');
  await expect(savedExam).toContainText('ต้องทบทวน');
  const normalExamDraft = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft || null
  );
  expect(normalExamDraft).toBeTruthy();

  await savedExam.locator('[data-action="saved-question-open"]').click();
  await expect(page.locator('.exam-page-heading')).toContainText('SINGLE QUESTION REVIEW');
  await expect(page.locator('.exam-single-question')).toContainText('Which cell produces antibodies?');
  await expect(page.locator('.exam-single-question-top')).toContainText('ข้อ 1 / 1');
  await expect(page.locator('[data-action="exam-question-next"]')).toHaveCount(0);
  await expect(page.locator('[data-action="exam-session-submit"]')).toHaveCount(0);
  const draftDuringReview = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft || null
  );
  expect(draftDuringReview).toEqual(normalExamDraft);

  await exitExamSession(page);
  await expect(page.locator('.saved-question-card').filter({ hasText: 'Which cell produces antibodies?' })).toBeVisible();
  const draftAfterReviewExit = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft || null
  );
  expect(draftAfterReviewExit).toEqual(normalExamDraft);
});



test('QuizGen hides Flashcard prompt previews and paginates exam question numbers by 10', async ({ page }) => {
  const examQuestions = Array.from({ length: 32 }, (_, index) => ({
    id: 'e2e-nav-question-' + (index + 1),
    subjectId: '',
    topic: '__MSF_EXAM__|e2e-nav-exam|Navigation%20Exam|MCQ',
    prompt: 'Navigation question ' + (index + 1),
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    answer: 0,
    explanation: 'Navigation test explanation.',
    createdAt: 1000 + index
  }));
  const flashcard = {
    id: 'e2e-nav-flashcard',
    subjectId: '',
    topic: '__MSF_SET__|e2e-nav-flashcards|Navigation%20Flashcards',
    prompt: 'This flashcard prompt must not appear in the library card',
    options: [],
    answer: 0,
    explanation: 'Flashcard answer.',
    createdAt: 10
  };
  await preparePage(page);
  await page.addInitScript((questions) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions, attempts: [], bookmarks: []
    }));
  }, [flashcard, ...examQuestions]);
  await page.goto('/');
  await openQuizGen(page);

  const flashcardCard = page.locator('.quizgen-flashcard-card');
  await expect(flashcardCard).toContainText('1 cards');
  const flashcardCount = flashcardCard.locator('.quizgen-card-count');
  const examCount = page.locator('.quizgen-exam-card .quizgen-card-meta span').nth(1);
  await expect(flashcardCount).toHaveCSS('font-weight', '400');
  await expect(flashcardCount).toHaveCSS('font-weight', await examCount.evaluate((element) => getComputedStyle(element).fontWeight));
  await expect(flashcardCard.locator('.quizgen-card-preview')).toHaveCount(0);
  await expect(flashcardCard.locator('.spaced-card-due-meta')).toHaveCount(0);
  await expect(flashcardCard).not.toContainText('This flashcard prompt must not appear in the library card');

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Navigation Exam' });
  await expect(examCard).toContainText('32 questions');
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();

  await expect(page.locator('.exam-question-grid .exam-question-jump')).toHaveCount(10);
  await expect(page.locator('.exam-question-navigation-head')).toHaveCount(0);
  const numberRow = page.locator('.exam-question-number-row');
  await expect(numberRow.locator('[data-action="exam-question-page-prev"]')).toBeVisible();
  await expect(numberRow.locator('[data-action="exam-question-page-next"]')).toBeVisible();
  await expect(numberRow.locator('.exam-question-page-indicator')).toHaveText('1 / 4');
  const rowBounds = await numberRow.boundingBox();
  const progressBounds = await page.locator('.exam-progress-track').boundingBox();
  expect(Math.abs(rowBounds.width - progressBounds.width)).toBeLessThan(2);
  const initialAnswer = page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]');
  await initialAnswer.check();
  await page.locator('[data-action="exam-question-page-next"]').click();
  await expect(page.locator('.exam-question-grid .exam-question-jump')).toHaveCount(10);
  await expect(numberRow.locator('.exam-question-page-indicator')).toHaveText('2 / 4');
  await page.locator('[data-action="exam-question-page-prev"]').click();
  await expect(page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]')).toBeChecked();
  await page.locator('[data-action="exam-question-page-next"]').click();

  await page.locator('.exam-question-grid [data-index="15"]').click();
  await expect(page.locator('.exam-single-question-top')).toContainText('ข้อ 16 / 32');
  await page.locator('[data-action="exam-question-picker-open"]').click();
  const picker = page.locator('.exam-question-picker-modal');
  await expect(picker).toBeVisible();
  await expect(picker.locator('.exam-question-picker-grid .exam-question-jump')).toHaveCount(32);
  await picker.locator('[data-action="exam-question-jump"][data-index="31"]').click();
  await expect(page.locator('.exam-question-picker-modal')).toHaveCount(0);
  await expect(page.locator('.exam-single-question-top')).toContainText('ข้อ 32 / 32');
  await expect(numberRow.locator('.exam-question-page-indicator')).toHaveText('4 / 4');
});



test('Mobile navigation closes with Escape and core workspaces fit a 360px viewport', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');

  const menuButton = page.locator('#mobileMenu');
  const sidebar = page.locator('#sidebar');
  await menuButton.click();
  await expect(sidebar).toHaveClass(/open/);
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(sidebar).not.toHaveClass(/open/);
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');

  const destinations = ['dashboard', 'analytics', 'recommendations', 'subjects', 'planner', 'labmate', 'quizgen', 'settings'];
  for (const destination of destinations) {
    await menuButton.click();
    await expect(sidebar).toHaveClass(/open/);
    await page.locator('.nav-item[data-page="' + destination + '"]').click();
    await expect(page.locator('#pageContent')).toBeVisible();
    await expect(page.locator('.nav-item[data-page="' + destination + '"]')).toHaveClass(/active/);

    await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => page.evaluate(() => {
      const sidebarRect = document.querySelector('#sidebar')?.getBoundingClientRect();
      return sidebarRect ? Math.ceil(sidebarRect.right) : 0;
    })).toBeLessThanOrEqual(1);

    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      content: document.querySelector('#pageContent')?.scrollWidth || 0,
      contentViewport: document.querySelector('#pageContent')?.clientWidth || 0,
      overflowElements: [...document.querySelectorAll('body *')].map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName, id: element.id, className: String(element.className || '').slice(0, 90),
          text: String(element.innerText || '').slice(0, 70), title: element.title || '',
          ariaLabel: element.getAttribute('aria-label') || '',
          left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom),
          width: Math.round(rect.width), outerHTML: element.outerHTML.slice(0, 420),
          parentHTML: element.parentElement?.outerHTML.slice(0, 420) || ''
        };
      }).filter((element) => element.width && element.right > document.documentElement.clientWidth + 1).slice(0, 8)
    }));
    expect(widths.document, destination + ' document horizontal overflow: ' + JSON.stringify(widths.overflowElements)).toBeLessThanOrEqual(widths.viewport + 1);
    expect(widths.content, destination + ' content horizontal overflow').toBeLessThanOrEqual(widths.contentViewport + 1);
  }
});

test('Settings opens without runtime errors and exports a downloadable JSON backup', async ({ page }) => {
  await preparePage(page);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/');
  await page.locator('.nav-item[data-page="settings"]').click();
  await expect(page.locator('.page-heading h1')).toHaveText('ตั้งค่าและสำรองข้อมูล');
  await expect(page.locator('#exportData')).toBeVisible();
  await page.locator('#appearancePreference').selectOption('dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('.nav-item[data-page="dashboard"]').click();
  await expect(page.locator('#pageContent .welcome-row')).toBeVisible();
  await page.locator('.nav-item[data-page="settings"]').click();
  await expect(page.locator('#appearancePreference')).toHaveValue('dark');
  await expect(page.locator('.page-heading h1')).toHaveText('ตั้งค่าและสำรองข้อมูล');

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#exportData').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^medstudyflow-backup-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(page.locator('#toast')).toContainText('Export ข้อมูลแล้ว');
  expect(pageErrors).toEqual([]);
});

test('JSON backup import restores Bookmark and Mark for Review records', async ({ page }) => {
  await preparePage(page);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [],
      tasks: [],
      questions: [{
        id: '10000000-0000-4000-8000-000000000041',
        subjectId: '',
        topic: '__MSF_EXAM__|backup-exam|Backup%20Exam|MCQ',
        prompt: 'Which RBC has a bullseye appearance?',
        options: ['Target cell', 'Spherocyte', 'Schistocyte', 'Sickle cell'],
        answer: 0,
        explanation: 'Target cells have a bullseye appearance.',
        createdAt: 1795000000000
      }],
      attempts: [],
      bookmarks: []
    }));
  });
  await page.goto('/');
  await page.locator('.nav-item[data-page="settings"]').click();
  await expect(page.locator('.page-heading h1')).toHaveText('ตั้งค่าและสำรองข้อมูล');
  await page.locator('#importFile').setInputFiles({
    name: 'medstudyflow-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      app: 'MedStudyFlow',
      version: 1,
      bookmarks: [{
        id: '10000000-0000-4000-8000-000000000041',
        isBookmarked: true,
        markedForReview: true,
        createdAt: 1795000001000,
        updatedAt: 1795000002000
      }]
    }))
  });
  await expect(page.locator('#toast')).toContainText('นำเข้าข้อมูลสำเร็จ');
  expect(pageErrors).toEqual([]);
  await page.locator('.nav-item[data-page="quizgen"]').click();
  await page.locator('[data-action="quizgen-view"][data-view="saved"]').click();
  const savedItem = page.locator('.saved-question-card').filter({ hasText: 'Which RBC has a bullseye appearance?' });
  await expect(savedItem).toContainText('Bookmark');
  await expect(savedItem).toContainText('ต้องทบทวน');
});


test('Smart Flashcard Recommendations rank by exam weaknesses, Again lapses, and due dates', async ({ page }) => {
  const now = Date.now();
  const meta = (overrides = {}) => ({
    __msfSpacedRepetitionV1: 1,
    repetitions: 1,
    intervalDays: 3,
    easeFactor: 2.5,
    dueAt: now + 2 * 24 * 60 * 60 * 1000,
    lastReviewedAt: now - 24 * 60 * 60 * 1000,
    reviewCount: 3,
    lapses: 2,
    lastRating: 'again',
    ...overrides
  });
  const repeatedPrompt = 'Which RBC has a target appearance?';
  const q1 = {
    id: 'smart-exam-q1',
    topic: '__MSF_EXAM__|smart-exam|RBC%20Morphology|MCQ',
    prompt: repeatedPrompt,
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    answer: 0,
    explanation: 'Saved exam explanation.'
  };
  const q2 = {
    id: 'smart-exam-q2',
    topic: '__MSF_EXAM__|smart-exam|RBC%20Morphology|MCQ',
    prompt: 'Which RBC has central pallor?',
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    answer: 0,
    explanation: 'Saved exam explanation.'
  };
  const localState = {
    subjects: [{ id: 'smart-hema', name: 'Hematology' }],
    tasks: [],
    bookmarks: [],
    questions: [
      {
        id: 'smart-card-target',
        subjectId: 'smart-hema',
        topic: '__MSF_SET__|smart-rbc|RBC%20Morphology',
        prompt: repeatedPrompt,
        options: [meta()],
        answer: 0,
        explanation: 'A red blood cell with a bullseye-like central appearance.'
      },
      {
        id: 'smart-card-second',
        subjectId: 'smart-hema',
        topic: '__MSF_SET__|smart-rbc|RBC%20Morphology',
        prompt: 'Target cells have a central bullseye appearance.',
        options: [meta({ lapses: 0, dueAt: now + 10 * 24 * 60 * 60 * 1000 })],
        answer: 0,
        explanation: 'A bullseye-like appearance.'
      },
      {
        id: 'smart-card-unrelated',
        subjectId: 'smart-hema',
        topic: '__MSF_SET__|smart-wbc|WBC%20Function',
        prompt: 'Describe neutrophil granules.',
        options: [meta({ lapses: 0, dueAt: now + 10 * 24 * 60 * 60 * 1000 })],
        answer: 0,
        explanation: 'Granules contain enzymes and antimicrobial substances.'
      }
    ],
    attempts: [
      {
        id: 'smart-attempt-1', title: 'Hematology Exam', subject: 'Hematology',
        score: 0, total: 1, percent: 0, createdAt: now - 24 * 60 * 60 * 1000,
        details: [{ questionId: q1.id, topic: 'RBC Morphology', correct: false, answered: true, questionSnapshot: q1 }]
      },
      {
        id: 'smart-attempt-2', title: 'Hematology Exam', subject: 'Hematology',
        score: 0, total: 1, percent: 0, createdAt: now - 2 * 24 * 60 * 60 * 1000,
        details: [{ questionId: q1.id, topic: 'RBC Morphology', correct: false, answered: true, questionSnapshot: q1 }]
      },
      {
        id: 'smart-attempt-3', title: 'Hematology Exam', subject: 'Hematology',
        score: 1, total: 1, percent: 100, createdAt: now - 3 * 24 * 60 * 60 * 1000,
        details: [{ questionId: q2.id, topic: 'RBC Morphology', correct: true, answered: true, questionSnapshot: q2 }]
      }
    ]
  };
  await preparePage(page);
  await page.addInitScript((state) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(state));
  }, localState);
  await page.goto('/');
  await openQuizGen(page);
  await page.locator('[data-action="quizgen-view"][data-view="review"]').click();

  const panel = page.locator('.flashcard-recommendation-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.flashcard-recommendation-row')).toHaveCount(2);
  const target = panel.locator('[data-card-id="smart-card-target"]');
  await expect(target).toContainText('เคยกด Again 2 ครั้ง');
  await expect(target).toContainText('ความแม่นยำ 33% จาก 3 คำตอบ');
  await expect(target).toContainText('ตอบผิด 2 จาก 2 ครั้ง');
  await expect(panel).not.toContainText('Describe neutrophil granules.');

  await panel.locator('[data-action="flashcard-recommendation-filter"][data-filter="exam"]').click();
  await expect(panel.locator('.flashcard-recommendation-row')).toHaveCount(2);
  await expect(panel.locator('[data-filter="exam"]')).toHaveClass(/is-active/);

  await target.locator('[data-action="flashcard-recommendation-start"]').click();
  await expect(page.locator('.study-flashcard')).toContainText(repeatedPrompt);
  await expect(page.locator('.study-flashcard')).not.toContainText('Target cells have a central bullseye appearance.');
  await page.locator('[data-action="study-test-mode-enter"]').click();
  await page.locator('.study-flashcard').click();
  await expect(page.locator('.study-flashcard')).toContainText('A red blood cell with a bullseye-like central appearance.');
  await page.locator('[data-action="study-card-rate"][data-rating="good"]').click();
  await expect(page.locator('.study-result-panel')).toContainText('ทบทวนแล้ว 1 ใบ');
});


test('Intelligent Study Planner creates evidence-based sessions and keeps source task deadlines unchanged', async ({ page }) => {
  const dateKey = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  };
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const sourceDue = dateKey(tomorrow);
  const current = Date.now();
  const plannerWeekdays = [0, 1, 2, 3, 4, 5, 6];
  const examQuestion = {
    id: 'planner-exam-q1',
    subjectId: 'planner-hema',
    topic: '__MSF_EXAM__|planner-exam|RBC%20Morphology|MCQ',
    prompt: 'Which RBC has a target appearance?',
    options: ['A', 'B', 'C', 'D'],
    answer: 0,
    explanation: ''
  };
  const localState = {
    subjects: [{ id: 'planner-hema', name: 'Hematology', code: 'HEMA', description: '' }],
    tasks: [{
      id: 'planner-source-task',
      title: 'Submit RBC morphology report',
      subjectId: 'planner-hema',
      due: sourceDue,
      kind: 'งานที่ได้รับมอบหมาย',
      notes: 'Original deadline must not move.',
      done: false,
      createdAt: current - 1000
    }],
    questions: [
      {
        id: 'planner-flashcard-1',
        subjectId: 'planner-hema',
        topic: '__MSF_SET__|planner-rbc-set|RBC%20Morphology',
        prompt: 'What is a spherocyte?',
        options: [],
        answer: 0,
        explanation: 'A round red blood cell without central pallor.',
        createdAt: current - 2000
      },
      examQuestion
    ],
    attempts: [1, 2, 3].map((number) => ({
      id: 'planner-attempt-' + number,
      title: 'Hematology Practice',
      subject: 'Hematology',
      score: 0,
      total: 1,
      percent: 0,
      createdAt: current - number * 24 * 60 * 60 * 1000,
      details: [{
        questionId: examQuestion.id,
        topic: 'RBC Morphology',
        correct: false,
        answered: true,
        questionSnapshot: examQuestion
      }]
    })),
    bookmarks: []
  };
  await preparePage(page);
  await page.addInitScript((state) => {
    const seededKey = '__medstudyflow-planner-e2e-seeded';
    if (localStorage.getItem(seededKey) === '1') return;
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(state));
    localStorage.setItem(seededKey, '1');
  }, localState);
  await page.goto('/');
  await page.locator('.nav-item[data-page="planner"]').click();

  await expect(page.locator('#studyPlanSettingsForm')).toBeVisible();
  await page.locator('#studyPlanSettingsForm select[name="dailyMinutes"]').selectOption('60');
  await page.locator('#studyPlanSettingsForm input[name="availableDays"]').evaluateAll((inputs) => {
    inputs.forEach((input) => { input.checked = true; });
  });
  await page.locator('#studyPlanSettingsForm button[type="submit"]').click();

  const planRows = page.locator('.study-plan-task');
  await expect(planRows).toHaveCount(3);
  await expect(page.locator('.planner-list .planner-task')).toHaveCount(1);
  await expect(page.locator('.intelligent-study-plan')).toContainText('สร้างแผนแล้ว');
  await expect(page.locator('.intelligent-study-plan')).toContainText('ทำงาน: Submit RBC morphology report');
  await expect(page.locator('.intelligent-study-plan')).toContainText('ทบทวนหัวข้อ: RBC Morphology');
  await expect(page.locator('.intelligent-study-plan')).toContainText('ทบทวน Flashcards: RBC Morphology');

  const firstPlanId = await planRows.first().getAttribute('data-plan-task-id');
  const generatedDate = await planRows.first().locator('[data-study-plan-date]').inputValue();
  expect(plannerWeekdays).toContain(new Date(generatedDate + 'T00:00:00').getDay());

  const movedDate = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 5));
  await page.locator('[data-plan-task-id="' + firstPlanId + '"] [data-study-plan-date]').fill(movedDate);
  const movedRow = page.locator('[data-plan-task-id="' + firstPlanId + '"]');
  await expect(movedRow.locator('[data-study-plan-date]')).toHaveValue(movedDate);

  await movedRow.locator('[data-action="toggle-task"]').click();
  await expect(page.locator('.intelligent-study-plan')).toContainText('1 เสร็จแล้ว');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1')));
  expect(stored.tasks.find((task) => task.id === 'planner-source-task').due).toBe(sourceDue);
  expect(stored.tasks.filter((task) => task.kind === 'แผนอ่านหนังสือ').some((task) => task.done)).toBe(true);

  await page.reload();
  await page.locator('.nav-item[data-page="planner"]').click();
  await expect(page.locator('.study-plan-task')).toHaveCount(2);
  await expect(page.locator('.study-plan-generated')).toContainText('รายการตามแผน');
});


test('saved exam-question review clears only Mark for Review and keeps Bookmark without creating attempts or drafts', async ({ page }) => {
  const targetId = 'e2e-saved-review-target';
  const localState = {
    subjects: [],
    tasks: [],
    questions: [
      {
        id: targetId,
        subjectId: '',
        topic: '__MSF_EXAM__|single-review-exam|Review%20Only%20Exam|MCQ',
        prompt: 'Which cell produces antibodies?',
        options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
        answer: 1,
        explanation: 'Plasma cells produce antibodies.',
        createdAt: 1795000000000
      },
      {
        id: 'e2e-saved-review-other',
        subjectId: '',
        topic: '__MSF_EXAM__|single-review-exam|Review%20Only%20Exam|MCQ',
        prompt: 'This second question must not appear in a single-question review.',
        options: ['A', 'B', 'C', 'D'],
        answer: 0,
        explanation: 'Second question explanation.',
        createdAt: 1795000000001
      }
    ],
    attempts: [],
    bookmarks: [{
      id: targetId,
      isBookmarked: true,
      markedForReview: true,
      createdAt: 1795000000002,
      updatedAt: 1795000000002
    }]
  };

  await preparePage(page);
  await page.addInitScript((initialState) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(initialState));
  }, localState);
  await page.goto('/');
  await openQuizGen(page);
  await page.locator('[data-action="quizgen-view"][data-view="saved"]').click();

  const savedItem = page.locator('.saved-question-card').filter({ hasText: 'Which cell produces antibodies?' });
  await expect(savedItem).toContainText('Bookmark');
  await expect(savedItem).toContainText('ต้องทบทวน');
  await savedItem.locator('[data-action="saved-question-open"]').click();

  await expect(page.locator('.exam-page-heading')).toContainText('SINGLE QUESTION REVIEW');
  await expect(page.locator('.exam-single-question')).toHaveCount(1);
  await expect(page.locator('.exam-single-question-top')).toContainText('ข้อ 1 / 1');
  await expect(page.locator('#pageContent')).not.toContainText('This second question must not appear');
  await expect(page.locator('[data-action="exam-question-next"]')).toHaveCount(0);
  await expect(page.locator('[data-action="exam-session-submit"]')).toHaveCount(0);
  await expect(page.locator('.exam-draft-center')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]'))).toHaveLength(0);

  // Leaving without checking the answer keeps both saved flags and creates no draft.
  await exitExamSession(page);
  await expect(savedItem).toBeVisible();
  let afterExit = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1')));
  expect(afterExit.bookmarks).toHaveLength(1);
  expect(afterExit.bookmarks[0].isBookmarked).toBeTruthy();
  expect(afterExit.bookmarks[0].markedForReview).toBeTruthy();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]'))).toHaveLength(0);

  await savedItem.locator('[data-action="saved-question-open"]').click();
  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await page.locator('#examQuestionAnswerForm button[type="submit"]').click();
  await expect(page.locator('.study-answer-feedback')).toContainText('ตอบถูกต้อง');
  await expect(page.locator('.saved-question-review-complete')).toContainText('ถอนเครื่องหมาย “ต้องทบทวน” แล้ว');
  await expect(page.locator('.saved-question-review-complete')).toContainText('ไม่บันทึกเป็นประวัติการสอบ');

  const afterAnswer = await page.evaluate(() => ({
    state: JSON.parse(localStorage.getItem('medstudyflow-personal-v1')),
    drafts: JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')
  }));
  expect(afterAnswer.state.attempts).toHaveLength(0);
  expect(afterAnswer.state.bookmarks).toHaveLength(1);
  expect(afterAnswer.state.bookmarks[0].isBookmarked).toBeTruthy();
  expect(afterAnswer.state.bookmarks[0].markedForReview).toBeFalsy();
  expect(afterAnswer.drafts).toHaveLength(0);

  await exitExamSession(page);
  await expect(savedItem).toBeVisible();
  await expect(savedItem).toContainText('Bookmark');
  await expect(savedItem).not.toContainText('ต้องทบทวน');
});

test('saved Flashcard review opens only the selected card and clears Mark for Review while keeping Bookmark', async ({ page }) => {
  const targetId = 'e2e-saved-flashcard-target';
  const localState = {
    subjects: [],
    tasks: [],
    questions: [
      {
        id: targetId,
        subjectId: '',
        topic: '__MSF_SET__|single-review-cards|Single%20Review%20Cards',
        prompt: 'What is a target cell?',
        options: [],
        answer: 0,
        explanation: 'A red cell with a central bullseye appearance.',
        createdAt: 1795000000000
      },
      {
        id: 'e2e-saved-flashcard-other',
        subjectId: '',
        topic: '__MSF_SET__|single-review-cards|Single%20Review%20Cards',
        prompt: 'This second flashcard must not appear in the saved review.',
        options: [],
        answer: 0,
        explanation: 'Second flashcard answer.',
        createdAt: 1795000000001
      }
    ],
    attempts: [],
    bookmarks: [{
      id: targetId,
      isBookmarked: true,
      markedForReview: true,
      createdAt: 1795000000002,
      updatedAt: 1795000000002
    }]
  };

  await preparePage(page);
  await page.addInitScript((initialState) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(initialState));
  }, localState);
  await page.goto('/');
  await openQuizGen(page);
  await page.locator('[data-action="quizgen-view"][data-view="saved"]').click();

  const savedCard = page.locator('.saved-question-card').filter({ hasText: 'What is a target cell?' });
  await savedCard.locator('[data-action="saved-question-open"]').click();
  await expect(page.locator('.study-flashcard-navigation')).toContainText('1/1');
  await expect(page.locator('#pageContent')).not.toContainText('This second flashcard must not appear');

  await page.locator('[data-action="study-test-mode-enter"]').click();
  await page.locator('.study-flashcard').click();
  await page.locator('[data-action="study-card-rate"][data-rating="good"]').click();
  await expect(page.locator('.study-result-panel')).toBeVisible();

  const afterRating = await page.evaluate(() => ({
    state: JSON.parse(localStorage.getItem('medstudyflow-personal-v1')),
    drafts: JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')
  }));
  expect(afterRating.state.attempts).toHaveLength(0);
  expect(afterRating.state.bookmarks).toHaveLength(1);
  expect(afterRating.state.bookmarks[0].isBookmarked).toBeTruthy();
  expect(afterRating.state.bookmarks[0].markedForReview).toBeFalsy();
  expect(afterRating.drafts).toHaveLength(0);

  await page.locator('[data-action="study-session-exit"]').click();
  await expect(savedCard).toBeVisible();
  await expect(savedCard).toContainText('Bookmark');
  await expect(savedCard).not.toContainText('ต้องทบทวน');
});



test('Exam dropdown stays open and usable during a Cloud-driven state update', async ({ page }) => {
  const question = {
    id: 'e2e-cloud-menu-stability-question',
    subjectId: '',
    topic: '__MSF_EXAM__|cloud-menu-stability|Cloud%20Menu%20Stability|MCQ',
    prompt: 'Which cell produces antibodies?',
    options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
    answer: 1,
    explanation: 'Plasma cells produce antibodies.',
    createdAt: 1795000005000
  };
  await preparePage(page);
  await page.addInitScript((initialQuestion) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [initialQuestion], attempts: [], bookmarks: []
    }));
  }, question);
  await page.goto('/');
  await openQuizGen(page);

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Cloud Menu Stability' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();

  const toggle = page.locator('[data-action="exam-session-menu-toggle"]');
  await toggle.click();
  const menu = page.locator('.exam-session-menu');
  await expect(menu).toBeVisible();

  await page.evaluate(() => {
    const snapshot = window.MedStudyFlowBridge.getState();
    snapshot.tasks.push({
      id: 'e2e-cloud-change-with-menu-open', subjectId: '',
      title: 'Cloud update with exam menu open', due: '',
      kind: 'อ่านหนังสือ', notes: '', done: false, createdAt: Date.now()
    });
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });

  await expect(menu).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.locator('[data-action="exam-theme-toggle"]')).toBeVisible();
});


test('exam question workspace combines prompt and choices, shows Bookmark stars, and saves drawing tools and scratchpad strokes', async ({ page }) => {
  const questionId = 'e2e-annotation-question';
  const examQuestion = {
    id: questionId,
    subjectId: '',
    topic: '__MSF_EXAM__|exam-annotation-tools|Annotation%20Exam|MCQ',
    prompt: 'Which cell produces antibodies?',
    options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
    answer: 1,
    explanation: 'Plasma cells produce antibodies.',
    createdAt: 1795000000000
  };
  await preparePage(page);
  await page.addInitScript((question) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [question], attempts: [], bookmarks: []
    }));
  }, examQuestion);
  await page.goto('/');
  await openQuizGen(page);

  const examSet = page.locator('.quizgen-exam-card').filter({ hasText: 'Annotation Exam' });
  await examSet.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();

  const questionPanel = page.locator('.exam-question-combined');
  await expect(questionPanel).toContainText('Which cell produces antibodies?');
  await expect(questionPanel.locator('.study-answer-option')).toHaveCount(4);
  await expect(page.locator('.exam-annotation-toolbar')).toBeVisible();
  await expect(page.locator('[data-tool="transform"]')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('[data-action="question-bookmark-toggle"]').click();
  await expect(page.locator('.exam-question-jump.is-bookmarked .exam-question-star')).toHaveText('★');

  await page.locator('[data-tool="highlighter"]').click();
  const highlighterTool = page.locator('[data-tool="highlighter"]');
  await expect(highlighterTool).toHaveAttribute('aria-pressed', 'true');
  await expect(highlighterTool).toHaveCSS('border-top-color', 'rgb(154, 188, 224)');
  await expect(highlighterTool).toHaveCSS('background-color', 'rgb(234, 243, 252)');
  await page.locator('[data-tool="eraser"]').click();
  const eraserTool = page.locator('[data-tool="eraser"]');
  await expect(eraserTool).toHaveAttribute('aria-pressed', 'true');
  await expect(eraserTool).toHaveCSS('border-top-color', 'rgb(154, 188, 224)');
  await expect(eraserTool).toHaveCSS('background-color', 'rgb(234, 243, 252)');
  await page.locator('[data-tool="transform"]').click();
  await expect(page.locator('#examAnnotationCanvasHost')).not.toHaveClass(/is-drawing/);

  await page.locator('#examAnnotationColorPicker').evaluate((input) => {
    input.value = '#ff0000';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('.exam-annotation-color-swatch')).toHaveCSS('background-color', 'rgb(255, 0, 0)');

  await page.locator('[data-tool="pen"]').click();
  const mainCanvasBox = await page.locator('#examAnnotationCanvas').boundingBox();
  await page.mouse.move(mainCanvasBox.x + 70, mainCanvasBox.y + 150);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    window.__MSF_ACTIVE_CANVAS_BEFORE_REFRESH__ = document.querySelector('#examAnnotationCanvas');
    const snapshot = window.MedStudyFlowBridge.getState();
    snapshot.tasks.push({ id: 'e2e-cloud-refresh-during-draw', subjectId: '', title: 'Refresh during drawing', due: '', kind: 'อ่านหนังสือ', notes: '', done: false, createdAt: Date.now() });
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });
  expect(await page.evaluate(() => window.__MSF_ACTIVE_CANVAS_BEFORE_REFRESH__ === document.querySelector('#examAnnotationCanvas'))).toBeTruthy();
  await page.waitForTimeout(1200);
  await page.mouse.move(mainCanvasBox.x + 170, mainCanvasBox.y + 190, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => {
    const records = JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]');
    return records[0]?.draft?.annotationsByQuestion?.['e2e-annotation-question']?.length || 0;
  })).toBe(1);

  await page.locator('[data-action="exam-add-space"]').click();
  const scratchpadPanel = page.locator('#examScratchpadPanel');
  await expect(scratchpadPanel).toBeVisible();
  await expect(scratchpadPanel.locator('.exam-scratchpad-paper')).toHaveCSS('background-image', 'none');

  // Transform mode moves the floating scratchpad from any point on the paper.
  await page.locator('[data-tool="transform"]').click();
  const paperBeforeMove = await scratchpadPanel.locator('.exam-scratchpad-paper').boundingBox();
  const panelBeforeMove = await scratchpadPanel.boundingBox();
  await page.mouse.move(paperBeforeMove.x + paperBeforeMove.width / 2, paperBeforeMove.y + paperBeforeMove.height / 2);
  await page.mouse.down();
  await page.mouse.move(paperBeforeMove.x + paperBeforeMove.width / 2 + 65, paperBeforeMove.y + paperBeforeMove.height / 2 + 35, { steps: 5 });
  await page.mouse.up();
  const panelAfterMove = await scratchpadPanel.boundingBox();
  expect(panelAfterMove.x).toBeGreaterThan(panelBeforeMove.x + 40);
  expect(panelAfterMove.y).toBeGreaterThan(panelBeforeMove.y + 15);

  // Check Dark Mode controls before maximizing, then inspect the floating toolbar dock.
  await page.locator('[data-action="exam-session-menu-toggle"]').click();
  await page.locator('[data-action="exam-theme-toggle"]').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const selectedTransform = page.locator('.exam-annotation-toolbar [data-tool="transform"]');
  await expect(selectedTransform).toHaveAttribute('aria-pressed', 'true');
  await expect(selectedTransform).toHaveCSS('border-top-color', 'rgb(128, 97, 159)');
  await expect(selectedTransform).toHaveCSS('background-color', 'rgba(198, 160, 232, 0.16)');
  await expect(selectedTransform).toHaveCSS('color', 'rgb(198, 160, 232)');
  await page.locator('[data-action="exam-space-maximize"]').click();
  await expect(scratchpadPanel).toHaveClass(/is-maximized/);
  const darkScratchpadSurface = await page.evaluate(() => {
    const panel = document.querySelector('#examScratchpadPanel');
    const dock = panel.querySelector('.exam-scratchpad-toolbar-dock');
    const toolbar = dock.querySelector('.exam-annotation-toolbar');
    const paper = panel.querySelector('.exam-scratchpad-paper');
    const buttons = [...panel.querySelectorAll('.exam-scratchpad-titlebar button')];
    return {
      paperLines: getComputedStyle(paper).backgroundImage,
      dockBackground: getComputedStyle(dock).backgroundColor,
      dockBorder: getComputedStyle(dock).borderTopWidth,
      toolbarBackground: getComputedStyle(toolbar).backgroundColor,
      titleButtonBackgrounds: buttons.map((button) => getComputedStyle(button).backgroundColor),
      dockZ: Number(getComputedStyle(dock).zIndex),
      canvasZ: Number(getComputedStyle(panel.querySelector('.exam-scratchpad-canvas-wrap')).zIndex)
    };
  });
  expect(darkScratchpadSurface.paperLines).toBe('none');
  expect(darkScratchpadSurface.dockBackground).toBe('rgba(0, 0, 0, 0)');
  expect(darkScratchpadSurface.dockBorder).toBe('0px');
  expect(darkScratchpadSurface.toolbarBackground).not.toBe('rgb(255, 255, 255)');
  expect(darkScratchpadSurface.titleButtonBackgrounds.every((color) => color !== 'rgb(255, 255, 255)')).toBeTruthy();
  expect(darkScratchpadSurface.dockZ).toBeGreaterThan(darkScratchpadSurface.canvasZ);

  await page.locator('[data-action="exam-space-maximize"]').click();
  await expect(scratchpadPanel).not.toHaveClass(/is-maximized/);

  // Pen, Highlighter and Eraser keep the original header-only drag behavior.
  for (const tool of ['pen', 'highlighter', 'eraser']) {
    await page.locator('[data-tool="' + tool + '"]').click();
    const panelBeforeHeaderDrag = await scratchpadPanel.boundingBox();
    const titlebarBox = await scratchpadPanel.locator('[data-scratchpad-drag-handle]').boundingBox();
    const startX = titlebarBox.x + Math.min(60, titlebarBox.width * 0.25);
    const startY = titlebarBox.y + titlebarBox.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 42, startY + 24, { steps: 4 });
    await page.mouse.up();
    const panelAfterHeaderDrag = await scratchpadPanel.boundingBox();
    expect(panelAfterHeaderDrag.x).toBeGreaterThan(panelBeforeHeaderDrag.x + 25);
    expect(panelAfterHeaderDrag.y).toBeGreaterThan(panelBeforeHeaderDrag.y + 10);
  }

  // Drawing on the paper in Pen mode must remain drawing, not panel movement.
  await page.locator('[data-tool="pen"]').click();
  const panelBeforeStroke = await scratchpadPanel.boundingBox();
  const scratchCanvasBox = await page.locator('#examScratchpadCanvas').boundingBox();
  await page.mouse.move(scratchCanvasBox.x + 50, scratchCanvasBox.y + 50);
  await page.mouse.down();
  await page.mouse.move(scratchCanvasBox.x + 140, scratchCanvasBox.y + 100, { steps: 5 });
  await page.mouse.up();
  const panelAfterStroke = await scratchpadPanel.boundingBox();
  expect(Math.abs(panelAfterStroke.x - panelBeforeStroke.x)).toBeLessThan(1);
  expect(Math.abs(panelAfterStroke.y - panelBeforeStroke.y)).toBeLessThan(1);

  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft || null);
  expect(draft.annotationTool).toBe('pen');
  expect(draft.annotationColor).toBe('#ff0000');
  expect(draft.annotationsByQuestion[questionId]).toHaveLength(1);
  expect(draft.scratchpadStrokes).toHaveLength(1);
  expect(draft.scratchpadOpen).toBeTruthy();

  await page.locator('[data-action="exam-space-close"]').click();
  await expect(page.locator('#examScratchpadPanel')).toHaveCount(0);
});


test('Flashcard confidence rating buttons align on one row', async ({ page }) => {
  const card = {
    id: 'e2e-flashcard-rating-alignment',
    subjectId: '',
    topic: '__MSF_SET__|rating-alignment|Rating%20Alignment',
    prompt: 'What is the main function of neutrophils?',
    options: [],
    answer: 0,
    explanation: 'They are first-line phagocytes in acute inflammation.',
    createdAt: 1795000001000
  };
  await preparePage(page);
  await page.addInitScript((initialCard) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [initialCard], attempts: [], bookmarks: []
    }));
  }, card);
  await page.goto('/');
  await openQuizGen(page);
  const setCard = page.locator('.quizgen-flashcard-card').filter({ hasText: 'Rating Alignment' });
  await setCard.locator('[data-action="study-set-start"]').click();
  if (await page.locator('.study-flashcard').count() === 0) {
    await page.locator('[data-action="study-set-start-all"]').click();
  }
  await page.locator('[data-action="study-test-mode-enter"]').click();
  const ratings = ['again', 'hard', 'good', 'easy'].map((rating) =>
    page.locator('[data-action="study-card-rate"][data-rating="' + rating + '"]')
  );
  const bounds = await Promise.all(ratings.map((button) => button.boundingBox()));
  expect(bounds.every(Boolean)).toBeTruthy();
  expect(Math.max(...bounds.map((box) => box.y)) - Math.min(...bounds.map((box) => box.y))).toBeLessThan(1);
  expect(new Set(bounds.map((box) => Math.round(box.height))).size).toBe(1);
});

test('Timed exam uses HH:MM:SS, a compact menu, hidden helper copy, and icon-only annotation tools', async ({ page }) => {
  const questions = Array.from({ length: 12 }, (_, index) => ({
    id: 'e2e-timed-polish-' + (index + 1),
    subjectId: '',
    topic: '__MSF_EXAM__|timed-polish|Timed%20Polish|MCQ',
    prompt: 'Timed polish question ' + (index + 1),
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    answer: 0,
    explanation: 'Timed polish explanation.',
    createdAt: 2000 + index
  }));
  await preparePage(page);
  await page.addInitScript((initialQuestions) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: initialQuestions, attempts: [], bookmarks: []
    }));
  }, questions);
  await page.goto('/');
  await openQuizGen(page);
  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Timed Polish' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('#quizgenExamDuration').selectOption('30');
  const practiceLaunchOption = page.locator('.quizgen-launch-option:not(.timed-option)');
  const timedLaunchOption = page.locator('.quizgen-launch-option.timed-option');
  const timeDurationSelect = timedLaunchOption.locator('#quizgenExamDuration');
  const timeCopy = timedLaunchOption.locator('.quizgen-launch-time-copy');
  await expect(timedLaunchOption.locator('.quizgen-launch-duration')).toHaveCount(0);
  await expect(timedLaunchOption.getByText('เวลาสอบ', { exact: true })).toHaveCount(0);
  await expect(timedLaunchOption.locator(':scope > #quizgenExamDuration')).toHaveCount(1);
  await expect(timeDurationSelect).toHaveAttribute('aria-label', 'เวลาสอบ');
  const readFill = (locator) => locator.evaluate((node) => getComputedStyle(node).backgroundColor);
  const settleHover = () => page.waitForTimeout(220);
  const brightness = (color) => color.match(/[\d.]+/g).slice(0, 3).reduce((sum, channel) => sum + Number(channel), 0);

  await page.locator('.quizgen-launch-head h2').hover();
  await settleHover();
  const lightIdleTimedFill = await readFill(timedLaunchOption);
  const lightIdleSelectFill = await readFill(timeDurationSelect);
  await practiceLaunchOption.hover();
  await settleHover();
  const lightPracticeHoverFill = await readFill(practiceLaunchOption);

  // Hovering the parent Timed Exam block makes the actual time dropdown match it.
  await timeCopy.hover();
  await settleHover();
  expect(await readFill(timedLaunchOption)).toBe(lightPracticeHoverFill);
  expect(await readFill(timeDurationSelect)).toBe(lightPracticeHoverFill);

  // Hovering directly on the 30-minute (or other) select deepens only that control.
  await timeDurationSelect.hover();
  await settleHover();
  const lightDirectSelectFill = await readFill(timeDurationSelect);
  expect(await readFill(timedLaunchOption)).toBe(lightPracticeHoverFill);
  expect(lightDirectSelectFill).not.toBe(lightPracticeHoverFill);
  expect(brightness(lightDirectSelectFill)).toBeLessThan(brightness(lightPracticeHoverFill));

  // Moving back to the parent preserves the parent's hover and restores the select tint.
  await timeCopy.hover();
  await settleHover();
  expect(await readFill(timedLaunchOption)).toBe(lightPracticeHoverFill);
  expect(await readFill(timeDurationSelect)).toBe(lightPracticeHoverFill);
  await page.locator('.quizgen-launch-head h2').hover();
  await settleHover();
  expect(await readFill(timedLaunchOption)).toBe(lightIdleTimedFill);
  expect(await readFill(timeDurationSelect)).toBe(lightIdleSelectFill);

  // The launch modal backdrop intentionally sits above the topbar, so change
  // the theme through the same preference controller while the modal is open.
  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  const sidebarDecoration = page.locator('#sidebar > .sidebar-decoration');
  const darkSidebarArtwork = sidebarDecoration.locator('.sidebar-decoration-art-dark');
  const lightSidebarArtwork = sidebarDecoration.locator('.sidebar-decoration-art-light');
  await expect.poll(() => darkSidebarArtwork.evaluate((image) => getComputedStyle(image).opacity)).toBe('1');
  await expect.poll(() => lightSidebarArtwork.evaluate((image) => getComputedStyle(image).opacity)).toBe('0');
  expect(await darkSidebarArtwork.evaluate((image) => getComputedStyle(image).position)).toBe('absolute');
  expect(await darkSidebarArtwork.evaluate((image) => getComputedStyle(image).objectFit)).toBe('fill');
  expect(await page.evaluate(async () => (await fetch('./sidebar-background-dark.svg')).ok)).toBeTruthy();
  await page.locator('.quizgen-launch-head h2').hover();
  await settleHover();
  const darkIdleTimedFill = await readFill(timedLaunchOption);
  const darkIdleSelectFill = await readFill(timeDurationSelect);
  await practiceLaunchOption.hover();
  await settleHover();
  const darkPracticeHoverFill = await readFill(practiceLaunchOption);
  await timeCopy.hover();
  await settleHover();
  expect(await readFill(timedLaunchOption)).toBe(darkPracticeHoverFill);
  expect(await readFill(timeDurationSelect)).toBe(darkPracticeHoverFill);
  await timeDurationSelect.hover();
  await settleHover();
  const darkDirectSelectFill = await readFill(timeDurationSelect);
  expect(await readFill(timedLaunchOption)).toBe(darkPracticeHoverFill);
  expect(darkDirectSelectFill).not.toBe(darkPracticeHoverFill);
  expect(brightness(darkDirectSelectFill)).toBeLessThan(brightness(darkPracticeHoverFill));
  await timeCopy.hover();
  await settleHover();
  expect(await readFill(timedLaunchOption)).toBe(darkPracticeHoverFill);
  expect(await readFill(timeDurationSelect)).toBe(darkPracticeHoverFill);
  await page.locator('.quizgen-launch-head h2').hover();
  await settleHover();
  expect(await readFill(timedLaunchOption)).toBe(darkIdleTimedFill);
  expect(await readFill(timeDurationSelect)).toBe(darkIdleSelectFill);

  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('light'));
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.locator('[data-action="exam-launch-timed"]').click();

  await expect(page.locator('#examCountdown')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(page.locator('#pageContent')).not.toContainText('ทำทีละข้อและย้อนกลับมาแก้คำตอบได้');
  await expect(page.locator('#pageContent')).not.toContainText('คำตอบจะถูกเก็บไว้เมื่อเลือกหรือพิมพ์');
  await expect(page.locator('#pageContent')).not.toContainText('ความคืบหน้าการทำข้อสอบ');
  await expect(page.locator('#pageContent')).not.toContainText('กำลังทำข้อ');
  await expect(page.locator('.exam-question-grid .exam-question-jump')).toHaveCount(10);

  const menuToggle = page.locator('[data-action="exam-session-menu-toggle"]');
  await expect(menuToggle).toBeVisible();
  await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
  await menuToggle.click();
  await expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.exam-session-menu')).toContainText('เต็มจอ');
  await expect(page.locator('.exam-session-menu')).toContainText('ออกจากข้อสอบ');
  const toolbar = page.locator('.exam-annotation-toolbar');
  await expect(toolbar.locator('[data-tool="transform"]')).toBeVisible();
  await expect(toolbar.locator('[data-tool="transform"]')).toHaveAttribute('aria-label', 'Transform');
  await expect(toolbar.locator('[data-tool="transform"]')).toHaveText('');
  await expect(toolbar.locator('[data-tool="pen"]')).toHaveText('');
  await expect(toolbar.locator('[data-tool="highlighter"]')).toHaveText('');
  await expect(toolbar.locator('[data-tool="eraser"]')).toHaveText('');
  await expect(toolbar.locator('[data-action="exam-annotation-color-open"]')).toHaveText('');
  await expect(toolbar.locator('[data-action="exam-add-space"]')).toContainText('Add Space');

  const fiveToolSelectors = [
    '[data-tool="transform"]',
    '[data-tool="pen"]',
    '[data-tool="highlighter"]',
    '[data-tool="eraser"]',
    '[data-action="exam-annotation-color-open"]'
  ];
  const readIdleToolStyles = () => page.evaluate((selectors) => selectors.map((selector) => {
    const style = getComputedStyle(document.querySelector('.exam-annotation-toolbar ' + selector));
    return {
      backgroundColor: style.backgroundColor,
      borderColor: style.borderTopColor,
      boxShadow: style.boxShadow
    };
  }), fiveToolSelectors);
  const isInvisibleToolBlock = (style) =>
    style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
    style.borderColor === 'rgba(0, 0, 0, 0)' &&
    style.boxShadow === 'none';
  const addSpace = toolbar.locator('[data-action="exam-add-space"]');
  const readAddSpaceStyle = () => addSpace.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      backgroundColor: style.backgroundColor,
      borderColor: style.borderTopColor,
      borderRadius: style.borderTopLeftRadius,
      minWidth: style.minWidth,
      padding: style.padding
    };
  });
  const addSpaceLightStyle = await readAddSpaceStyle();
  const isVisibleAddSpaceBlock = (style) =>
    style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
    style.borderColor !== 'rgba(0, 0, 0, 0)';
  expect(isVisibleAddSpaceBlock(addSpaceLightStyle)).toBeTruthy();
  expect((await readIdleToolStyles()).every(isInvisibleToolBlock)).toBeTruthy();

  await toolbar.locator('[data-tool="pen"]').hover();
  await expect.poll(async () => {
    const style = (await readIdleToolStyles())[1];
    return style.backgroundColor !== 'rgba(0, 0, 0, 0)';
  }).toBeTruthy();
  await page.locator('.exam-page-heading h1').hover();
  await expect.poll(async () => (await readIdleToolStyles()).every(isInvisibleToolBlock)).toBeTruthy();

  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('.exam-page-heading h1').hover();
  console.log('Exam Tools dark idle styles:', JSON.stringify(await readIdleToolStyles()));
  await expect.poll(async () => (await readIdleToolStyles()).every(isInvisibleToolBlock)).toBeTruthy();
  const addSpaceDarkStyle = await readAddSpaceStyle();
  expect(isVisibleAddSpaceBlock(addSpaceDarkStyle)).toBeTruthy();
  // Add Space keeps its original sizing in both themes; its theme-specific
  // colors are intentionally not forced to match between Light and Dark.
  expect(addSpaceDarkStyle.borderRadius).toBe(addSpaceLightStyle.borderRadius);
  expect(addSpaceDarkStyle.minWidth).toBe(addSpaceLightStyle.minWidth);
  expect(addSpaceDarkStyle.padding).toBe(addSpaceLightStyle.padding);
  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('light'));
  await expect(page.locator('html')).not.toHaveClass(/dark/);

  await menuToggle.click();
  await page.locator('.exam-page-heading h1').click();
  await expect(page.locator('#examSessionMenu')).toHaveCount(0);
  await page.locator('[data-action="exam-question-picker-open"]').click();
  const statusLegend = page.locator('.exam-question-picker-modal .exam-navigation-legend');
  await expect(statusLegend).toBeVisible();

  const readExamAppearance = () => page.evaluate(() => {
    const main = document.querySelector('.main-area');
    const content = document.querySelector('#pageContent');
    const timer = document.querySelector('#examCountdown');
    const legend = document.querySelector('.exam-question-picker-modal .exam-navigation-legend');
    const pseudo = getComputedStyle(document.body, '::before');
    const timerStyle = getComputedStyle(timer);
    const label = (name) => {
      const item = legend.querySelector('.legend-' + name).parentElement;
      const swatch = legend.querySelector('.legend-' + name);
      return {
        text: getComputedStyle(item).color,
        swatch: getComputedStyle(swatch).backgroundColor,
        glow: getComputedStyle(swatch).boxShadow
      };
    };
    return {
      background: pseudo.backgroundImage,
      backgroundPositioning: pseudo.position,
      contentBackground: getComputedStyle(content).backgroundColor,
      contentBackgroundImage: getComputedStyle(content).backgroundImage,
      timerBackground: timerStyle.backgroundColor,
      timerBorderWidth: timerStyle.borderTopWidth,
      timerBoxShadow: timerStyle.boxShadow,
      viewportWidth: window.innerWidth,
      mainLeft: main.getBoundingClientRect().left,
      mainWidth: main.getBoundingClientRect().width,
      current: label('current'),
      answered: label('answered'),
      review: label('review'),
      currentQuestionNumber: getComputedStyle(document.querySelector('.exam-question-picker-modal .exam-question-jump.is-current')).color
    };
  });
  const lightAppearance = await readExamAppearance();
  expect(lightAppearance.background).toContain('radial-gradient');
  expect(lightAppearance.background).toContain('linear-gradient');
  expect(lightAppearance.backgroundPositioning).toBe('fixed');
  expect(lightAppearance.contentBackground).toBe('rgba(0, 0, 0, 0)');
  expect(lightAppearance.contentBackgroundImage).toBe('none');
  expect(lightAppearance.timerBackground).toBe('rgba(0, 0, 0, 0)');
  expect(lightAppearance.timerBorderWidth).toBe('0px');
  expect(lightAppearance.timerBoxShadow).toBe('none');
  expect(lightAppearance.mainLeft).toBe(0);
  expect(lightAppearance.mainWidth).toBeGreaterThanOrEqual(lightAppearance.viewportWidth - 1);
  expect(lightAppearance.current.text).toBe('rgb(121, 86, 138)');
  expect(lightAppearance.answered.text).toBe('rgb(63, 117, 95)');
  expect(lightAppearance.review.text).toBe('rgb(141, 109, 67)');
  expect(lightAppearance.current.swatch).toBe('rgb(169, 132, 184)');
  expect(lightAppearance.currentQuestionNumber).toBe('rgb(121, 86, 138)');

  await page.locator('[data-exam-question-picker-backdrop]').click({ position: { x: 6, y: 6 } });
  await page.locator('[data-action="exam-session-menu-toggle"]').click();
  await page.locator('[data-action="exam-theme-toggle"]').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('.exam-page-heading h1').click();
  await expect(page.locator('#examSessionMenu')).toHaveCount(0);
  await page.locator('[data-action="exam-question-picker-open"]').click();
  await expect(page.locator('.exam-question-picker-modal .exam-navigation-legend')).toBeVisible();
  const darkAppearance = await readExamAppearance();
  expect(darkAppearance.background).toContain('radial-gradient');
  expect(darkAppearance.background).toContain('linear-gradient');
  expect(darkAppearance.background).not.toBe(lightAppearance.background);
  expect(darkAppearance.backgroundPositioning).toBe('fixed');
  expect(darkAppearance.contentBackground).toBe('rgba(0, 0, 0, 0)');
  expect(darkAppearance.contentBackgroundImage).toBe('none');
  expect(darkAppearance.timerBackground).toBe('rgba(0, 0, 0, 0)');
  expect(darkAppearance.timerBorderWidth).toBe('0px');
  expect(darkAppearance.timerBoxShadow).toBe('none');
  expect(darkAppearance.mainLeft).toBe(0);
  expect(darkAppearance.mainWidth).toBeGreaterThanOrEqual(darkAppearance.viewportWidth - 1);
  expect(darkAppearance.currentQuestionNumber).toBe('rgb(216, 196, 232)');
  expect(darkAppearance.current.glow).not.toBe('none');
  expect(darkAppearance.answered.glow).not.toBe('none');
  expect(darkAppearance.review.glow).not.toBe('none');
  expect(darkAppearance.current.text).toBe('rgb(216, 196, 232)');
  expect(darkAppearance.answered.text).toBe('rgb(160, 222, 199)');
  expect(darkAppearance.review.text).toBe('rgb(233, 204, 159)');
});


test('Typed MCQ builder accepts A-E and 1-5 labels, stores five choices, and hides choice prefixes during exams', async ({ page }) => {
  const rawText = [
    '[MCQ]',
    'QUESTION: Which cell is the main antibody-producing cell?',
    'A: Neutrophil',
    'B: Plasma cell',
    'C: Basophil',
    'D: Eosinophil',
    'E: Monocyte',
    'ANSWER: B',
    'EXPLANATION: Plasma cells produce antibodies.',
    '',
    '[MCQ]',
    'QUESTION: Which cell is the main antibody-producing cell in numeric format?',
    '1: Neutrophil',
    '2: Plasma cell',
    '3: Basophil',
    '4: Eosinophil',
    '5: Monocyte',
    'ANSWER: 2',
    'EXPLANATION: Plasma cells produce antibodies.'
  ].join('\n');
  const expected = {
    'Which cell is the main antibody-producing cell?': {
      options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil', 'Monocyte'],
      answer: 1
    },
    'Which cell is the main antibody-producing cell in numeric format?': {
      options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil', 'Monocyte'],
      answer: 1
    }
  };

  await preparePage(page);
  await page.goto('/');
  await openQuizGen(page);
  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-exam"]').click();
  await page.locator('#examSetImportForm input[name="title"]').fill('Five Choice Formats');
  await page.locator('#examSetImportForm textarea[name="rawText"]').fill(rawText);
  await page.locator('#examSetImportForm button[type="submit"]').click();

  const draftCards = page.locator('.exam-draft-card');
  await expect(draftCards).toHaveCount(2);
  await expect(draftCards.nth(0).locator('.exam-preview-options li')).toHaveCount(5);
  await expect(draftCards.nth(1).locator('.exam-preview-options li')).toHaveCount(5);
  await page.locator('[data-action="exam-set-save"]').click();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}'));
  const storedByPrompt = Object.fromEntries((stored.questions || []).map((question) => [question.prompt, question]));
  for (const [prompt, detail] of Object.entries(expected)) {
    expect(storedByPrompt[prompt].options).toEqual(detail.options);
    expect(storedByPrompt[prompt].answer).toBe(detail.answer);
  }

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Five Choice Formats' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();

  for (let index = 0; index < 2; index += 1) {
    const prompt = (await page.locator('.exam-question-combined-top h2').textContent()).trim();
    const detail = expected[prompt];
    expect(detail).toBeTruthy();
    const choiceTexts = await page.locator('.study-answer-option span').allTextContents();
    expect(choiceTexts).toEqual(detail.options);
    expect(choiceTexts.every((choice) => !/^[A-E1-5][.):]\s/.test(choice))).toBeTruthy();

    await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="' + detail.answer + '"]').check();
    await page.locator('#examQuestionAnswerForm button[type="submit"]').click();
    const feedback = page.locator('.study-answer-feedback');
    await expect(feedback).toContainText(detail.options[detail.answer]);
    await expect(feedback).not.toContainText('B. ' + detail.options[detail.answer]);
    await expect(feedback).not.toContainText('2. ' + detail.options[detail.answer]);

    if (index === 0) {
      await page.locator('[data-action="exam-question-next"]').click();
    }
  }
});

test('Fullscreen scratchpad keeps annotation toolbar inside the paper frame without a separator', async ({ page }) => {
  const question = {
    id: 'e2e-scratchpad-dock-question',
    subjectId: '',
    topic: '__MSF_EXAM__|scratchpad-dock|Scratchpad%20Dock|MCQ',
    prompt: 'Which cell produces antibodies?',
    options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
    answer: 1,
    explanation: 'Plasma cells produce antibodies.',
    createdAt: 1795000002000
  };
  await preparePage(page);
  await page.addInitScript((initialQuestion) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [initialQuestion], attempts: [], bookmarks: []
    }));
  }, question);
  await page.goto('/');
  await openQuizGen(page);

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Scratchpad Dock' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();

  await expect(page.locator('.exam-annotation-toolbar')).toBeVisible();
  await page.locator('[data-action="exam-question-picker-open"]').click();
  await expect(page.locator('.exam-question-picker-modal')).toBeVisible();
  await expect(page.locator('.exam-annotation-toolbar')).toHaveCount(0);
  await expect(page.locator('#examAnnotationCanvasHost')).toHaveCount(0);
  await page.locator('[data-action="exam-question-picker-close"]').click();
  await expect(page.locator('.exam-annotation-toolbar')).toBeVisible();

  const toolbar = page.locator('.exam-annotation-toolbar');
  const transformButton = toolbar.locator('[data-tool="transform"]');
  const transformBounds = await transformButton.boundingBox();
  const transformIconBounds = await transformButton.locator('svg').boundingBox();
  expect(transformBounds).toBeTruthy();
  expect(transformIconBounds).toBeTruthy();
  expect(transformIconBounds.x).toBeGreaterThanOrEqual(transformBounds.x);
  expect(transformIconBounds.y).toBeGreaterThanOrEqual(transformBounds.y);
  expect(transformIconBounds.x + transformIconBounds.width).toBeLessThanOrEqual(transformBounds.x + transformBounds.width + 0.5);
  expect(transformIconBounds.y + transformIconBounds.height).toBeLessThanOrEqual(transformBounds.y + transformBounds.height + 0.5);

  const addSpaceButton = toolbar.locator('[data-action="exam-add-space"]');
  const addSpaceBounds = await addSpaceButton.boundingBox();
  expect(addSpaceBounds.width / addSpaceBounds.height).toBeGreaterThan(1.8);
  await addSpaceButton.click();

  const scratchpad = page.locator('#examScratchpadPanel');
  await expect(scratchpad).toBeVisible();
  await page.locator('[data-action="exam-space-maximize"]').click();
  await expect(scratchpad).toHaveClass(/is-maximized/);
  await expect(page.locator('body')).toHaveClass(/exam-scratchpad-maximized/);
  const viewport = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const maximizedBounds = await scratchpad.boundingBox();
  expect(maximizedBounds).toBeTruthy();
  expect(Math.abs(maximizedBounds.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(maximizedBounds.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(maximizedBounds.width - viewport.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(maximizedBounds.height - viewport.height)).toBeLessThanOrEqual(1);

  const titlebar = scratchpad.locator('.exam-scratchpad-titlebar');
  const paper = scratchpad.locator('.exam-scratchpad-paper');
  const dock = paper.locator('.exam-scratchpad-toolbar-dock');
  const dockToolbar = dock.locator('.exam-annotation-toolbar');
  const canvasWrap = paper.locator('.exam-scratchpad-canvas-wrap');
  await expect(titlebar).toBeVisible();
  await expect(paper).toBeVisible();
  await expect(dock).toBeVisible();
  await expect(dockToolbar).toBeVisible();
  await expect(dockToolbar.locator('[data-tool="transform"]')).toBeVisible();
  await expect(dockToolbar.locator('[data-tool="pen"]')).toBeVisible();
  await expect(canvasWrap).toBeVisible();
  await expect(page.locator('#pageContent > .exam-annotation-toolbar')).toHaveCount(0);
  const titlebarBounds = await titlebar.boundingBox();
  const paperBounds = await paper.boundingBox();
  const dockBounds = await dock.boundingBox();
  const toolbarBounds = await dockToolbar.boundingBox();
  const canvasBounds = await canvasWrap.boundingBox();
  expect(Math.abs((toolbarBounds.x + toolbarBounds.width / 2) - (dockBounds.x + dockBounds.width / 2))).toBeLessThan(3);
  expect(paperBounds.y).toBeGreaterThanOrEqual(titlebarBounds.y + titlebarBounds.height - 1);
  expect(dockBounds.y).toBeGreaterThanOrEqual(paperBounds.y);
  expect(dockBounds.y + dockBounds.height).toBeLessThanOrEqual(paperBounds.y + paperBounds.height + 1);

  // The canvas spans the full paper, including the toolbar's vertical band.
  expect(Math.abs(canvasBounds.x - paperBounds.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(canvasBounds.y - paperBounds.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(canvasBounds.width - paperBounds.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(canvasBounds.height - paperBounds.height)).toBeLessThanOrEqual(1);
  expect(toolbarBounds.y).toBeGreaterThanOrEqual(canvasBounds.y);
  expect(toolbarBounds.y + toolbarBounds.height).toBeLessThanOrEqual(canvasBounds.y + canvasBounds.height + 1);
  expect(await dock.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');
  expect(await dockToolbar.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('auto');
  expect(await dockToolbar.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)');
  expect(await dock.evaluate((element) => getComputedStyle(element).borderBottomWidth)).toBe('0px');

  await dockToolbar.locator('[data-tool="pen"]').click();
  await expect(dockToolbar.locator('[data-tool="pen"]')).toHaveAttribute('aria-pressed', 'true');

  const sameLevelY = toolbarBounds.y + toolbarBounds.height / 2;
  const exposedCanvasPoint = { x: paperBounds.x + 12, y: sameLevelY };
  const toolbarHit = await page.evaluate(({ x, y }) =>
    Boolean(document.elementFromPoint(x, y)?.closest('.exam-annotation-toolbar')),
    { x: toolbarBounds.x + toolbarBounds.width / 2, y: sameLevelY }
  );
  const canvasHit = await page.evaluate(({ x, y }) =>
    document.elementFromPoint(x, y)?.id === 'examScratchpadCanvas',
    exposedCanvasPoint
  );
  expect(toolbarHit).toBeTruthy();
  expect(canvasHit).toBeTruthy();

  await page.mouse.move(exposedCanvasPoint.x, exposedCanvasPoint.y);
  await page.mouse.down();
  await page.mouse.move(exposedCanvasPoint.x + 55, exposedCanvasPoint.y + 18, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('medstudyflow-exam-drafts-v2') || '[]')?.[0]?.draft?.scratchpadStrokes?.length || 0
  )).toBe(1);
  await page.locator('[data-action="exam-space-maximize"]').click();
  await expect(scratchpad).not.toHaveClass(/is-maximized/);
  await expect(page.locator('body')).not.toHaveClass(/exam-scratchpad-maximized/);
  await expect(page.locator('#pageContent > .exam-annotation-toolbar')).toBeVisible();
  // The scratchpad remains open after leaving maximized mode.
  await expect(scratchpad).toBeVisible();
  await page.locator('[data-action="exam-space-close"]').click();
  await expect(page.locator('#examScratchpadPanel')).toHaveCount(0);

  // Add Space opens it again once it has been closed.
  await page.locator('[data-action="exam-add-space"]').click();
  await expect(page.locator('#examScratchpadPanel')).toBeVisible();
  await page.locator('[data-action="exam-space-close"]').click();
  await expect(page.locator('#examScratchpadPanel')).toHaveCount(0);
});

test('Exam dropdown menu remains above navigation and its actions are clickable', async ({ page }) => {
  const question = {
    id: 'e2e-exam-dropdown-layering',
    subjectId: '',
    topic: '__MSF_EXAM__|dropdown-layering|Dropdown%20Layering|MCQ',
    prompt: 'Which cell produces antibodies?',
    options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
    answer: 1,
    explanation: 'Plasma cells produce antibodies.',
    createdAt: 1795000003000
  };
  await preparePage(page);
  await page.addInitScript((initialQuestion) => {
    localStorage.setItem('mt-studyflow-theme', 'light');
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [initialQuestion], attempts: [], bookmarks: []
    }));
  }, question);
  await page.goto('/');
  await openQuizGen(page);
  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Dropdown Layering' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();

  const toggle = page.locator('[data-action="exam-session-menu-toggle"]');
  await toggle.click();
  const menu = page.locator('.exam-session-menu');
  await expect(menu).toBeVisible();
  const themeItem = menu.locator('[data-action="exam-theme-toggle"]');
  await expect(themeItem).toContainText('Dark Mode');
  await themeItem.click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-action="exam-theme-toggle"]')).toContainText('Light Mode');
  await menu.locator('[data-action="exam-theme-toggle"]').click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect(menu).toBeVisible();

  const actionItem = menu.locator('[data-action="exam-fullscreen-toggle"]');
  const bounds = await actionItem.boundingBox();
  const topElementIsMenu = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return Boolean(element?.closest('.exam-session-menu'));
  }, { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
  expect(topElementIsMenu).toBeTruthy();
  await actionItem.click();
  await expect(menu).toHaveCount(0);
});



test('QuizGen Personal Study Space and Create menu follow Lavender Twilight Light and Dark themes', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');
  await openQuizGen(page);

  const hero = page.locator('.quizgen-library-hero');
  const createButton = page.locator('.quizgen-create-button');
  await expect(hero).toBeVisible();
  await expect(createButton).toBeVisible();
  expect(await createButton.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('142, 61, 180');

  await createButton.click();
  const createMenu = page.locator('.quizgen-create-menu');
  await expect(createMenu).toBeVisible();
  expect(await createMenu.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');

  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(() => page.locator('html').evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--primary').trim()
  )).toBe('#C6A0E8');
  await expect.poll(() => page.locator('html').evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--primary-strong').trim()
  )).toBe('#B98AD6');
  await expect(createMenu).toHaveCSS('background-color', 'rgb(45, 61, 88)');
  await expect.poll(() => hero.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('27, 40, 64');

  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('light'));
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect.poll(() => page.locator('html').evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--primary').trim()
  )).toBe('#8E3DB4');
});

test('Exam Result replaces standalone Back and Fullscreen buttons with one circular dropdown', async ({ page }) => {
  const question = {
    id: 'e2e-exam-result-dropdown',
    subjectId: '',
    topic: '__MSF_EXAM__|result-dropdown|Result%20Dropdown|MCQ',
    prompt: 'Which cell produces antibodies?',
    options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
    answer: 1,
    explanation: 'Plasma cells produce antibodies.',
    createdAt: 1795000004000
  };
  await preparePage(page);
  await page.addInitScript((initialQuestion) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [initialQuestion], attempts: [], bookmarks: []
    }));
  }, question);
  await page.goto('/');
  await openQuizGen(page);

  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Result Dropdown' });
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await page.locator('#examQuestionAnswerForm button[type="submit"]').click();
  await page.locator('[data-action="exam-session-submit"]').click();
  await expect(page.locator('.exam-result-page-heading')).toBeVisible();

  const resultHeading = page.locator('.exam-result-page-heading');
  await expect(resultHeading.locator('[data-action="exam-fullscreen-toggle"]')).toHaveCount(0);
  await expect(page.locator('.exam-result-actions [data-action="exam-session-exit"]')).toHaveCount(0);
  const menuToggle = resultHeading.locator('[data-action="exam-session-menu-toggle"]');
  await expect(menuToggle).toBeVisible();
  await menuToggle.click();

  const menu = page.locator('.exam-result-page-heading .exam-session-menu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-action="exam-fullscreen-toggle"]')).toContainText('เต็มจอ');
  await expect(menu.locator('[data-action="exam-session-exit"]')).toContainText('กลับไปหน้าข้อสอบ');
  await menu.locator('[data-action="exam-session-exit"]').click();
  await expect(page.locator('.quizgen-exam-card').filter({ hasText: 'Result Dropdown' })).toBeVisible();
});


test('QuizGen creation menu and unsaved Flashcard and exam forms survive Cloud Sync refreshes', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await openQuizGen(page);

  // The top-level create menu must remain open if Cloud Sync replaces app state.
  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await expect(page.locator('.quizgen-create-menu')).toBeVisible();
  await page.evaluate(() => {
    const snapshot = window.MedStudyFlowBridge.getState();
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });
  await expect(page.locator('.quizgen-create-menu')).toBeVisible();

  // Flashcard input must survive a background state refresh before preview.
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  const flashcardForm = page.locator('#studySetImportForm');
  await flashcardForm.locator('input[name="title"]').fill('Cloud Refresh Flashcards');
  await flashcardForm.locator('textarea[name="rawText"]').fill(
    'Fc receptor\tAntibody-binding receptor\nPhagocytosis\tCellular ingestion'
  );
  await page.evaluate(() => {
    const snapshot = window.MedStudyFlowBridge.getState();
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });
  await expect(page.locator('.quizgen-create-modal')).toBeVisible();
  await expect(flashcardForm.locator('input[name="title"]')).toHaveValue('Cloud Refresh Flashcards');
  await expect(flashcardForm.locator('textarea[name="rawText"]')).toHaveValue(/Fc receptor/);
  await flashcardForm.locator('button[type="submit"]').click();
  await expect(page.locator('.study-draft-panel')).toContainText('ตรวจสอบรายการก่อนสร้าง');
  await expect(page.locator('.study-draft-row')).toHaveCount(2);

  // A second refresh must preserve the parsed preview and editable card rows.
  await page.evaluate(() => {
    const snapshot = window.MedStudyFlowBridge.getState();
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });
  await expect(page.locator('.quizgen-create-modal')).toBeVisible();
  await expect(page.locator('.study-draft-row')).toHaveCount(2);
  await expect(flashcardForm.locator('input[name="title"]')).toHaveValue('Cloud Refresh Flashcards');
  await page.locator('[data-action="study-set-cancel"]').click();
  await expect(page.locator('.quizgen-create-modal')).toHaveCount(0);

  // Exam form title and typed question text must also survive background refresh.
  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-exam"]').click();
  const examForm = page.locator('#examSetImportForm');
  const examText = [
    '[MCQ]',
    'QUESTION: Which cell produces antibodies?',
    'A: Neutrophil',
    'B: Plasma cell',
    'C: Basophil',
    'D: Eosinophil',
    'ANSWER: B',
    'EXPLANATION: Plasma cells produce antibodies.'
  ].join('\n');
  await examForm.locator('input[name="title"]').fill('Cloud Refresh Exam');
  await examForm.locator('textarea[name="rawText"]').fill(examText);
  await page.evaluate(() => {
    const snapshot = window.MedStudyFlowBridge.getState();
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });
  await expect(page.locator('.quizgen-create-modal')).toBeVisible();
  await expect(examForm.locator('input[name="title"]')).toHaveValue('Cloud Refresh Exam');
  await expect(examForm.locator('textarea[name="rawText"]')).toHaveValue(examText);
  await examForm.locator('button[type="submit"]').click();
  await expect(page.locator('.exam-draft-panel')).toContainText('ตรวจสอบข้อสอบก่อนบันทึก');
  await expect(page.locator('.exam-draft-card')).toHaveCount(1);

  await page.evaluate(() => {
    const snapshot = window.MedStudyFlowBridge.getState();
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });
  await expect(page.locator('.quizgen-create-modal')).toBeVisible();
  await expect(page.locator('.exam-draft-card')).toHaveCount(1);
  await expect(examForm.locator('input[name="title"]')).toHaveValue('Cloud Refresh Exam');
});



test('Cloud state refresh preserves focused form input and scroll position', async ({ page }) => {
  const subjects = Array.from({ length: 30 }, (_, index) => ({
    id: 'e2e-subject-' + index, name: 'Subject ' + (index + 1), code: 'MT ' + (index + 1), description: ''
  }));
  await preparePage(page);
  await page.addInitScript((items) => {
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: items, tasks: [], questions: [], attempts: [], bookmarks: []
    }));
  }, subjects);
  await page.goto('/');
  await page.locator('.nav-item[data-page="subjects"]').click();

  const name = page.locator('#subjectForm input[name="name"]');
  const code = page.locator('#subjectForm input[name="code"]');
  const description = page.locator('#subjectForm textarea[name="description"]');
  await name.fill('Unsaved subject name');
  await code.fill('MT 999');
  await description.fill('Unsaved notes that must remain available after a refresh.');
  await description.focus();

  await page.evaluate(() => {
    window.scrollTo = window.__MSF_NATIVE_SCROLL_TO__;
    const scroller = document.querySelector('.main-area');
    if (scroller) scroller.scrollTop = 420;
    window.scrollTo(0, 420);
    const snapshot = window.MedStudyFlowBridge.getState();
    snapshot.tasks.push({
      id: 'e2e-refresh-task', subjectId: '', title: 'Remote update while editing',
      due: '', kind: 'อ่านหนังสือ', notes: '', done: false, createdAt: Date.now()
    });
    window.MedStudyFlowBridge.replaceState(snapshot, { preserveStudySession: true });
  });

  await expect(description).toBeFocused();
  await expect(name).toHaveValue('Unsaved subject name');
  await expect(code).toHaveValue('MT 999');
  await expect(description).toHaveValue('Unsaved notes that must remain available after a refresh.');

  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(420);
  await expect(name).toHaveValue('Unsaved subject name');
  await expect(code).toHaveValue('MT 999');
  await expect(description).toHaveValue('Unsaved notes that must remain available after a refresh.');
  const scroll = await page.evaluate(() => ({
    window: window.scrollY,
    main: document.querySelector('.main-area')?.scrollTop || 0
  }));
  expect(Math.max(scroll.window, scroll.main)).toBeGreaterThan(200);
});


test('QuizGen preserves special characters, Unicode, and multiline LaTeX formulas in Flashcards and exams', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await openQuizGen(page);

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  await page.locator('#studySetTitle').fill('Unicode and Math Flashcards');
  const flashcardText = [
    'Conditional probability\t$P(A|B)=\\frac{P(A\\cap B)}{P(B)}$',
    'Hematology\tα-chain, β₂, μL × 10⁻³ → O₂ ≥ 2 and Na⁺ ≠ K⁺',
    'Dilution equation\t$$',
    '\\begin{aligned}',
    'C_1V_1 &= C_2V_2 \\\\',
    'V_1 &= \\frac{C_2V_2}{C_1}',
    '\\end{aligned}',
    '$$'
  ].join('\n');
  await page.locator('#studySetRawText').fill(flashcardText);
  await page.locator('#studySetImportForm button[type="submit"]').click();
  const flashcardDrafts = page.locator('.study-draft-row');
  await expect(flashcardDrafts).toHaveCount(3);
  await expect(flashcardDrafts.nth(0).locator('input[data-study-draft-field="term"]')).toHaveValue('Conditional probability');
  await expect(flashcardDrafts.nth(0).locator('textarea[data-study-draft-field="definition"]')).toHaveValue('$P(A|B)=\\frac{P(A\\cap B)}{P(B)}$');
  await expect(flashcardDrafts.nth(1).locator('textarea[data-study-draft-field="definition"]')).toHaveValue('α-chain, β₂, μL × 10⁻³ → O₂ ≥ 2 and Na⁺ ≠ K⁺');
  await expect(flashcardDrafts.nth(2).locator('textarea[data-study-draft-field="definition"]')).toHaveValue([
    '$$',
    '\\begin{aligned}',
    'C_1V_1 &= C_2V_2 \\\\',
    'V_1 &= \\frac{C_2V_2}{C_1}',
    '\\end{aligned}',
    '$$'
  ].join('\n'));
  await page.locator('[data-action="study-set-save"]').click();

  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}'));
  const savedCards = saved.questions.filter((question) =>
    decodeURIComponent(String(question.topic || '')).includes('Unicode and Math Flashcards')
  );
  expect(savedCards).toHaveLength(3);
  expect(savedCards[0].prompt).toBe('Conditional probability');
  expect(savedCards[0].explanation).toBe('$P(A|B)=\\frac{P(A\\cap B)}{P(B)}$');
  expect(savedCards[1].explanation).toBe('α-chain, β₂, μL × 10⁻³ → O₂ ≥ 2 and Na⁺ ≠ K⁺');
  expect(savedCards[2].explanation).toBe([
    '$$',
    '\\begin{aligned}',
    'C_1V_1 &= C_2V_2 \\\\',
    'V_1 &= \\frac{C_2V_2}{C_1}',
    '\\end{aligned}',
    '$$'
  ].join('\n'));

  const flashcardSet = page.locator('.quizgen-flashcard-card').filter({ hasText: 'Unicode and Math Flashcards' });
  await flashcardSet.locator('[data-action="study-set-start"]').click();
  await expect(page.locator('.study-flashcard')).toContainText('Conditional probability');
  await page.locator('[data-action="study-card-flip"]').click();
  await expect(page.locator('.study-flashcard')).toContainText('$P(A|B)');
  await page.locator('[data-action="study-session-exit"]').click();

  await page.locator('.quizgen-create-wrap [data-action="quizgen-create-toggle"]').click();
  await page.locator('[data-action="quizgen-create-exam"]').click();
  await page.locator('#examSetImportForm input[name="title"]').fill('Unicode and Math Exam');
  const examText = [
    '[MCQ]',
    'QUESTION: Which expression describes dilution in a β₂ sample?',
    '$$',
    'C_1V_1 = C_2V_2',
    '$$',
    'A: $C_1V_1$',
    'B: $C_2V_2$',
    'C: α-chain × 10⁻³',
    'D: μL ≥ 1',
    'ANSWER: B',
    'EXPLANATION: Rearrange the dilution equation:',
    '$$',
    'V_1 = \\frac{C_2V_2}{C_1}',
    '$$'
  ].join('\n');
  await page.locator('#examSetImportForm textarea[name="rawText"]').fill(examText);
  await page.locator('#examSetImportForm button[type="submit"]').click();
  const examDraft = page.locator('.exam-draft-card').first();
  await expect(examDraft).toContainText('β₂');
  await expect(examDraft).toContainText('C_1V_1');
  await expect(examDraft).toContainText('α-chain × 10⁻³');
  await expect(examDraft).toContainText('V_1 =');

  await page.locator('[data-action="exam-set-save"]').click();
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}'));
  const savedExamQuestion = saved.questions.find((question) => question.prompt.startsWith('Which expression describes dilution'));
  expect(savedExamQuestion).toBeTruthy();
  expect(savedExamQuestion.prompt).toContain('$$\nC_1V_1 = C_2V_2\n$$');
  expect(savedExamQuestion.options).toEqual(['$C_1V_1$', '$C_2V_2$', 'α-chain × 10⁻³', 'μL ≥ 1']);
  expect(savedExamQuestion.explanation).toContain('V_1 = \\frac{C_2V_2}{C_1}');

  const examSet = page.locator('.quizgen-exam-card').filter({ hasText: 'Unicode and Math Exam' });
  await examSet.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();
  await expect(page.locator('.exam-question-combined-top h2')).toContainText('C_1V_1');
  await expect(page.locator('.study-answer-option').filter({ hasText: '$C_2V_2$' })).toBeVisible();
  await page.locator('#examQuestionAnswerForm input[name="examAnswer"][value="1"]').check();
  await page.locator('#examQuestionAnswerForm button[type="submit"]').click();
  await expect(page.locator('.study-answer-feedback')).toContainText('$C_2V_2$');

  await expect.poll(() => page.evaluate(() => window.__MSF_MATHJAX_CALLS || 0)).toBeGreaterThan(0);
});


test('Study Planner imports selected iCalendar events and preserves user edits on re-import', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');
  await page.locator('.nav-item[data-page="planner"]').click();
  await expect(page.locator('.mcv-import-panel')).toBeVisible();

  const firstTitle = 'งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์';
  const calendar = (events, name = 'MyCourseVille E2E') => [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MedStudyFlow//MCV E2E//TH',
    'X-WR-CALNAME:' + name, ...events, 'END:VCALENDAR'
  ].join('\r\n');
  const firstFeed = calendar([
    'BEGIN:VEVENT', 'UID:e2e-thai-assignment', 'SUMMARY:' + firstTitle,
    'DESCRIPTION:รายละเอียดงานฉบับต้นทาง', 'DTSTART;VALUE=DATE:20271210', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:e2e-cancelled', 'SUMMARY:กิจกรรมที่ถูกยกเลิก',
    'STATUS:CANCELLED', 'DTSTART;VALUE=DATE:20271211', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:e2e-meeting', 'SUMMARY:ประชุมที่ไม่เลือกนำเข้า',
    'DTSTART;VALUE=DATE:20271212', 'END:VEVENT'
  ]);

  const fileInput = page.locator('#myCourseVilleIcsFile');
  await fileInput.setInputFiles({
    name: 'mycourseville-first.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(firstFeed, 'utf8')
  });
  await expect(page.locator('.mcv-event-card')).toHaveCount(3);

  const cancelledCard = page.locator('.mcv-event-card').filter({ hasText: 'กิจกรรมที่ถูกยกเลิก' });
  await expect(cancelledCard.locator('[data-mcv-event-select]')).toBeDisabled();
  await expect(cancelledCard).toContainText('ยกเลิกในต้นทาง');

  const assignmentCard = page.locator('.mcv-event-card').filter({ hasText: firstTitle });
  await assignmentCard.locator('[data-mcv-event-select]').check();
  await page.locator('[data-action="mcv-import-selected"]').click();

  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}'));
  expect(saved.tasks).toHaveLength(1);
  expect(saved.tasks[0].title).toBe(firstTitle);
  expect(saved.tasks[0].notes).toBe('รายละเอียดงานฉบับต้นทาง');
  expect(saved.tasks[0].due).toBe('2027-12-10');
  expect(saved.tasks[0].sourceMetadata.uid).toBe('e2e-thai-assignment');
  expect(saved.tasks[0].sourceMetadata.importedTitle).toBe(firstTitle);
  expect(saved.tasks[0].sourceMetadata.source).toBe('mycourseville');

  // Simulate a learner editing the task after import. These values must win over a later feed update.
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}');
    state.tasks[0].title = 'ชื่อที่ผู้ใช้แก้ไขเอง';
    state.tasks[0].notes = 'หมายเหตุส่วนตัวของผู้ใช้';
    state.tasks[0].due = '2027-12-22';
    state.tasks[0].done = true;
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify(state));
  });
  await page.reload();
  await page.locator('.nav-item[data-page="planner"]').click();

  const revisedTitle = 'งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุล (ฉบับแก้ไข)';
  const secondFeed = calendar([
    'BEGIN:VEVENT', 'UID:e2e-thai-assignment', 'SUMMARY:' + revisedTitle,
    'DESCRIPTION:รายละเอียดที่อัปเดตจาก Feed', 'DTSTART;VALUE=DATE:20271215', 'END:VEVENT'
  ]);
  await page.locator('#myCourseVilleIcsFile').setInputFiles({
    name: 'mycourseville-revised.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(secondFeed, 'utf8')
  });
  const revisedCard = page.locator('.mcv-event-card').filter({ hasText: revisedTitle });
  await expect(revisedCard).toContainText('มีอยู่แล้ว · นำเข้าซ้ำจะอัปเดต');
  await revisedCard.locator('[data-mcv-event-select]').check();
  await page.locator('[data-action="mcv-import-selected"]').click();

  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}'));
  expect(saved.tasks).toHaveLength(1);
  expect(saved.tasks[0].title).toBe('ชื่อที่ผู้ใช้แก้ไขเอง');
  expect(saved.tasks[0].notes).toBe('หมายเหตุส่วนตัวของผู้ใช้');
  expect(saved.tasks[0].due).toBe('2027-12-22');
  expect(saved.tasks[0].done).toBe(true);
  expect(saved.tasks[0].sourceMetadata.importedTitle).toBe(revisedTitle);
  expect(saved.tasks[0].sourceMetadata.appliedTitle).toBe('ชื่อที่ผู้ใช้แก้ไขเอง');

  // A later feed snapshot that omits an existing UID must not delete the task already imported.
  await page.locator('[data-action="mcv-clear-preview"]').click();
  const nextAssignment = calendar([
    'BEGIN:VEVENT', 'UID:e2e-another-assignment', 'SUMMARY:งานใหม่จากปฏิทิน',
    'DTSTART;VALUE=DATE:20271220', 'END:VEVENT'
  ]);
  await page.locator('#myCourseVilleIcsFile').setInputFiles({
    name: 'mycourseville-next.ics',
    mimeType: 'text/calendar',
    buffer: Buffer.from(nextAssignment, 'utf8')
  });
  await page.locator('.mcv-event-card').filter({ hasText: 'งานใหม่จากปฏิทิน' })
    .locator('[data-mcv-event-select]').check();
  await page.locator('[data-action="mcv-import-selected"]').click();
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('medstudyflow-personal-v1') || '{}'));
  expect(saved.tasks).toHaveLength(2);
  expect(saved.tasks.some((task) => task.title === 'ชื่อที่ผู้ใช้แก้ไขเอง')).toBe(true);
  expect(saved.tasks.some((task) => task.sourceMetadata?.uid === 'e2e-another-assignment')).toBe(true);
});


test('Blue Hour Lavender Dark Mode uses layered tokens, accessible contrast and preserves theme preference', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'dark'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);

  const palette = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const sidebar = getComputedStyle(document.querySelector('.sidebar'));
    const topbar = getComputedStyle(document.querySelector('.topbar'));
    const rgb = (value) => {
      const match = String(value).match(/#([0-9a-f]{6})/i);
      if (!match) throw new Error('Expected a six-digit hex color: ' + value);
      const number = parseInt(match[1], 16);
      return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
    };
    const luminance = (hex) => {
      const channels = rgb(hex).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const ratio = (foreground, background) => {
      const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };
    const token = (name) => root.getPropertyValue(name).trim();
    const pairs = {
      primaryOnCard: ratio(token('--text-primary'), token('--surface')),
      secondaryOnNested: ratio(token('--text-secondary'), token('--surface-secondary')),
      mutedOnCanvas: ratio(token('--text-muted'), token('--background')),
      primaryButton: ratio(token('--button-text'), token('--button-primary')),
      successStatus: ratio(token('--success'), token('--bg-success')),
      warningStatus: ratio(token('--warning'), token('--bg-warning')),
      dangerStatus: ratio(token('--danger'), token('--bg-danger')),
      infoStatus: ratio(token('--info'), token('--bg-info')),
      controlBoundary: ratio(token('--control-border'), token('--surface-secondary'))
    };
    return {
      background: token('--background'),
      sidebarToken: token('--surface-sidebar'),
      card: token('--surface'),
      nested: token('--surface-secondary'),
      elevated: token('--surface-elevated'),
      body: body.backgroundColor,
      sidebar: sidebar.backgroundImage,
      topbar: topbar.backgroundColor,
      themeColor: document.querySelector('meta[name="theme-color"]')?.content,
      pairs
    };
  });

  expect(palette.background).toBe('#101827');
  expect(palette.sidebarToken).toBe('#151F33');
  expect(palette.card).toBe('#1B2840');
  expect(palette.nested).toBe('#24334D');
  expect(palette.elevated).toBe('#2D3D58');
  expect(palette.body).toBe('rgb(16, 24, 39)');
  expect(palette.sidebar).toContain('16, 24, 39');
  expect(palette.sidebar).toContain('84, 44, 112');
  expect(palette.topbar).toBe('rgb(21, 31, 51)');
  expect(palette.themeColor).toBe('#101827');

  for (const [pair, value] of Object.entries(palette.pairs)) {
    // WCAG text pairs require 4.5:1; non-text control boundaries require 3:1.
    const minimum = pair === 'controlBoundary' ? 3 : 4.5;
    expect(value, pair + ' WCAG contrast').toBeGreaterThanOrEqual(minimum);
  }

  await page.locator('.nav-item[data-page="settings"]').click();
  await expect(page.locator('#appearancePreference')).toHaveValue('dark');
  const inputBorder = await page.locator('#appearancePreference').evaluate((element) => getComputedStyle(element).borderTopColor);
  expect(inputBorder).toBe('rgb(113, 132, 163)');

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('.nav-item[data-page="settings"]').click();
  await page.locator('#appearancePreference').selectOption('light');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect.poll(() => page.locator('meta[name="theme-color"]').getAttribute('content')).toBe('#F5F6FC');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('#appearancePreference').selectOption('system');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(() => page.locator('meta[name="theme-color"]').getAttribute('content')).toBe('#101827');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect.poll(() => page.locator('meta[name="theme-color"]').getAttribute('content')).toBe('#F5F6FC');
});


test('QuizGen matches page width, retains Dashboard block spacing, and uses readable Blue Hour Lavender tabs and answers', async ({ page }) => {
  const question = {
    id: 'e2e-blue-hour-quizgen-contrast',
    subjectId: '',
    topic: '__MSF_EXAM__|dark-mode-contrast|Dark Mode Contrast Exam|MCQ',
    prompt: 'Which cell produces antibodies?',
    options: ['Neutrophil', 'Plasma cell', 'Basophil', 'Eosinophil'],
    answer: 1,
    explanation: 'Plasma cells produce antibodies.',
    createdAt: 1795000009999
  };

  await preparePage(page);
  await page.addInitScript((initialQuestion) => {
    localStorage.setItem('mt-studyflow-theme', 'dark');
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [], tasks: [], questions: [initialQuestion], attempts: [], bookmarks: []
    }));
  }, question);
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await openQuizGen(page);

  // QuizGen must use the same available content width as the other pages.
  const width = await page.locator('.quizgen-library').evaluate((element) => {
    const parent = element.parentElement;
    const parentStyle = getComputedStyle(parent);
    return {
      actual: element.getBoundingClientRect().width,
      available: parent.clientWidth -
        parseFloat(parentStyle.paddingLeft) -
        parseFloat(parentStyle.paddingRight),
      maxWidth: getComputedStyle(element).maxWidth
    };
  });
  expect(width.maxWidth).toBe('none');
  expect(Math.abs(width.actual - width.available)).toBeLessThanOrEqual(2);

  // Every QuizGen section tab must follow the selected dark theme.
  const tabs = page.locator('.quizgen-section-tabs');
  const tabColors = await tabs.evaluate((element) => {
    const buttons = element.querySelectorAll('button');
    const badge = buttons[1]?.querySelector('span');
    return {
      background: getComputedStyle(element).backgroundColor,
      border: getComputedStyle(element).borderTopColor,
      inactiveText: getComputedStyle(buttons[1]).color,
      activeBackground: getComputedStyle(buttons[0]).backgroundColor,
      activeText: getComputedStyle(buttons[0]).color,
      badgeBackground: badge ? getComputedStyle(badge).backgroundColor : null,
      badgeText: badge ? getComputedStyle(badge).color : null
    };
  });
  expect(tabColors.background).toBe('rgb(36, 51, 77)');
  expect(tabColors.border).toBe('rgb(52, 68, 95)');
  expect(tabColors.inactiveText).toBe('rgb(186, 196, 213)');
  expect(tabColors.activeBackground).toBe('rgb(53, 39, 68)');
  expect(tabColors.activeText).toBe('rgb(198, 160, 232)');
  expect(tabColors.badgeBackground).toBe('rgb(45, 61, 88)');
  expect(tabColors.badgeText).toBe('rgb(186, 196, 213)');

  // Use a real Exam question so this checks the same option markup used in production.
  const examCard = page.locator('.quizgen-exam-card').filter({ hasText: 'Dark Mode Contrast Exam' });
  await expect(examCard).toBeVisible();
  await examCard.locator('[data-action="exam-set-continue"]').click();
  await page.locator('[data-action="exam-launch-practice"]').click();

  const firstOption = page.locator('.exam-question-combined .study-answer-option').first();
  await expect(firstOption).toBeVisible();
  await page.mouse.move(1, 1);
  const optionColors = await firstOption.evaluate((element) => ({
    label: getComputedStyle(element).color,
    text: getComputedStyle(element.querySelector('span')).color,
    background: getComputedStyle(element).backgroundColor,
    border: getComputedStyle(element).borderTopColor
  }));
  expect(optionColors.label).toBe('rgb(242, 239, 248)');
  expect(optionColors.text).toBe('rgb(242, 239, 248)');
  expect(optionColors.background).toBe('rgb(36, 51, 77)');
  expect(optionColors.border).toBe('rgb(113, 132, 163)');

  await firstOption.hover();
  await expect(firstOption).toHaveCSS('background-color', 'rgb(45, 61, 88)');
  await expect(firstOption).toHaveCSS('border-top-color', 'rgb(198, 160, 232)');
  await expect(firstOption).toHaveCSS('color', 'rgb(242, 239, 248)');

  await firstOption.locator('input').check();
  await expect(firstOption).toHaveCSS('background-color', 'rgb(53, 39, 68)');
  await expect(firstOption).toHaveCSS('border-top-color', 'rgb(198, 160, 232)');
  await expect(firstOption).toHaveCSS('color', 'rgb(242, 239, 248)');
  await expect(firstOption.locator('span')).toHaveCSS('color', 'rgb(242, 239, 248)');

  // Navigating away saves the active exam, allowing the Dashboard spacing to be checked in context.
  await page.locator('.nav-item[data-page="dashboard"]').evaluate((element) => element.click());
  await expect(page.locator('.hero-panel')).toBeVisible();
  const resumePanel = page.locator('.exam-resume-panel');
  await expect(resumePanel).toBeVisible();
  await expect(resumePanel).toContainText('EXAM IN PROGRESS');
  const dashboardGap = await page.evaluate(() => {
    const hero = document.querySelector('.hero-panel').getBoundingClientRect();
    const resume = document.querySelector('.exam-resume-panel');
    const rect = resume.getBoundingClientRect();
    return {
      marginTop: getComputedStyle(resume).marginTop,
      actualGap: rect.top - hero.bottom
    };
  });
  expect(dashboardGap.marginTop).toBe('20px');
  expect(dashboardGap.actualGap).toBeGreaterThanOrEqual(18);
});


test('QuizGen hero orbit stays behind tabs and library content in both themes and viewport sizes', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openQuizGen(page);

  for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const currentTheme = await page.evaluate(() => document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    if (currentTheme !== theme) {
      await page.locator('#themeToggle').click();
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/);
    }

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const layers = await page.evaluate(() => {
        const hero = document.querySelector('.quizgen-library-hero');
        const circle = getComputedStyle(hero, '::after');
        const tabs = document.querySelector('.quizgen-section-tabs');
        const toolbar = document.querySelector('.quizgen-library-toolbar');
        const librarySection = document.querySelector('.quizgen-library-section');
        const emptyState = document.querySelector('.quizgen-library > .quizgen-empty');
        const copy = hero.querySelector(':scope > div:first-child');
        return {
          theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
          heroIsolation: getComputedStyle(hero).isolation,
          circle: {
            position: circle.position,
            zIndex: circle.zIndex,
            top: circle.top,
            right: circle.right,
            width: circle.width,
            height: circle.height,
            borderRadius: circle.borderRadius,
            pointerEvents: circle.pointerEvents
          },
          copyZIndex: getComputedStyle(copy).zIndex,
          tabs: { position: getComputedStyle(tabs).position, zIndex: getComputedStyle(tabs).zIndex },
          toolbar: { position: getComputedStyle(toolbar).position, zIndex: getComputedStyle(toolbar).zIndex },
          section: librarySection ? {
            position: getComputedStyle(librarySection).position,
            zIndex: getComputedStyle(librarySection).zIndex
          } : null,
          empty: emptyState ? {
            position: getComputedStyle(emptyState).position,
            zIndex: getComputedStyle(emptyState).zIndex
          } : null,
          viewportWidth: document.documentElement.clientWidth,
          documentWidth: document.documentElement.scrollWidth
        };
      });

      expect(layers.theme).toBe(theme);
      expect(layers.heroIsolation).toBe('isolate');
      expect(layers.circle).toEqual({
        position: 'absolute',
        zIndex: '0',
        top: '-65px',
        right: '125px',
        width: '230px',
        height: '230px',
        borderRadius: '50%',
        pointerEvents: 'none'
      });
      expect(layers.copyZIndex).toBe('1');
      expect(layers.tabs).toEqual({ position: 'relative', zIndex: '2' });
      expect(layers.toolbar).toEqual({ position: 'relative', zIndex: '1' });
      if (layers.section) {
        expect(layers.section).toEqual({ position: 'relative', zIndex: '1' });
      }
      if (layers.empty) {
        expect(layers.empty).toEqual({ position: 'relative', zIndex: '1' });
      }
      expect(layers.documentWidth).toBeLessThanOrEqual(layers.viewportWidth + 1);
    }
  }
});


test('Lavender Twilight reference shell matches the supplied dashboard layout', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');
  await expect(page.locator('.hero-panel')).toBeVisible();

  const light = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const sidebar = document.querySelector('.sidebar');
    const topbar = document.querySelector('.topbar');
    const hero = document.querySelector('.hero-panel');
    const active = document.querySelector('.nav-item.active');
    const content = document.querySelector('.page-content');
    return {
      background: root.getPropertyValue('--background').trim(),
      primary: root.getPropertyValue('--primary').trim(),
      primaryStrong: root.getPropertyValue('--primary-strong').trim(),
      text: root.getPropertyValue('--text-primary').trim(),
      sidebarWidth: Math.round(sidebar.getBoundingClientRect().width),
      sidebarGradient: getComputedStyle(sidebar).backgroundImage,
      topbarHeight: Math.round(topbar.getBoundingClientRect().height),
      topbarColor: getComputedStyle(topbar).backgroundColor,
      activeFill: getComputedStyle(active).backgroundColor,
      activeBorder: getComputedStyle(active).borderTopColor,
      heroGradient: getComputedStyle(hero).backgroundImage,
      contentOverflow: content.scrollWidth > content.clientWidth
    };
  });
  expect(light.background).toBe('#F5F6FC');
  expect(light.primary).toBe('#8E3DB4');
  expect(light.primaryStrong).toBe('#753BA0');
  expect(light.text).toBe('#1F2E52');
  expect(light.sidebarWidth).toBe(264);
  expect(light.sidebarGradient).toContain('23, 38, 77');
  expect(light.sidebarGradient).toContain('117, 59, 160');
  expect(light.topbarHeight).toBe(62);
  expect(light.topbarColor).toBe('rgba(238, 242, 250, 0.94)');
  expect(light.activeFill).toBe('rgba(198, 160, 232, 0.2)');
  expect(light.activeBorder).toBe('rgba(218, 185, 240, 0.75)');
  expect(light.heroGradient).toContain('224, 207, 251');
  expect(light.contentOverflow).toBe(false);

  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const dark = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const sidebar = getComputedStyle(document.querySelector('.sidebar')).backgroundImage;
    const hero = getComputedStyle(document.querySelector('.hero-panel')).backgroundImage;
    return {
      background: root.getPropertyValue('--background').trim(),
      primary: root.getPropertyValue('--primary').trim(),
      sidebar,
      hero
    };
  });
  expect(dark.background).toBe('#101827');
  expect(dark.primary).toBe('#C6A0E8');
  expect(await page.locator('.sidebar').evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(264);
  expect(dark.sidebar).toContain('16, 24, 39');
  expect(dark.sidebar).toContain('84, 44, 112');
  expect(dark.hero).toContain('56, 39, 77');

  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    sidebarPosition: getComputedStyle(document.querySelector('.sidebar')).position
  }));
  expect(mobile.document).toBeLessThanOrEqual(mobile.viewport);
  expect(mobile.sidebarPosition).toBe('fixed');
});


test('Dashboard hero keeps the largest decorative ring clear of copy', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');
  await expect(page.locator('.hero-panel')).toBeVisible();

  const readRingGeometry = () => page.evaluate(() => {
    const hero = document.querySelector('.hero-panel');
    const copy = document.querySelector('.hero-copy');
    const ringStyle = getComputedStyle(hero, '::before');
    const heroRect = hero.getBoundingClientRect();
    const copyRect = copy.getBoundingClientRect();
    const borderRight = parseFloat(getComputedStyle(hero).borderRightWidth) || 0;
    return {
      display: ringStyle.display,
      right: ringStyle.right,
      ringLeft: heroRect.right - borderRight - parseFloat(ringStyle.right) - parseFloat(ringStyle.width),
      copyRight: copyRect.right
    };
  });

  for (const width of [1440, 820, 761]) {
    await page.setViewportSize({ width, height: 900 });
    const geometry = await readRingGeometry();
    expect(geometry.display).not.toBe('none');
    expect(geometry.right).toBe('-130px');
    expect(geometry.ringLeft).toBeGreaterThan(geometry.copyRight + 12);
  }

  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  for (const width of [1440, 820, 761]) {
    await page.setViewportSize({ width, height: 900 });
    const geometry = await readRingGeometry();
    expect(geometry.display).not.toBe('none');
    expect(geometry.right).toBe('-130px');
    expect(geometry.ringLeft).toBeGreaterThan(geometry.copyRight + 12);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await readRingGeometry();
  expect(mobile.display).toBe('none');

  // The orbit around the sparkle and all three labels remain unchanged.
  await expect(page.locator('.hero-orb span')).toHaveText('✦');
  await expect(page.locator('.float-note.note-a')).toContainText('Study smart');
  await expect(page.locator('.float-note.note-b')).toContainText('Lab tools');
  await expect(page.locator('.float-note.note-c')).toContainText('Practice');
});


test('Theme switching changes colors only, keeps the default application fonts, and Automatic Calendar Sync follows Dark Mode', async ({ page }) => {
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(10000);
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    // Seed defaults once only; do not overwrite preferences on page.reload().
    if (!localStorage.getItem('mt-studyflow-theme')) localStorage.setItem('mt-studyflow-theme', 'light');
    localStorage.setItem('mt-studyflow-font', 'prompt');
  });
  await page.goto('/');
  await expect(page.locator('.hero-panel')).toBeVisible();

  const captureGeometry = () => page.evaluate(() => {
    const measure = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        letterSpacing: style.letterSpacing,
        padding: style.padding,
        margin: style.margin,
        gap: style.gap,
        borderRadius: style.borderRadius,
        gridTemplateColumns: style.gridTemplateColumns
      };
    };
    return {
      body: {
        fontSize: getComputedStyle(document.body).fontSize,
        lineHeight: getComputedStyle(document.body).lineHeight,
        fontFamily: getComputedStyle(document.body).fontFamily
      },
      sidebar: measure('.sidebar'),
      topbar: measure('.topbar'),
      pageContent: measure('.page-content'),
      pageHeading: measure('.welcome-row h1'),
      welcomeContainer: measure('.welcome-row'),
      pageHeadingContainer: measure('.page-heading'),
      hero: measure('.hero-panel'),
      heroHeading: measure('.hero-copy h2'),
      stats: measure('.stats-grid'),
      statCard: measure('.stat-card'),
      dashboardPanel: measure('.dashboard-grid > .panel'),
      activeNavigation: measure('.nav-item.active'),
      pageContentChildren: [...document.querySelector('.page-content').children].map((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          tag: element.tagName,
          className: typeof element.className === 'string' ? element.className : '',
          top: Math.round(rect.top * 100) / 100,
          height: Math.round(rect.height * 100) / 100,
          bottom: Math.round(rect.bottom * 100) / 100,
          margin: style.margin,
          padding: style.padding,
          lineHeight: style.lineHeight
        };
      })
    };
  });

  // Wait for the selected web font to finish loading before measuring line boxes.
  // Theme switching must not race the font-display swap and create a false 1px delta.
  await page.evaluate(async () => {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 900))
    ]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const lightDesktop = await captureGeometry();
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.evaluate(async () => {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 900))
    ]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const darkDesktop = await captureGeometry();
  expect(darkDesktop).toEqual(lightDesktop);
  console.log('[theme-geometry] desktop parity passed');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 900))
    ]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const darkMobile = await captureGeometry();
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.evaluate(async () => {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 900))
    ]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const lightMobile = await captureGeometry();
  expect(lightMobile).toEqual(darkMobile);
  console.log('[theme-geometry] mobile parity passed');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Capture Dashboard numeric typography before navigating to Settings,
  // where Dashboard statistic cards are intentionally not mounted.
  const dashboardNumericFamily = await page.locator('.stat-card strong').first()
    .evaluate((element) => getComputedStyle(element).fontFamily);

  // Continue functional Settings and Calendar Sync assertions at desktop width;
  // the mobile drawer is intentionally off-canvas until the menu toggle is opened.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.nav-item[data-page="settings"]').click();
  await expect(page.locator('#fontPreference')).toHaveCount(0);

  const fontCheck = await page.evaluate(async () => {
    await document.fonts.ready;
    const selectors = [
      'body',
      '.page-heading h1',
      '.nav-item',
      '.btn-primary',
      '.page-content input'
    ];
    return {
      families: selectors.map((selector) => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element).fontFamily : null;
      }),
      legacyPreference: localStorage.getItem('mt-studyflow-font'),
      preset: document.documentElement.dataset.fontPreset || null
    };
  });
  for (const family of fontCheck.families) expect(family).toContain('IBM Plex Sans Thai');
  expect(dashboardNumericFamily).toContain('Inter');
  expect(fontCheck.legacyPreference).toBe(null);
  expect(fontCheck.preset).toBe(null);

  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily))
    .toContain('IBM Plex Sans Thai');
  await page.reload();
  await page.locator('.nav-item[data-page="settings"]').click();
  await expect(page.locator('#fontPreference')).toHaveCount(0);
  expect(await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily))
    .toContain('IBM Plex Sans Thai');
  expect(await page.evaluate(() => localStorage.getItem('mt-studyflow-font'))).toBe(null);

  await page.locator('.nav-item[data-page="planner"]').click();
  const autoSync = page.locator('.mcv-auto-panel');
  await expect(autoSync).toBeVisible();
  console.log('[calendar-sync] Automatic Calendar Sync panel visible');
  const calendarSurfaces = await page.evaluate(() => {
    const colors = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, color: style.color, border: style.borderTopColor };
    };
    return {
      panel: colors('.mcv-auto-panel'),
      status: colors('.mcv-auto-status'),
      input: colors('#mcvCalendarUrl'),
      subject: colors('#mcvDefaultSubject')
    };
  });
  expect(calendarSurfaces.panel.background).toBe('rgb(36, 51, 77)');
  expect(calendarSurfaces.status.background).toBe('rgb(27, 40, 64)');
  expect(calendarSurfaces.input.background).toBe('rgb(36, 51, 77)');
  expect(calendarSurfaces.subject.background).toBe('rgb(36, 51, 77)');
  for (const surface of Object.values(calendarSurfaces)) {
    expect(surface.background).not.toBe('rgb(255, 255, 255)');
    expect(surface.color).toBe('rgb(242, 239, 248)');
  }
});


test('Supplied Sidebar SVG fills the complete Sidebar in both themes and responsive drawer', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');

  const sidebar = page.locator('.sidebar');
  const decoration = page.locator('.sidebar-decoration');
  const artwork = page.locator('.sidebar-decoration-art-light');
  await expect(sidebar).toBeVisible();
  await expect(decoration).toBeAttached();
  await expect(artwork).toBeVisible();

  const inspectDecoration = () => page.evaluate(() => {
    const sidebarEl = document.querySelector('.sidebar');
    const decorationEl = sidebarEl?.querySelector('.sidebar-decoration');
    const artworkEl = sidebarEl?.querySelector(
      document.documentElement.classList.contains('dark')
        ? '.sidebar-decoration-art-dark'
        : '.sidebar-decoration-art-light'
    );
    const brand = sidebarEl?.querySelector('.brand');
    const sidebarRect = sidebarEl?.getBoundingClientRect();
    const decorationRect = decorationEl?.getBoundingClientRect();
    const artworkRect = artworkEl?.getBoundingClientRect();
    const decorationStyle = decorationEl ? getComputedStyle(decorationEl) : null;
    const artworkStyle = artworkEl ? getComputedStyle(artworkEl) : null;
    const brandStyle = brand ? getComputedStyle(brand) : null;
    const pseudo = getComputedStyle(sidebarEl, '::before');
    const round = (value) => Math.round(value * 100) / 100;

    return {
      width: round(sidebarRect?.width || 0),
      height: round(sidebarRect?.height || 0),
      decorationX: round(decorationRect?.x || 0),
      decorationY: round(decorationRect?.y || 0),
      decorationWidth: round(decorationRect?.width || 0),
      decorationHeight: round(decorationRect?.height || 0),
      artworkX: round(artworkRect?.x || 0),
      artworkY: round(artworkRect?.y || 0),
      artworkWidth: round(artworkRect?.width || 0),
      artworkHeight: round(artworkRect?.height || 0),
      position: decorationStyle?.position,
      zIndex: decorationStyle?.zIndex,
      pointerEvents: artworkStyle?.pointerEvents,
      objectFit: artworkStyle?.objectFit,
      artworkOpacity: artworkStyle?.opacity,
      artworkSrc: artworkEl?.getAttribute('src'),
      artworkComplete: artworkEl?.complete,
      artworkNaturalWidth: artworkEl?.naturalWidth,
      artworkNaturalHeight: artworkEl?.naturalHeight,
      decorationBackgroundImage: decorationStyle?.backgroundImage,
      decorationBackgroundSize: decorationStyle?.backgroundSize,
      contentZIndex: brandStyle?.zIndex,
      pseudoContent: pseudo.content,
      overflowX: getComputedStyle(sidebarEl).overflowX,
      gradient: getComputedStyle(sidebarEl).backgroundImage
    };
  });

  const light = await inspectDecoration();
  expect(light.width).toBe(264);
  expect(light.height).toBe(900);
  expect(light.decorationX).toBe(light.artworkX);
  expect(light.decorationY).toBe(light.artworkY);
  expect(light.decorationWidth).toBe(light.width);
  expect(light.decorationHeight).toBe(light.height);
  expect(light.artworkWidth).toBe(light.width);
  expect(light.artworkHeight).toBe(light.height);
  expect(light.position).toBe('absolute');
  expect(light.zIndex).toBe('0');
  expect(light.pointerEvents).toBe('none');
  expect(light.objectFit).toBe('fill');
  expect(light.contentZIndex).toBe('1');
  expect(light.pseudoContent).toBe('none');
  expect(light.overflowX).toBe('hidden');
  expect(light.gradient).toContain('23, 38, 77');

  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(() => page.locator('.sidebar-decoration-art-dark').evaluate((image) => getComputedStyle(image).opacity)).toBe('1');
  await expect.poll(() => page.locator('.sidebar-decoration-art-light').evaluate((image) => getComputedStyle(image).opacity)).toBe('0');
  const dark = await inspectDecoration();
  expect(dark.width).toBe(light.width);
  expect(dark.height).toBe(light.height);
  expect(dark.decorationWidth).toBe(dark.width);
  expect(dark.decorationHeight).toBe(dark.height);
  expect(dark.artworkWidth).toBe(dark.width);
  expect(dark.artworkHeight).toBe(dark.height);
  await expect(page.locator('.sidebar-decoration-art-dark')).toBeVisible();
  expect(dark.pointerEvents).toBe('none');
  expect(dark.artworkOpacity).toBe('1');
  expect(dark.artworkSrc).toBe('sidebar-background-dark.svg');
  expect(dark.artworkComplete).toBe(true);
  expect(dark.artworkNaturalWidth).toBe(268);
  expect(dark.artworkNaturalHeight).toBe(880);
  expect(dark.decorationBackgroundImage).toBe('none');
  expect(dark.contentZIndex).toBe('1');
  expect(dark.gradient).toContain('16, 24, 39');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#mobileMenu').click();
  await expect(sidebar).toHaveClass(/open/);
  const mobile = await inspectDecoration();
  expect(mobile.width).toBeLessThanOrEqual(310);
  expect(mobile.width).toBeGreaterThan(0);
  expect(mobile.decorationWidth).toBe(mobile.width);
  expect(mobile.decorationHeight).toBe(mobile.height);
  expect(mobile.artworkWidth).toBe(mobile.width);
  expect(mobile.artworkHeight).toBe(mobile.height);
  await page.locator('.nav-item[data-page="planner"]').click();
  await expect(page.locator('.mcv-import-panel')).toBeVisible();
  await expect(sidebar).not.toHaveClass(/open/);
});



test('No font selector is shown and the existing platform typeface remains fixed in Light and Dark Mode', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => {
    localStorage.setItem('mt-studyflow-theme', 'light');
    localStorage.setItem('mt-studyflow-font', 'prompt');
  });
  await page.goto('/');
  await page.evaluate(async () => {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 900))
    ]);
  });
  const inspectFonts = () => page.evaluate(() => {
    const selectors = ['body','.brand-name','.nav-item','.welcome-row h1','.hero-copy h2','.btn-primary'];
    return {
      ui: selectors.map((selector) => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element).fontFamily : '';
      }),
      number: getComputedStyle(document.querySelector('.stat-card strong')).fontFamily
    };
  });
  const lightFonts = await inspectFonts();
  for (const family of lightFonts.ui) expect(family).toContain('IBM Plex Sans Thai');
  expect(lightFonts.number).toContain('Inter');
  await expect(page.locator('#fontPreference')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mt-studyflow-font'))).toBe(null);

  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const darkFonts = await inspectFonts();
  for (const family of darkFonts.ui) expect(family).toContain('IBM Plex Sans Thai');
  expect(darkFonts.number).toContain('Inter');
});

test('Sidebar logo, text, spacing and navigation geometry match between Light and Dark modes', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#sidebar')).toBeVisible();
  await expect(page.locator('.sidebar-decoration-art-light')).toBeVisible();
  await expect(page.locator('#themeToggle')).toBeVisible();

  const readSidebarGeometry = () => page.evaluate(() => {
    const selectors = [
      '#sidebar',
      '#sidebar .sidebar-decoration',
      '#sidebar .brand',
      '#sidebar .brand-mark',
      '#sidebar .brand-mark img',
      '#sidebar .brand-copy',
      '#sidebar .brand-name',
      '#sidebar .brand-caption',
      '#sidebar .profile-mini',
      '#sidebar .profile-mini .avatar',
      '#sidebar .profile-name',
      '#sidebar .profile-sub',
      '#sidebar .nav-label',
      '#sidebar .main-nav',
      '#sidebar .main-nav .nav-item',
      '#sidebar .main-nav .nav-item .nav-icon',
      '#sidebar .sidebar-bottom',
      '#sidebar .offline-card',
      '#sidebar .online-dot',
      '#sidebar .offline-card strong',
      '#sidebar .offline-card small',
      '#sidebar .sidebar-bottom .nav-item',
      '#themeToggle'
    ];

    const geometry = Object.fromEntries(selectors.map((selector) => {
      const element = document.querySelector(selector);
      if (!element) return [selector, null];

      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const round = (value) => Math.round(value * 100) / 100;

      return [selector, {
        x: round(rect.x),
        y: round(rect.y),
        width: round(rect.width),
        height: round(rect.height),
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        display: style.display,
        alignItems: style.alignItems,
        gap: style.gap,
        padding: style.padding,
        margin: style.margin,
        borderWidth: style.borderWidth,
        borderRadius: style.borderRadius,
        flexBasis: style.flexBasis
      }];
    }));
    const activeArtwork = document.querySelector(
      document.documentElement.classList.contains('dark')
        ? '#sidebar .sidebar-decoration-art-dark'
        : '#sidebar .sidebar-decoration-art-light'
    );
    const artworkRect = activeArtwork?.getBoundingClientRect();
    const artworkStyle = activeArtwork ? getComputedStyle(activeArtwork) : null;
    const round = (value) => Math.round(value * 100) / 100;
    geometry['#sidebar .sidebar-decoration-art'] = activeArtwork && artworkRect ? {
      x: round(artworkRect.x),
      y: round(artworkRect.y),
      width: round(artworkRect.width),
      height: round(artworkRect.height),
      fontFamily: artworkStyle.fontFamily,
      fontSize: artworkStyle.fontSize,
      fontWeight: artworkStyle.fontWeight,
      lineHeight: artworkStyle.lineHeight,
      letterSpacing: artworkStyle.letterSpacing,
      display: artworkStyle.display,
      alignItems: artworkStyle.alignItems,
      gap: artworkStyle.gap,
      padding: artworkStyle.padding,
      margin: artworkStyle.margin,
      borderWidth: artworkStyle.borderWidth,
      borderRadius: artworkStyle.borderRadius,
      flexBasis: artworkStyle.flexBasis
    } : null;
    return geometry;
  });

  const lightGeometry = await readSidebarGeometry();

  expect(lightGeometry['#sidebar .sidebar-decoration-art'].x).toBe(0);
  expect(lightGeometry['#sidebar .sidebar-decoration-art'].y).toBe(0);
  expect(lightGeometry['#sidebar .sidebar-decoration-art'].width).toBe(264);
  expect(lightGeometry['#sidebar .sidebar-decoration-art'].height).toBe(900);
  expect(lightGeometry['#sidebar .brand-mark'].width).toBe(42);
  expect(lightGeometry['#sidebar .brand-mark'].height).toBe(42);
  expect(lightGeometry['#sidebar .profile-mini'].height).toBe(62);
  expect(lightGeometry['#themeToggle'].width).toBeGreaterThan(0);
  expect(lightGeometry['#themeToggle'].height).toBe(38);
  expect(lightGeometry['#themeToggle'].flexBasis).toBe('auto');

  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('.sidebar-decoration-art-dark')).toBeVisible();
  const darkGeometry = await readSidebarGeometry();

  expect(darkGeometry).toEqual(lightGeometry);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileControlGeometry = await page.evaluate(() => {
    const theme = document.querySelector('#themeToggle').getBoundingClientRect();
    return { theme: { width: Math.round(theme.width), height: Math.round(theme.height) } };
  });
  expect(mobileControlGeometry.theme).toEqual({ width: 40, height: 40 });
});

test('Dashboard floating labels retain semantic colors in Light and Dark themes', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');
  await expect(page.locator('.hero-panel')).toBeVisible();

  const readLabelColors = () => page.evaluate(() => {
    const color = (selector) => getComputedStyle(document.querySelector(selector)).color;
    const resolveToken = (token) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${token})`;
      document.body.appendChild(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
    };
    return {
      studySmart: color('.float-note.note-a'),
      practice: color('.float-note.note-c'),
      labTools: color('.float-note.note-b'),
      successToken: resolveToken('--success-text'),
      infoToken: resolveToken('--info-text'),
      primaryToken: resolveToken('--primary-strong')
    };
  });

  const light = await readLabelColors();
  expect(light.studySmart).toBe(light.successToken);
  expect(light.practice).toBe(light.primaryToken);
  expect(light.labTools).toBe(light.infoToken);
  expect(new Set([light.studySmart, light.practice, light.labTools]).size).toBe(3);

  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  const dark = await readLabelColors();
  expect(dark.studySmart).toBe(dark.successToken);
  expect(dark.practice).toBe(dark.primaryToken);
  expect(dark.labTools).toBe(dark.infoToken);
  expect(new Set([dark.studySmart, dark.practice, dark.labTools]).size).toBe(3);
});

test('Dashboard hero gradient transitions through the sparkle color in Light Mode', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');
  await expect(page.locator('.hero-panel')).toBeVisible();

  const readHeroGradient = () => page.locator('.hero-panel').evaluate((element) =>
    getComputedStyle(element).backgroundImage
  );

  const lightGradient = await readHeroGradient();
  expect(lightGradient).toContain('rgb(255, 255, 255) 0%');
  expect(lightGradient).toContain('rgb(247, 246, 255) 45%');
  expect(lightGradient).toContain('rgb(223, 229, 253) 72%');
  expect(lightGradient).toContain('rgb(224, 207, 251) 100%');
  expect(lightGradient).not.toContain('rgb(241, 232, 245)');

  await page.evaluate(() => window.MedStudyFlowAppearance.setPreference('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  const darkGradient = await readHeroGradient();
  expect(darkGradient).toContain('rgb(27, 40, 64)');
  expect(darkGradient).toContain('rgb(37, 39, 68)');
  expect(darkGradient).toContain('rgb(56, 39, 77)');
  expect(darkGradient).not.toContain('rgb(223, 229, 253)');
});

test('Sidebar uses the supplied background SVG and workspace icon sprite', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');

  const artwork = page.locator('.sidebar-decoration-art-light');
  await expect(artwork).toBeVisible();
  await expect.poll(() => artwork.evaluate((image) => ({
    complete: image.complete,
    width: image.naturalWidth,
    height: image.naturalHeight
  }))).toEqual({ complete: true, width: 264, height: 900 });

  const svgResponse = await page.request.get(new URL('sidebar-background-decor.svg', page.url()).toString());
  expect(svgResponse.ok()).toBeTruthy();
  const svgSource = await svgResponse.text();
  expect(svgSource).toContain('width="264" height="900"');
  expect(svgSource).toContain('preserveAspectRatio="none"');
  expect(svgSource).toContain('stop-color="#223155"');
  expect(svgSource).toContain('stop-color="#30305B"');

  const darkSvgResponse = await page.request.get(new URL('sidebar-background-dark.svg', page.url()).toString());
  expect(darkSvgResponse.ok()).toBeTruthy();
  const darkSvgSource = await darkSvgResponse.text();
  expect(darkSvgSource).toContain('width="268" height="880"');
  expect(darkSvgSource).toContain('preserveAspectRatio="none"');
  expect(darkSvgSource).toContain('M0 704C51 650');
  expect(darkSvgSource).toContain('M53.9 657.1');
  expect(darkSvgSource).toContain('M51.9 651.5');
  expect(darkSvgSource).toContain('paint15_radial_0_1');
  expect(darkSvgSource).toContain('paint16_radial_0_1');
  expect(darkSvgSource).not.toContain('<text');
  expect(darkSvgSource).not.toContain('MT StudyFlow');
  expect(darkSvgSource).not.toContain('clip3_0_1');
  expect(darkSvgSource).not.toContain('clip8_0_1');
  expect(darkSvgSource).not.toContain('paint17_');

  const iconMap = {
    dashboard: 'overview',
    analytics: 'learning-analytics',
    recommendations: 'study-recommendations',
    subjects: 'subjects',
    planner: 'study-planner',
    labmate: 'labmate',
    quizgen: 'quizgen'
  };

  for (const [pageName, iconName] of Object.entries(iconMap)) {
    const icon = page.locator(`.nav-item[data-page="${pageName}"] .nav-icon-svg`);
    await expect(icon).toBeVisible();
    await expect(icon.locator('use')).toHaveAttribute('href', `workspace-icons-sprite.svg#${iconName}`);
    const size = await icon.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
    expect(size).toEqual({ width: 18, height: 18 });
  }

  await expect(page.locator('.nav-item[data-page="settings"] .nav-icon')).toHaveText('⚙');
});



test('Only Sidebar-matched symbols are replaced and original icon styling is inherited', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => {
    localStorage.setItem('mt-studyflow-theme', 'light');
    localStorage.setItem('medstudyflow-personal-v1', JSON.stringify({
      subjects: [],
      tasks: [],
      questions: [],
      attempts: [{
        id: 'sidebar-icon-attempt',
        title: 'RBC Practice',
        subject: 'Hematology',
        createdAt: Date.now(),
        score: 8,
        total: 10,
        percent: 80
      }],
      bookmarks: []
    }));
  });
  await page.goto('/');

  const assertReplacement = async (selector, symbol) => {
    await expect(page.locator(selector).locator('use').first())
      .toHaveAttribute('href', `workspace-icons-sprite.svg#${symbol}-inherit`);
  };

  // Dashboard: replace only source glyphs that match a Sidebar feature.
  await assertReplacement('.float-note.note-b', 'labmate');
  await assertReplacement('.float-note.note-c', 'quizgen');
  await assertReplacement('.stat-icon.blue', 'subjects');
  await assertReplacement('.stat-icon.orange', 'study-planner');
  await assertReplacement('.stat-icon.purple', 'quizgen');
  await assertReplacement('.quick-icon.q-blue', 'subjects');
  await assertReplacement('.quick-icon.q-green', 'labmate');
  await assertReplacement('.quick-icon.q-purple', 'quizgen');
  await assertReplacement('.quick-icon.q-orange', 'study-recommendations');
  await assertReplacement('.recent-panel .attempt-badge', 'quizgen');
  await assertReplacement('.empty-state .empty-icon', 'study-planner');

  // The replacement inherits the original block's color and em-sized geometry.
  const iconStyle = await page.locator('.stat-icon.blue').evaluate((element) => {
    const block = getComputedStyle(element);
    const svg = element.querySelector('svg');
    const rect = svg.getBoundingClientRect();
    return {
      blockWidth: block.width,
      blockHeight: block.height,
      blockColor: block.color,
      blockBackground: block.backgroundColor,
      fontSize: block.fontSize,
      borderRadius: block.borderRadius,
      svgColor: getComputedStyle(svg).color,
      svgWidth: rect.width,
      svgHeight: rect.height
    };
  });
  expect(iconStyle.blockWidth).toBe('44px');
  expect(iconStyle.blockHeight).toBe('44px');
  expect(iconStyle.blockColor).toBe(iconStyle.svgColor);
  expect(iconStyle.svgWidth).toBeCloseTo(parseFloat(iconStyle.fontSize), 1);
  expect(iconStyle.svgHeight).toBeCloseTo(parseFloat(iconStyle.fontSize), 1);
  expect(iconStyle.blockBackground).not.toBe('rgba(0, 0, 0, 0)');
  expect(iconStyle.borderRadius).not.toBe('0px');

  // Similar-looking or action/decorative symbols stay untouched.
  await expect(page.locator('.hero-orb span')).toHaveText('✦');
  await expect(page.locator('.float-note.note-a')).toContainText('✓');
  await expect(page.locator('.stat-icon.green')).toHaveText('✓');

  await page.locator('.nav-item[data-page="subjects"]').click();
  await assertReplacement('.section-grid .empty-icon', 'subjects');

  await page.locator('.nav-item[data-page="labmate"]').click();
  await assertReplacement('.calculator-panel .panel-icon', 'labmate');
  await expect(page.locator('.calc-tab[data-tab="cfu"] span')).toHaveText('▦');

  await page.locator('.nav-item[data-page="recommendations"]').click();
  await assertReplacement('.recommendation-intro-icon', 'study-recommendations');

  await page.locator('.nav-item[data-page="analytics"]').click();
  await expect(page.locator('.analytics-stat-grid .stat-icon.purple')).toHaveText('◈');
  await expect(page.locator('.analytics-stat-grid .stat-icon.orange')).toHaveText('▣');
  await assertReplacement('.analytics-recent-panel .attempt-badge', 'quizgen');

  await openQuizGen(page);
  await expect(page.locator('.quizgen-empty:not(.quizgen-search-empty) .quizgen-empty-icon')).toHaveText('✦');
  await expect(page.locator('.quizgen-section-empty > span').first()).toHaveText('▤');
  await page.locator('.quizgen-section-tabs [data-action="quizgen-view"][data-view="history"]').click();
  await assertReplacement('.exam-history-icon', 'quizgen');

  await page.locator('.quizgen-section-tabs [data-action="quizgen-view"][data-view="library"]').click();
  await page.locator('.quizgen-create-button').click();
  await page.locator('[data-action="quizgen-create-flashcards"]').click();
  await expect(page.locator('.study-set-builder .panel-icon')).toHaveText('▤');
});


test('Sidebar logo dimensions and slogan color stay identical between Light and Dark Mode', async ({ page }) => {
  await preparePage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');
  await expect(page.locator('.brand-mark img')).toBeVisible();

  const readBrand = () => page.evaluate(() => {
    const selectors = ['.brand', '.brand-mark', '.brand-mark img'];
    const sizes = Object.fromEntries(selectors.map((selector) => {
      const element = document.querySelector(selector);
      const rect = element.getBoundingClientRect();
      return [selector, {
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100
      }];
    }));
    const markStyle = getComputedStyle(document.querySelector('.brand-mark'));
    const caption = document.querySelector('.brand-caption');
    const spans = [...caption.querySelectorAll('span')];
    return {
      sizes,
      markShadow: markStyle.boxShadow,
      markBorderColor: markStyle.borderColor,
      markRadius: markStyle.borderRadius,
      captionColor: getComputedStyle(caption).color,
      lineColors: spans.map((span) => getComputedStyle(span).color)
    };
  });

  const light = await readBrand();
  expect(light.sizes['.brand-mark']).toEqual({ width: 42, height: 42 });
  expect(light.sizes['.brand-mark img']).toEqual({ width: 34, height: 34 });

  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const dark = await readBrand();
  expect(dark).toEqual(light);

  const svgResponse = await page.request.get(new URL('sidebar-background-decor.svg', page.url()).toString());
  expect(svgResponse.ok()).toBeTruthy();
  const svgSource = await svgResponse.text();
  expect(svgSource).not.toContain('M208 743C209 769 214 788 217 804');
  // The leafy PNG decoration and the remaining decorative path are preserved.
  expect(svgSource).toContain('data:image/png;base64,');
  expect(svgSource).toContain('M268 270C270 440 246 532 136 578');
});


test('Sidebar navigation labels and breadcrumbs use English', async ({ page }) => {
  await preparePage(page);
  await page.goto('/');

  const expected = [
    ['dashboard', 'Overview'],
    ['analytics', 'Learning Analytics'],
    ['recommendations', 'Study Recommendations'],
    ['subjects', 'My Subjects'],
    ['planner', 'Study Planner'],
    ['labmate', 'LabMate'],
    ['quizgen', 'QuizGen'],
    ['settings', 'Settings & Backup']
  ];

  await expect(page.locator('.main-nav')).toHaveAttribute('aria-label', 'Primary navigation');
  await expect(page.locator('.profile-name')).toHaveText('My Workspace');
  await expect(page.locator('.offline-card strong')).toHaveText('Data stored on this device');
  for (const [pageId, label] of expected) {
    await expect(page.locator(`.nav-item[data-page="${pageId}"]`)).toContainText(label);
    if (pageId !== 'settings') {
      await page.locator(`.nav-item[data-page="${pageId}"]`).click();
      await expect(page.locator('#breadcrumbCurrent')).toHaveText(label);
    }
  }
});

test('Sidebar theme crossfades its artwork and honors reduced-motion preferences', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');

  const lightArtwork = page.locator('#sidebar .sidebar-decoration-art-light');
  const darkArtwork = page.locator('#sidebar .sidebar-decoration-art-dark');
  await expect(lightArtwork).toBeAttached();
  await expect(darkArtwork).toBeAttached();
  await expect.poll(() => lightArtwork.evaluate((image) => getComputedStyle(image).opacity)).toBe('1');
  await expect.poll(() => darkArtwork.evaluate((image) => getComputedStyle(image).opacity)).toBe('0');

  const readTransitionContract = () => page.evaluate(() => {
    const read = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        properties: style.transitionProperty,
        duration: style.transitionDuration
      };
    };
    return {
      sidebar: read('#sidebar'),
      decoration: read('#sidebar .sidebar-decoration'),
      artwork: read('#sidebar .sidebar-decoration-art-light'),
      logo: read('#sidebar .brand-mark'),
      navigation: read('#sidebar .nav-item')
    };
  });

  const normal = await readTransitionContract();
  const durationsInMs = (value) => value.split(',').map((part) => {
    const duration = part.trim();
    const amount = Number.parseFloat(duration);
    return duration.endsWith('ms') ? amount : amount * 1000;
  });
  for (const key of Object.keys(normal)) {
    expect(normal[key], key).not.toBeNull();
    expect(durationsInMs(normal[key].duration)).toContain(420);
  }
  expect(normal.sidebar.properties).toContain('background-color');
  expect(normal.artwork.properties).toContain('opacity');
  expect(normal.logo.properties).toContain('color');
  expect(normal.navigation.properties).toContain('background-color');

  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(() => darkArtwork.evaluate((image) => getComputedStyle(image).opacity)).toBe('1');
  await expect.poll(() => lightArtwork.evaluate((image) => getComputedStyle(image).opacity)).toBe('0');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await readTransitionContract();
  for (const key of Object.keys(reduced)) {
    expect(reduced[key], key).not.toBeNull();
    expect(reduced[key].duration.split(',').map((value) => value.trim())).toEqual(['0s']);
  }
});

test('Dark Workspace card blends into Sidebar and the MT avatar crossfades without flashing', async ({ page }) => {
  await preparePage(page);
  await page.addInitScript(() => localStorage.setItem('mt-studyflow-theme', 'light'));
  await page.goto('/');

  const workspace = page.locator('#sidebar .profile-mini');
  const avatar = page.locator('#sidebar .profile-mini .avatar');
  await expect(workspace).toBeVisible();
  await expect(avatar).toHaveText('MT');

  const sampleAvatarTransition = () => page.evaluate(async () => {
    const element = document.querySelector('#sidebar .profile-mini .avatar');
    if (!element) throw new Error('Workspace avatar was not found');
    const values = [];
    for (let frame = 0; frame < 12; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const style = getComputedStyle(element);
      values.push({
        lightLayerOpacity: getComputedStyle(element, '::before').opacity,
        darkLayerOpacity: getComputedStyle(element, '::after').opacity,
        color: style.color
      });
    }
    return values;
  });

  const lightAvatar = await avatar.evaluate((element) => {
    const lightLayer = getComputedStyle(element, '::before');
    return {
      lightLayerImage: lightLayer.backgroundImage,
      transitionProperty: lightLayer.transitionProperty,
      transitionDuration: lightLayer.transitionDuration,
      lightLayerOpacity: lightLayer.opacity,
      darkLayerOpacity: getComputedStyle(element, '::after').opacity
    };
  });
  expect(lightAvatar.lightLayerImage).toContain('238, 242, 255');
  expect(lightAvatar.transitionProperty).toContain('opacity');
  expect(lightAvatar.lightLayerOpacity).toBe('1');
  expect(lightAvatar.darkLayerOpacity).toBe('0');
  const avatarDurationsInMs = lightAvatar.transitionDuration.split(',').map((part) => {
    const duration = part.trim();
    const amount = Number.parseFloat(duration);
    return duration.endsWith('ms') ? amount : amount * 1000;
  });
  expect(avatarDurationsInMs).toContain(420);

  // Light -> Dark: the card surface should become a translucent layer over the
  // sidebar gradient, while the avatar's matching linear gradients interpolate.
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  const lightToDarkSamples = await sampleAvatarTransition();
  expect(new Set(lightToDarkSamples.map((sample) => sample.lightLayerOpacity)).size).toBeGreaterThan(2);
  expect(new Set(lightToDarkSamples.map((sample) => sample.darkLayerOpacity)).size).toBeGreaterThan(2);
  await expect.poll(() => avatar.evaluate((element) => getComputedStyle(element, '::before').opacity)).toBe('0');
  await expect.poll(() => avatar.evaluate((element) => getComputedStyle(element, '::after').opacity)).toBe('1');
  await expect.poll(() => workspace.evaluate((element) =>
    getComputedStyle(element).backgroundColor
  )).toBe('rgba(255, 255, 255, 0.035)');
  const darkCard = await workspace.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      borderColor: style.borderColor,
      boxShadow: style.boxShadow
    };
  });
  expect(darkCard.backgroundColor).toBe('rgba(255, 255, 255, 0.035)');
  expect(darkCard.backgroundImage).toBe('none');
  expect(darkCard.borderColor).toBe('rgba(198, 160, 232, 0.12)');
  expect(darkCard.boxShadow).toContain('inset');

  // Dark -> Light uses the same two opacity layers in reverse.
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  const darkToLightSamples = await sampleAvatarTransition();
  expect(new Set(darkToLightSamples.map((sample) => sample.lightLayerOpacity)).size).toBeGreaterThan(2);
  expect(new Set(darkToLightSamples.map((sample) => sample.darkLayerOpacity)).size).toBeGreaterThan(2);
  await expect.poll(() => avatar.evaluate((element) => getComputedStyle(element, '::before').opacity)).toBe('1');
  await expect.poll(() => avatar.evaluate((element) => getComputedStyle(element, '::after').opacity)).toBe('0');
});
