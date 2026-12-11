/* MedStudyFlow — Personal Edition. Data stays in this browser unless exported. */
(() => {
  'use strict';
  const SpacedRepetition = window.MedStudyFlowSpacedRepetition;
  if (!SpacedRepetition) throw new Error('Spaced Repetition module is not loaded.');
  const AdvancedAnalytics = window.MedStudyFlowAnalytics;
  if (!AdvancedAnalytics) throw new Error('Advanced Learning Analytics module is not loaded.');
  const StudyPlanner = window.MedStudyFlowStudyPlanner;
  if (!StudyPlanner) throw new Error('Intelligent Study Planner module is not loaded.');
  const QuizGenText = window.MedStudyFlowQuizGenText;
  if (!QuizGenText) throw new Error('QuizGen text parser module is not loaded.');
  const ICalendar = window.MedStudyFlowICalendar;
  if (!ICalendar) throw new Error('iCalendar import module is not loaded.');
  const PLAN_TASK_KIND = StudyPlanner.PLAN_TASK_KIND;
  const STUDY_PLANNER_SETTINGS_KEY = 'medstudyflow-study-planner-settings-v1';
  const STORAGE_KEY = 'medstudyflow-personal-v1';
  const EXAM_DRAFT_LEGACY_KEY = 'medstudyflow-exam-draft-v1';
  const EXAM_DRAFTS_KEY = 'medstudyflow-exam-drafts-v2';
  const REMINDER_ENABLED_KEY = 'medstudyflow-due-reminders-enabled';
  const REMINDER_LAST_SENT_KEY = 'medstudyflow-due-reminders-last-date';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const todayISO = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  // Use the supplied Sidebar symbols only where the original glyph is an exact match.
  const SIDEBAR_SYMBOL_IDS = Object.freeze({
    recommendations: 'study-recommendations-inherit',
    subjects: 'subjects-inherit',
    planner: 'study-planner-inherit',
    labmate: 'labmate-inherit',
    quizgen: 'quizgen-inherit'
  });
  const sidebarSymbol = (name) => {
    const symbolId = SIDEBAR_SYMBOL_IDS[name];
    return symbolId
      ? '<svg class="sidebar-symbol-replacement" aria-hidden="true" focusable="false"><use href="workspace-icons-sprite.svg#' + symbolId + '"></use></svg>'
      : '';
  };
  const formatDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : 'ไม่กำหนด';
  const defaultState = { subjects: [], tasks: [], questions: [], attempts: [], bookmarks: [] };
  let state = loadState();
  let studyPlannerSettings = loadStudyPlannerSettings();
  let lastStudyPlanSummary = null;
  let currentPage = 'dashboard';
  let activeQuiz = null;
  let activeStudySession = null;
  let studySetDraft = null;
  let activeExamSession = null;
  let examSetDraft = null;
  let viewingAttemptId = '';
  let attemptReviewVisible = false;
  let analyticsRangeDays = 90;
  let quizGenView = 'library';
  let flashcardRecommendationFilter = 'all';
  let savedQuestionFilter = 'all';
  let plannerView = 'list';
  let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let calendarSelectedDate = todayISO();
  let serviceWorkerRegistration = null;
  let dueReminderSending = false;
  let quizGenCreateType = '';
  let quizGenCreateMenuOpen = false;
  let quizGenFilter = 'all';
  let quizGenSearch = '';
  let quizGenCardMenu = null;
  let quizGenExamLaunchId = '';
  let quizGenExamDuration = 30;
  let quizGenExamDurationCustom = false;
  let examDraftCenterCollapsed = true;
  let examDraftActiveId = '';
  let examDraftFeedWheelLocked = false;
  let examDraftFeedUnlockTimer = null;
  let examDraftFeedTouchStartY = null;
  let examDraftFeedTouchActive = false;
  let examAnnotationResizeObservers = [];
  let pendingCloudRender = false;
  let pendingCloudRenderTimer = null;
  let pendingCloudFormSnapshot = null;
  let quizGenExamCustomMinutes = 90;
  let calculatorTab = 'dilution';
  let editingSubjectId = null;
  let pdfImportContext = { text: '', filename: '', topic: '', subjectId: '', requestedCount: 5, pagesRead: 0, totalPages: 0 };
  let pdfDraftQuestions = [];
  let pdfPromptText = '';
  let pdfExtracting = false;
  let myCourseVilleImport = null;
  let myCourseVilleFilter = 'upcoming';
  let myCourseVilleSearch = '';
  let myCourseVilleConnectionStatus = null;
  let myCourseVilleConnectionLoading = false;
  let myCourseVilleConnectionError = '';
  let myCourseVilleConnectionPreview = null;
  let myCourseVillePendingFeedUrl = '';


  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || typeof saved !== 'object') return structuredClone(defaultState);
      return {
        subjects: Array.isArray(saved.subjects) ? saved.subjects : [],
        tasks: Array.isArray(saved.tasks) ? saved.tasks : [],
        questions: Array.isArray(saved.questions) ? saved.questions : [],
        attempts: Array.isArray(saved.attempts) ? saved.attempts : [],
        bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : []
      };
    } catch (error) {
      console.warn('Could not load saved data:', error);
      return structuredClone(defaultState);
    }
  }
  function loadStudyPlannerSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STUDY_PLANNER_SETTINGS_KEY) || 'null');
      return StudyPlanner.normalizeSettings(saved || {});
    } catch (error) {
      console.warn('Could not load study planner preferences:', error);
      return StudyPlanner.normalizeSettings({});
    }
  }
  function saveStudyPlannerSettings(settings) {
    studyPlannerSettings = StudyPlanner.normalizeSettings(settings);
    try {
      localStorage.setItem(STUDY_PLANNER_SETTINGS_KEY, JSON.stringify(studyPlannerSettings));
      return true;
    } catch (error) {
      console.warn('Could not save study planner preferences:', error);
      toast('บันทึกเวลาว่างไม่สำเร็จ กรุณาตรวจสอบพื้นที่จัดเก็บ');
      return false;
    }
  }
  function saveState() {
    try {
      const questionIds = new Set(state.questions.map((question) => String(question.id)));
      state.bookmarks = (Array.isArray(state.bookmarks) ? state.bookmarks : [])
        .filter((bookmark) => questionIds.has(String(bookmark.id)) && (bookmark.isBookmarked || bookmark.markedForReview));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (typeof window.MedStudyFlowBridge?.onLocalStateChanged === 'function') {
        try { window.MedStudyFlowBridge.onLocalStateChanged(structuredClone(state)); }
        catch (bridgeError) { console.warn('Cloud sync notification failed:', bridgeError); }
      }
    } catch (error) {
      toast('บันทึกไม่สำเร็จ พื้นที่จัดเก็บอาจเต็ม กรุณา Export ข้อมูล');
      console.error(error);
    }
  }
  function getDueReminderTasks() {
    const today = todayISO();
    return state.tasks.filter((task) => !task.done && task.due && task.due <= today)
      .sort((a, b) => String(a.due).localeCompare(String(b.due)));
  }

  function reminderPermissionLabel() {
    if (!('Notification' in window)) return 'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน';
    if (Notification.permission === 'denied') return 'การแจ้งเตือนถูกปิดในเบราว์เซอร์';
    if (Notification.permission === 'granted' && localStorage.getItem(REMINDER_ENABLED_KEY) === '1') return 'เปิดแจ้งเตือนแล้ว · เตือนเมื่อเข้าใช้งาน';
    return 'ยังไม่ได้เปิดการแจ้งเตือน';
  }

  async function scanDueReminders(force = false) {
    if (dueReminderSending) return;
    dueReminderSending = true;
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      if (localStorage.getItem(REMINDER_ENABLED_KEY) !== '1') return;
      const now = new Date();
      if (!force && now.getHours() < 8) return;
      const today = todayISO();
      if (localStorage.getItem(REMINDER_LAST_SENT_KEY) === today) return;
      const dueTasks = getDueReminderTasks();
      if (!dueTasks.length) return;
      const dueToday = dueTasks.filter((task) => task.due === today).length;
      const overdue = dueTasks.length - dueToday;
      const summary = [
        dueToday ? 'ครบกำหนดวันนี้ ' + dueToday + ' งาน' : '',
        overdue ? 'เลยกำหนด ' + overdue + ' งาน' : ''
      ].filter(Boolean).join(' · ');
      const names = dueTasks.slice(0, 3).map((task) => task.title);
      const body = summary + (names.length ? '\\n' + names.join(' · ') : '') +
        (dueTasks.length > names.length ? '\\nและอีก ' + (dueTasks.length - names.length) + ' งาน' : '');
      const options = { body, tag: 'medstudyflow-due-reminders-' + today, icon: './mt-studyflow-logo.svg', badge: './icon-192.png' };
      if (serviceWorkerRegistration?.showNotification) {
        await serviceWorkerRegistration.showNotification('MT StudyFlow · แจ้งเตือนงาน', options);
      } else {
        const notification = new Notification('MT StudyFlow · แจ้งเตือนงาน', options);
        notification.onclick = () => { window.focus(); goTo('planner'); notification.close(); };
      }
      localStorage.setItem(REMINDER_LAST_SENT_KEY, today);
    } catch (error) {
      console.warn('Due reminder could not be displayed:', error);
    } finally {
      dueReminderSending = false;
    }
  }

  async function enableDueReminders() {
    if (!('Notification' in window)) {
      toast('เบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือน');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        localStorage.removeItem(REMINDER_ENABLED_KEY);
        toast(permission === 'denied' ? 'การแจ้งเตือนถูกปิดในตั้งค่าเบราว์เซอร์' : 'ยังไม่ได้อนุญาตการแจ้งเตือน');
        render();
        return;
      }
      localStorage.setItem(REMINDER_ENABLED_KEY, '1');
      toast('เปิดการแจ้งเตือนกำหนดส่งแล้ว');
      render();
      await scanDueReminders(true);
    } catch (error) {
      toast('เปิดการแจ้งเตือนไม่สำเร็จ');
      console.warn(error);
    }
  }

  function dateKey(year, monthIndex, day) {
    return String(year).padStart(4, '0') + '-' + String(monthIndex + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }

  function renderStudyCalendar() {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const weekdays = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
    const cells = [];
    for (let i = 0; i < firstWeekday; i++) cells.push('<div class="study-calendar-cell is-blank" aria-hidden="true"></div>');
    for (let day = 1; day <= daysInMonth; day++) {
      const key = dateKey(year, month, day);
      const dueItems = state.tasks.filter((task) => task.due === key);
      const pendingCount = dueItems.filter((task) => !task.done).length;
      const completedCount = dueItems.length - pendingCount;
      const classes = [
        'study-calendar-day',
        key === todayISO() ? 'is-today' : '',
        key === calendarSelectedDate ? 'is-selected' : '',
        dueItems.length ? 'has-events' : ''
      ].filter(Boolean).join(' ');
      cells.push('<button type="button" class="' + classes + '" data-action="calendar-select-day" data-date="' + key + '" aria-label="' +
        day + ' ' + escapeHTML(new Date(year, month, day).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })) + ', ' +
        dueItems.length + ' รายการ"><span class="calendar-day-number">' + day + '</span>' +
        (pendingCount ? '<span class="calendar-day-count">' + pendingCount + ' งาน</span>' : completedCount ? '<span class="calendar-day-done">' + completedCount + ' เสร็จ</span>' : '') +
        '</button>');
    }
    const selectedDateTasks = state.tasks.filter((task) => task.due === calendarSelectedDate)
      .sort((a, b) => Number(a.done) - Number(b.done));
    const selectedDateLabel = new Date(calendarSelectedDate + 'T00:00:00').toLocaleDateString('th-TH', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
    const selectedMarkup = selectedDateTasks.length
      ? '<div class="calendar-task-list">' + selectedDateTasks.map((task) =>
        '<article class="calendar-task-item ' + (task.done ? 'is-done' : '') + '"><button type="button" class="check-button ' +
        (task.done ? 'checked' : '') + '" data-action="toggle-task" data-id="' + escapeHTML(task.id) + '">' + (task.done ? '✓' : '') +
        '</button><div><b>' + escapeHTML(task.title) + '</b><small>' + escapeHTML(subjectName(task.subjectId)) + ' · ' +
        escapeHTML(task.kind || 'งาน') + '</small></div><button type="button" class="icon-button danger-hover" data-action="delete-task" data-id="' +
        escapeHTML(task.id) + '" title="ลบงาน">×</button></article>'
      ).join('') + '</div>'
      : '<div class="inline-empty">ไม่มีรายการกำหนดส่งในวันนี้</div>';
    return '<section class="panel study-calendar-panel"><div class="study-calendar-toolbar"><div><h3>ปฏิทินกำหนดส่ง</h3><p>เลือกวันที่เพื่อดูงานและวันสอบที่กำหนดไว้</p></div><div class="calendar-month-controls">' +
      '<button type="button" class="icon-button" data-action="calendar-month-prev" aria-label="เดือนก่อนหน้า">‹</button><b>' +
      escapeHTML(calendarMonth.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })) +
      '</b><button type="button" class="icon-button" data-action="calendar-month-next" aria-label="เดือนถัดไป">›</button>' +
      '<button type="button" class="btn btn-outline btn-small" data-action="calendar-today">วันนี้</button></div></div>' +
      '<div class="study-calendar-grid study-calendar-weekdays">' + weekdays.map((day) => '<span>' + day + '</span>').join('') + '</div>' +
      '<div class="study-calendar-grid study-calendar-days">' + cells.join('') + '</div>' +
      '<div class="calendar-legend"><span><i class="calendar-legend-pending"></i> มีงานค้าง</span><span><i class="calendar-legend-done"></i> เสร็จแล้ว</span></div>' +
      '<div class="calendar-selected-panel"><div class="calendar-selected-head"><div><span class="eyebrow">SELECTED DATE</span><h4>' + escapeHTML(selectedDateLabel) +
      '</h4></div><b>' + selectedDateTasks.length + ' รายการ</b></div>' + selectedMarkup + '</div></section>';
  }

  const EXAM_DRAFT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function createExamDraftId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  function isValidExamDraftPayload(draft) {
    return Boolean(draft && typeof draft === 'object' && !Array.isArray(draft) &&
      draft.finished !== true && !draft.reviewOnly &&
      Array.isArray(draft.questions) && draft.questions.length > 0);
  }

  function writeExamDraftRecords(records) {
    const clean = Array.isArray(records) ? records : [];
    localStorage.setItem(EXAM_DRAFTS_KEY, JSON.stringify(clean));
    // Remove the legacy key only after the new collection has been written successfully.
    localStorage.removeItem(EXAM_DRAFT_LEGACY_KEY);
  }

  function readExamDraftRecords() {
    let records = [];
    try {
      const saved = JSON.parse(localStorage.getItem(EXAM_DRAFTS_KEY) || '[]');
      if (Array.isArray(saved)) {
        let repairedIds = false;
        records = saved.filter((record) => isValidExamDraftPayload(record?.draft))
          .map((record) => {
            const draft = JSON.parse(JSON.stringify(record.draft));
            const id = EXAM_DRAFT_UUID_RE.test(String(record.id || ''))
              ? String(record.id) : (repairedIds = true, createExamDraftId());
            draft.draftId = id;
            const createdAt = Number(record.createdAt) || Number(draft.startedAt) || Date.now();
            const updatedAt = Number(record.updatedAt) || Number(draft.savedAt) || createdAt;
            return { id, createdAt, updatedAt, version: Math.max(1, Number(record.version) || 1),
              legacyIdPending: Boolean(record.legacyIdPending), draft };
          });
        records = [...new Map(records.map((record) => [record.id, record])).values()];
        if (repairedIds) {
          try { writeExamDraftRecords(records); }
          catch (error) { console.warn('Could not persist repaired exam draft IDs:', error); }
        }
      }
    } catch (error) {
      console.warn('Could not read saved exam drafts:', error);
    }

    // One-time, non-destructive migration from the original single-draft key.
    // When the old Cloud Sync key was the account UUID, retain it so the legacy
    // Cloud row is recognized instead of being imported as a second draft.
    try {
      const legacy = JSON.parse(localStorage.getItem(EXAM_DRAFT_LEGACY_KEY) || 'null');
      if (isValidExamDraftPayload(legacy)) {
        const activeUserId = String(localStorage.getItem('medstudyflow-cloud-active-user') || '');
        const hasLegacyCloudIdentity = EXAM_DRAFT_UUID_RE.test(activeUserId) || EXAM_DRAFT_UUID_RE.test(String(legacy.draftId || ''));
        const id = EXAM_DRAFT_UUID_RE.test(activeUserId) ? activeUserId
          : EXAM_DRAFT_UUID_RE.test(String(legacy.draftId || '')) ? String(legacy.draftId)
            : createExamDraftId();
        const existingIndex = records.findIndex((record) => record.id === id);
        const draft = JSON.parse(JSON.stringify(legacy));
        draft.draftId = id;
        const createdAt = Number(legacy.startedAt) || Number(legacy.savedAt) || Date.now();
        const updatedAt = Number(legacy.savedAt) || createdAt;
        if (existingIndex < 0) {
          records.push({ id, createdAt, updatedAt, version: 1, legacyIdPending: !hasLegacyCloudIdentity, draft });
        } else if (updatedAt > Number(records[existingIndex].updatedAt || 0)) {
          records[existingIndex] = { ...records[existingIndex], createdAt, updatedAt, draft };
        }
        writeExamDraftRecords(records);
      }
    } catch (error) {
      // A quota or parse failure must leave the original legacy key intact.
      console.warn('Could not migrate the legacy exam draft yet:', error);
    }
    return records.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  function readSavedExamDraft(draftId = '') {
    try {
      const records = readExamDraftRecords();
      const record = draftId
        ? records.find((item) => item.id === String(draftId))
        : records[0];
      if (!record) return null;
      const saved = JSON.parse(JSON.stringify(record.draft));
      if (!isValidExamDraftPayload(saved)) return null;
      saved.draftId = record.id;
      saved.practiceElapsedMs = Math.max(0, Number(saved.practiceElapsedMs) || 0);
      saved.practiceStartedAt = 0;
      saved.practiceTimerId = null;
      saved.practiceLastCheckpointAt = 0;
      const total = saved.questions.length;
      saved.answers = Array.from({ length: total }, (_, index) =>
        Array.isArray(saved.answers) && index < saved.answers.length ? saved.answers[index] : null);
      saved.answerStatus = Array.from({ length: total }, (_, index) =>
        Array.isArray(saved.answerStatus) ? Boolean(saved.answerStatus[index]) : false);
      saved.results = Array.from({ length: total }, (_, index) =>
        Array.isArray(saved.results) ? saved.results[index] || null : null);
      saved.annotationsByQuestion = saved.annotationsByQuestion && typeof saved.annotationsByQuestion === 'object' && !Array.isArray(saved.annotationsByQuestion) ? saved.annotationsByQuestion : {};
      saved.scratchpadStrokes = Array.isArray(saved.scratchpadStrokes) ? saved.scratchpadStrokes : [];
      saved.annotationTool = ['transform', 'pen', 'highlighter', 'eraser'].includes(saved.annotationTool) ? saved.annotationTool : 'transform';
      saved.annotationColor = /^#[0-9a-f]{6}$/i.test(String(saved.annotationColor || '')) ? saved.annotationColor : '#c36b63';
      saved.scratchpadOpen = Boolean(saved.scratchpadOpen);
      saved.scratchpadMaximized = Boolean(saved.scratchpadMaximized);
      saved.examMenuOpen = false;
      saved.index = Math.max(0, Math.min(total - 1, Number(saved.index) || 0));
      saved.startedAt = Number(saved.startedAt) || Number(record.createdAt) || Date.now();
      saved.timerId = null;
      if (saved.mode === 'timed') {
        const duration = Math.max(1, Math.min(180, Number(saved.durationMinutes) || 30));
        saved.durationMinutes = duration;
        saved.deadlineAt = Number(saved.deadlineAt) || saved.startedAt + duration * 60000;
        saved.remainingSeconds = Math.max(0, Math.ceil((saved.deadlineAt - Date.now()) / 1000));
      } else {
        saved.mode = 'practice';
      }
      return saved;
    } catch (error) {
      console.warn('Could not restore saved exam draft:', error);
      return null;
    }
  }

  function getResumeExamDraft() {
    if (activeExamSession && !activeExamSession.finished && !activeExamSession.reviewOnly) return activeExamSession;
    return readSavedExamDraft();
  }

  function notifyExamDraftCloudChange() {
    if (typeof window.MedStudyFlowBridge?.onLocalStateChanged !== 'function') return;
    try { window.MedStudyFlowBridge.onLocalStateChanged(); }
    catch (error) { console.warn('Could not queue exam draft cloud sync:', error); }
  }

  function readRawExamDraftForSync() {
    try {
      const record = readExamDraftRecords()[0];
      if (!record) return null;
      const snapshot = JSON.parse(JSON.stringify(record.draft));
      delete snapshot.timerId;
      delete snapshot.questionNavPage;
      delete snapshot.showAllQuestions;
      delete snapshot.examMenuOpen;
      return snapshot;
    } catch (error) {
      console.warn('Could not read exam draft for Cloud Sync:', error);
      return null;
    }
  }

  function getExamDraftSyncRecords() {
    return readExamDraftRecords().map((record) => ({
      id: record.id,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      version: record.version,
      legacyIdPending: Boolean(record.legacyIdPending),
      draft: JSON.parse(JSON.stringify(record.draft))
    }));
  }

  function stableExamDraftValue(value) {
    if (Array.isArray(value)) return '[' + value.map(stableExamDraftValue).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map((key) =>
        JSON.stringify(key) + ':' + stableExamDraftValue(value[key])
      ).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  function hasActiveExamInteraction() {
    const active = document.activeElement;
    if (active?.closest?.('#examQuestionAnswerForm, #examScratchpadPanel')) return true;
    return ['#examAnnotationCanvas', '#examScratchpadCanvas'].some((selector) => {
      const canvas = $(selector);
      return Boolean(canvas?.__msfActiveStroke);
    });
  }

  function applyExamDraftFromCloud(records) {
    const sourceRecords = Array.isArray(records) ? records : [];
    if (sourceRecords.some((record) => !isValidExamDraftPayload(record?.draft))) {
      console.warn('Cloud exam draft payload is incomplete; preserving all local drafts.');
      toast('พบร่างข้อสอบจาก Cloud ที่ไม่สมบูรณ์ · คงข้อมูลในอุปกรณ์นี้ไว้ก่อน');
      return false;
    }
    const incoming = sourceRecords
      .filter((record) => EXAM_DRAFT_UUID_RE.test(String(record?.id || '')) && isValidExamDraftPayload(record?.draft))
      .map((record) => {
        const draft = JSON.parse(JSON.stringify(record.draft));
        draft.draftId = String(record.id);
        return {
          id: String(record.id),
          createdAt: Number(record.createdAt) || Number(draft.startedAt) || Date.now(),
          updatedAt: Number(record.updatedAt) || Number(draft.savedAt) || Date.now(),
          version: Math.max(1, Number(record.version) || 1),
          legacyIdPending: Boolean(record.legacyIdPending),
          draft
        };
      });
    const current = getExamDraftSyncRecords();
    const comparableDraft = (value) => {
      const copy = JSON.parse(JSON.stringify(value || {}));
      delete copy.draftId;
      delete copy.timerId;
      delete copy.questionNavPage;
      delete copy.showAllQuestions;
      delete copy.examMenuOpen;
      delete copy.savedAt;
      delete copy.remainingSeconds;
      delete copy.elapsedSeconds;
      return stableExamDraftValue(copy);
    };
    const comparableRecords = (items) => items.map((record) => ({
      id: String(record.id),
      draft: comparableDraft(record.draft)
    })).sort((a, b) => a.id.localeCompare(b.id));

    const pendingLegacy = incoming.filter((record) => record.legacyIdPending);
    const cloudRecords = incoming.filter((record) => !record.legacyIdPending);
    const matchedLegacyIds = new Set();
    pendingLegacy.forEach((legacy) => {
      if (cloudRecords.some((remote) => comparableDraft(remote.draft) === comparableDraft(legacy.draft))) {
        matchedLegacyIds.add(legacy.id);
      }
    });
    const deduplicated = [...new Map(incoming.filter((record) => !matchedLegacyIds.has(record.id))
      .map((record) => [record.id, record])).values()]
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    if (stableExamDraftValue(current) === stableExamDraftValue(deduplicated)) return false;

    const activeId = activeExamSession && !activeExamSession.reviewOnly
      ? String(activeExamSession.draftId || '') : '';
    const currentActive = current.find((record) => record.id === activeId);
    const incomingActive = deduplicated.find((record) => record.id === activeId);
    const activeChanged = Boolean(activeId &&
      comparableDraft(currentActive?.draft) !== comparableDraft(incomingActive?.draft));
    const preserveActiveDraft = Boolean(activeChanged && currentActive && hasActiveExamInteraction());
    const activePracticeElapsedMs = activeChanged && !preserveActiveDraft && activeExamSession?.mode === 'practice'
      ? getPracticeElapsedMs(activeExamSession) : 0;

    let recordsToStore = deduplicated;
    if (preserveActiveDraft) {
      recordsToStore = deduplicated.filter((record) => record.id !== activeId);
      recordsToStore.push(currentActive);
      recordsToStore.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    }
    const meaningfulChanges =
      stableExamDraftValue(comparableRecords(current)) !==
      stableExamDraftValue(comparableRecords(recordsToStore));

    try {
      writeExamDraftRecords(recordsToStore);
    } catch (error) {
      console.error('Could not apply Cloud exam drafts:', error);
      toast('รับร่างข้อสอบจาก Cloud ไม่สำเร็จ · คงข้อมูลในอุปกรณ์นี้ไว้ก่อน');
      return false;
    }

    if (activeChanged && !preserveActiveDraft) {
      const activeUiState = activeExamSession ? {
        examMenuOpen: Boolean(activeExamSession.examMenuOpen),
        scratchpadOpen: Boolean(activeExamSession.scratchpadOpen),
        scratchpadMaximized: Boolean(activeExamSession.scratchpadMaximized),
        scratchpadRect: activeExamSession.scratchpadRect ? { ...activeExamSession.scratchpadRect } : null,
        annotationTool: activeExamSession.annotationTool,
        annotationColor: activeExamSession.annotationColor,
        questionNavPage: activeExamSession.questionNavPage,
        showAllQuestions: activeExamSession.showAllQuestions
      } : null;
      if (activeExamSession?.mode === 'practice') pausePracticeExamStopwatch(activeExamSession);
      clearExamTimer();
      activeExamSession = incomingActive ? readSavedExamDraft(activeId) : null;
      if (activeExamSession && activeUiState) Object.assign(activeExamSession, activeUiState);
      if (activeExamSession?.mode === 'practice') {
        activeExamSession.practiceElapsedMs = Math.max(
          Number(activeExamSession.practiceElapsedMs) || 0,
          activePracticeElapsedMs
        );
        if (currentPage === 'quizgen') {
          startPracticeExamStopwatch(activeExamSession);
          persistExamDraft(activeExamSession);
        }
      }
      if (!activeExamSession) quizGenView = 'library';
    }
    return meaningfulChanges;
  }

  function persistExamDraft(session = activeExamSession, options = {}) {
    if (!session || session.finished || session.reviewOnly) return false;
    try {
      const now = Date.now();
      const draftId = EXAM_DRAFT_UUID_RE.test(String(session.draftId || ''))
        ? String(session.draftId) : createExamDraftId();
      session.draftId = draftId;
      const snapshot = JSON.parse(JSON.stringify(session));
      if (snapshot.mode === 'practice') {
        snapshot.practiceElapsedMs = getPracticeElapsedMs(session);
      }
      delete snapshot.timerId;
      delete snapshot.practiceStartedAt;
      delete snapshot.practiceTimerId;
      delete snapshot.practiceLastCheckpointAt;
      delete snapshot.questionNavPage;
      delete snapshot.showAllQuestions;
      delete snapshot.examMenuOpen;
      snapshot.draftId = draftId;
      snapshot.savedAt = now;

      const records = readExamDraftRecords();
      const existingIndex = records.findIndex((record) => record.id === draftId);
      const existing = existingIndex >= 0 ? records[existingIndex] : null;
      const record = {
        id: draftId,
        createdAt: Number(existing?.createdAt) || Number(snapshot.startedAt) || now,
        updatedAt: now,
        version: Math.max(1, Number(existing?.version) || 1),
        legacyIdPending: Boolean(existing?.legacyIdPending),
        draft: snapshot
      };
      if (existingIndex >= 0) records[existingIndex] = record;
      else records.push(record);
      writeExamDraftRecords(records);
      if (options.notifyCloud !== false) notifyExamDraftCloudChange();
      return true;
    } catch (error) {
      console.warn('Could not save exam draft:', error);
      toast('บันทึกร่างข้อสอบไม่สำเร็จ · ข้อมูลที่ยังอยู่ในหน้าทำข้อสอบจะไม่ถูกลบทิ้ง');
      return false;
    }
  }

  function clearExamDraft(draftId = activeExamSession?.draftId) {
    if (!draftId) return false;
    try {
      const records = readExamDraftRecords();
      const next = records.filter((record) => record.id !== String(draftId));
      if (next.length === records.length) return false;
      writeExamDraftRecords(next);
      notifyExamDraftCloudChange();
      return true;
    } catch (error) {
      console.warn('Could not clear saved exam draft:', error);
      toast('ลบร่างข้อสอบไม่สำเร็จ · ข้อมูลเดิมยังคงอยู่');
      return false;
    }
  }

  function clearAllExamDrafts() {
    try {
      writeExamDraftRecords([]);
      notifyExamDraftCloudChange();
    } catch (error) {
      console.warn('Could not clear all saved exam drafts:', error);
    }
  }

  function resumeSavedExam(draftId = '') {
    let savedDraft = draftId
      ? readSavedExamDraft(draftId)
      : activeExamSession && !activeExamSession.finished && !activeExamSession.reviewOnly
        ? activeExamSession : readSavedExamDraft();
    if (!savedDraft) {
      toast('ไม่พบข้อสอบที่ทำค้างไว้');
      render();
      return;
    }
    if (activeExamSession && !activeExamSession.finished && !activeExamSession.reviewOnly) {
      const previousDraftId = String(activeExamSession.draftId || '');
      pausePracticeExamStopwatch(activeExamSession);
      captureCurrentExamQuestionDraft();
      persistExamDraft(activeExamSession);
      if (previousDraftId && previousDraftId === String(savedDraft.draftId || '') && savedDraft !== activeExamSession) {
        savedDraft = readSavedExamDraft(previousDraftId) || savedDraft;
      }
    }
    clearExamTimer();
    activeExamSession = savedDraft;
    activeExamSession.timerId = null;
    activeExamSession.practiceStartedAt = 0;
    activeExamSession.practiceTimerId = null;
    activeExamSession.practiceLastCheckpointAt = 0;
    goTo('quizgen');
    if (activeExamSession.mode === 'timed') startExamTimer();
    else startPracticeExamStopwatch();
  }

  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 2800);
  }
  function subjectName(id) {
    return state.subjects.find((subject) => subject.id === id)?.name || 'ไม่ระบุรายวิชา';
  }
  function subjectOptions(selected = '') {
    return `<option value="">เลือกวิชา (ไม่บังคับ)</option>${state.subjects.map((subject) => `<option value="${escapeHTML(subject.id)}" ${subject.id === selected ? 'selected' : ''}>${escapeHTML(subject.name)}</option>`).join('')}`;
  }
  function goTo(page) {
    if (page !== 'quizgen' && activeStudySession) stopStudyAutoPlay(activeStudySession);
    // Leaving QuizGen should pause an unfinished exam, not keep the exam UI active.
    // The saved draft remains available through the Dashboard resume action.
    if (page !== 'quizgen' && activeExamSession) {
      if (!activeExamSession.finished) {
        pausePracticeExamStopwatch(activeExamSession);
        captureCurrentExamQuestionDraft();
        persistExamDraft(activeExamSession);
      }
      clearExamTimer();
      activeExamSession = null;
    }
    currentPage = page;
    activeQuiz = null;
    quizGenCardMenu = null; quizGenExamLaunchId = ''; quizGenCreateMenuOpen = false;
    $$('.nav-item[data-page]').forEach((button) => button.classList.toggle('active', button.dataset.page === page));
    $('#sidebar').classList.remove('open');
    $('#mobileMenu').setAttribute('aria-expanded', 'false');
    const labels = { dashboard: 'Overview', analytics: 'Learning Analytics', recommendations: 'Study Recommendations', subjects: 'My Subjects', planner: 'Study Planner', labmate: 'LabMate', quizgen: 'QuizGen', settings: 'Settings & Backup' };
    $('#breadcrumbCurrent').textContent = labels[page] || 'Overview';
    render();
  }
  let quizGenMathRenderVersion = 0;
  let quizGenMathRenderQueue = Promise.resolve();

  function typesetQuizGenMath(container) {
    const mathJax = window.MathJax;
    if (!container || typeof mathJax?.typesetPromise !== 'function') return;
    const version = ++quizGenMathRenderVersion;
    quizGenMathRenderQueue = quizGenMathRenderQueue.catch(() => {}).then(() => {
      if (version !== quizGenMathRenderVersion || !container.isConnected) return undefined;
      return mathJax.typesetPromise([container]);
    }).catch((error) => console.warn('Could not typeset QuizGen math:', error));
  }

  window.addEventListener('medstudyflow-mathjax-ready', () => {
    typesetQuizGenMath($('#pageContent'));
  });

  function isEditableControl(element) {
    return Boolean(element?.matches?.('input, textarea, select, [contenteditable="true"]'));
  }

  function hasActivePointerInteraction() {
    const hasStroke = ['#examAnnotationCanvas', '#examScratchpadCanvas'].some((selector) => {
      const canvas = $(selector);
      return Boolean(canvas?.__msfActiveStroke);
    });
    const isDragging = $$('[data-scratchpad-drag-handle], .exam-scratchpad-paper')
      .some((surface) => surface.__msfActivePointerId !== undefined);
    return hasStroke || isDragging;
  }

  function hasActiveUiInteraction() {
    return isEditableControl(document.activeElement) || hasActivePointerInteraction();
  }

  function capturePendingFormState() {
    const active = document.activeElement;
    if (!isEditableControl(active)) return null;
    const container = $('#pageContent');
    const form = active.closest?.('form');
    if (!form || !container?.contains(form)) {
      return {
        formIndex: -1,
        fields: [{
          index: -1, id: active.id || '', name: active.name || '',
          tag: active.tagName, type: active.type || '',
          value: active.isContentEditable ? active.textContent : active.value,
          checked: Boolean(active.checked)
        }]
      };
    }
    const forms = Array.from(container.querySelectorAll('form'));
    return {
      formIndex: forms.indexOf(form),
      formId: form.id || '',
      fields: Array.from(form.elements).map((field, index) => ({
        index, id: field.id || '', name: field.name || '',
        tag: field.tagName, type: field.type || '',
        value: field.type === 'file' ? '' : field.value,
        checked: Boolean(field.checked),
        selectedValues: field.tagName === 'SELECT' && field.multiple
          ? Array.from(field.selectedOptions).map((option) => option.value) : null
      })).filter((field) => field.type !== 'file')
    };
  }

  function restorePendingFormState(container, snapshot) {
    if (!snapshot || !container) return;
    const forms = Array.from(container.querySelectorAll('form'));
    const form = snapshot.formId
      ? forms.find((item) => item.id === snapshot.formId)
      : forms[snapshot.formIndex];
    const controls = form
      ? Array.from(form.elements)
      : Array.from(container.querySelectorAll('input, textarea, select, [contenteditable="true"]'));
    snapshot.fields.forEach((saved) => {
      let field = saved.index >= 0 ? controls[saved.index] : null;
      if (!field || (saved.id && field.id !== saved.id) ||
          (!saved.id && saved.name && field.name !== saved.name) ||
          (saved.tag && field.tagName !== saved.tag)) {
        field = saved.id
          ? document.getElementById(saved.id)
          : controls.find((candidate) => candidate.name === saved.name && candidate.tagName === saved.tag);
      }
      if (!field || saved.type === 'file') return;
      if (field.type === 'checkbox' || field.type === 'radio') field.checked = Boolean(saved.checked);
      else if (field.isContentEditable) field.textContent = String(saved.value ?? '');
      else if (saved.selectedValues && field.multiple) {
        Array.from(field.options).forEach((option) => {
          option.selected = saved.selectedValues.includes(option.value);
        });
      } else if ('value' in field) field.value = String(saved.value ?? '');
    });
  }

  function schedulePendingCloudRenderFlush(delay = 260) {
    if (!pendingCloudRender) return;
    clearTimeout(pendingCloudRenderTimer);
    pendingCloudRenderTimer = window.setTimeout(() => {
      pendingCloudRenderTimer = null;
      flushPendingCloudRender();
    }, delay);
  }

  function flushPendingCloudRender() {
    if (!pendingCloudRender || hasActiveUiInteraction()) return false;
    clearTimeout(pendingCloudRenderTimer);
    pendingCloudRenderTimer = null;
    const formSnapshot = pendingCloudFormSnapshot;
    pendingCloudFormSnapshot = null;
    pendingCloudRender = false;
    render({ preserveUi: true, flushPending: true, formSnapshot });
    return true;
  }

  function getExamDraftCenterViewFingerprint() {
    const visibleDraftState = getExamDraftSyncRecords().map((record) => {
      const draft = record?.draft || {};
      const status = Array.isArray(draft.answerStatus) ? draft.answerStatus : [];
      return {
        id: String(record?.id || ''),
        title: String(draft.title || ''),
        subjectId: String(draft.subjectId || ''),
        total: Array.isArray(draft.questions) ? draft.questions.length : 0,
        answered: status.filter(Boolean).length,
        index: Math.max(0, Number(draft.index) || 0),
        mode: String(draft.mode || ''),
        deadlineAt: Number(draft.deadlineAt) || 0,
        practiceElapsedMs: Math.max(0, Number(draft.practiceElapsedMs) || 0)
      };
    });
    return stableExamDraftValue(visibleDraftState);
  }

  function render(options = {}) {
    const container = $('#pageContent');
    const existingExamDraftCenter = currentPage === 'quizgen'
      ? container.querySelector('.exam-draft-center') : null;
    // Compare against the state represented by the existing DOM, not the already-mutated
    // storage state. This is essential when a draft is removed before render() runs.
    const existingExamDraftFingerprint = existingExamDraftCenter
      ? String(existingExamDraftCenter.dataset.viewFingerprint || '') : '';
    const preserveUi = Boolean(options.preserveUi || options.flushPending);
    if (options.preserveUi && hasActiveUiInteraction()) {
      pendingCloudRender = true;
      pendingCloudFormSnapshot = capturePendingFormState() || pendingCloudFormSnapshot;
      return;
    }
    if (!options.flushPending) {
      pendingCloudRender = false;
      pendingCloudFormSnapshot = null;
      clearTimeout(pendingCloudRenderTimer);
      pendingCloudRenderTimer = null;
    }
    const scrollState = preserveUi ? {
      x: Number(window.scrollX) || 0,
      y: Number(window.scrollY) || 0,
      pageContentTop: Number(container.scrollTop) || 0,
      mainAreaTop: Number(document.querySelector('.main-area')?.scrollTop) || 0
    } : null;
    const openDetails = preserveUi
      ? Array.from(container.querySelectorAll('details')).map((item) => Boolean(item.open)) : [];
    try {
      document.body.classList.toggle('exam-focus-mode', currentPage === 'quizgen' && Boolean(activeExamSession));
      document.body.classList.toggle('study-test-focus-mode', currentPage === 'quizgen' && Boolean(activeStudySession?.mode === 'flashcards' && activeStudySession?.testMode));
      document.body.classList.toggle('study-flashcard-session-active', currentPage === 'quizgen' && Boolean(activeStudySession?.mode === 'flashcards'));
      document.body.classList.toggle('exam-scratchpad-maximized', currentPage === 'quizgen' && Boolean(activeExamSession?.scratchpadOpen && activeExamSession?.scratchpadMaximized));
      const legacyDetailsOpen = container.querySelector('.legacy-quiz-details')?.open || false;
      const pages = { dashboard: renderDashboard, analytics: renderAnalytics, recommendations: renderStudyRecommendations, subjects: renderSubjects, planner: renderPlanner, labmate: renderLabMate, quizgen: renderQuizGen, settings: renderSettings };
      examAnnotationResizeObservers.forEach((observer) => observer.disconnect());
      examAnnotationResizeObservers = [];
      if (typeof window.MathJax?.typesetClear === 'function') {
        try { window.MathJax.typesetClear([container]); }
        catch (error) { console.warn('Could not clear previous QuizGen math typesetting:', error); }
      }
      container.innerHTML = (pages[currentPage] || renderDashboard)();
      const renderedExamDraftCenter = currentPage === 'quizgen'
        ? container.querySelector('.exam-draft-center') : null;
      const renderedExamDraftFingerprint = renderedExamDraftCenter
        ? getExamDraftCenterViewFingerprint() : '';
      if (renderedExamDraftCenter) {
        renderedExamDraftCenter.dataset.viewFingerprint = renderedExamDraftFingerprint;
      }
      let reusedExamDraftCenter = false;
      if (existingExamDraftCenter && renderedExamDraftCenter &&
          existingExamDraftFingerprint &&
          existingExamDraftFingerprint === renderedExamDraftFingerprint) {
        // Reuse the live card, preserving its animations and visual state.
        // Only the surrounding QuizGen library content needs to be refreshed.
        renderedExamDraftCenter.replaceWith(existingExamDraftCenter);
        reusedExamDraftCenter = true;
      }
      if (!reusedExamDraftCenter && container.querySelector('.exam-draft-feed-stage')) {
        window.requestAnimationFrame(() => syncExamDraftFeedLayout({ animate: false }));
      }
      if (currentPage === 'planner') queueMyCourseVilleStatusRefresh();
      typesetQuizGenMath(container);
      const legacyDetails = container.querySelector('.legacy-quiz-details');
      if (legacyDetails && legacyDetailsOpen) legacyDetails.open = true;
      if (preserveUi) {
        Array.from(container.querySelectorAll('details')).forEach((item, index) => {
          if (openDetails[index]) item.open = true;
        });
        restorePendingFormState(container, options.formSnapshot || null);
        window.requestAnimationFrame(() => {
          try { window.scrollTo(scrollState.x, scrollState.y); } catch (error) {}
          container.scrollTop = scrollState.pageContentTop;
          const mainArea = document.querySelector('.main-area');
          if (mainArea) mainArea.scrollTop = scrollState.mainAreaTop;
        });
      }
      if (currentPage === 'quizgen' && activeExamSession && !activeExamSession.finished && !activeExamSession.reviewOnly) {
        initializeExamAnnotationTools();
      } else {
        document.body.classList.remove('exam-annotation-drawing');
      }
    } catch (error) {
      console.error('MT StudyFlow could not render the current page:', error);
      document.body.classList.remove('exam-focus-mode', 'study-test-focus-mode', 'exam-scratchpad-maximized', 'exam-annotation-drawing');
      container.innerHTML = `<section class="panel app-render-error" role="alert">
        <div class="eyebrow">PAGE RENDER ERROR</div>
        <h1>ไม่สามารถแสดงหน้านี้ได้</h1>
        <p>ระบบพบข้อผิดพลาดระหว่างแสดงเนื้อหา ข้อมูลที่บันทึกไว้ยังไม่ถูกลบ กรุณาลองแสดงหน้าอีกครั้ง</p>
        <button type="button" class="btn btn-outline" data-render-retry>ลองอีกครั้ง</button>
      </section>`;
      container.querySelector('[data-render-retry]')?.addEventListener('click', render);
    }
  }

  function renderDashboard() {
    const pending = state.tasks.filter((task) => !task.done);
    const overdue = pending.filter((task) => task.due && task.due < todayISO());
    const completed = state.tasks.filter((task) => task.done).length;
    const avgScore = state.attempts.length ? Math.round(state.attempts.reduce((sum, attempt) => sum + attempt.percent, 0) / state.attempts.length) : null;
    const nextTasks = [...pending].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 4);
    const recentAttempts = [...state.attempts].sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
    const greeting = new Date().getHours() < 12 ? 'สวัสดีตอนเช้า' : new Date().getHours() < 18 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
    const resumeExam = getResumeExamDraft();
    const resumeAnswered = resumeExam?.answerStatus?.filter(Boolean).length || 0;
    const resumeSummary = !resumeExam ? '' : resumeExam.mode === 'timed'
      ? 'โหมดสอบจับเวลา · เหลือเวลา ' + formatExamTime(Math.max(0, Math.ceil(((Number(resumeExam.deadlineAt) || Date.now()) - Date.now()) / 1000)))
      : 'โหมดฝึก · ตอบแล้ว ' + resumeAnswered + ' / ' + resumeExam.questions.length + ' ข้อ';
    const resumePanel = resumeExam ? '<section class="panel exam-resume-panel"><div class="exam-resume-copy"><span class="eyebrow">EXAM IN PROGRESS</span><h3>' + escapeHTML(resumeExam.title || 'ข้อสอบที่ทำค้างไว้') + '</h3><p>' + escapeHTML(resumeSummary) + '</p><small>บันทึกในอุปกรณ์นี้ และซิงก์ผ่าน Cloud เมื่อเข้าสู่บัญชีเดียวกัน</small></div><button class="btn btn-primary" data-action="exam-session-resume" data-draft-id="' + escapeHTML(resumeExam.draftId || '') + '">ทำข้อสอบต่อ →</button></section>' : '';
    return `
      <div class="welcome-row"><div><div class="eyebrow">PERSONAL LEARNING SPACE</div><h1>${greeting} 👋</h1><p class="muted">ค่อย ๆ เรียนรู้และพัฒนาตัวเองไปทีละวัน</p></div><div class="date-chip">◷ &nbsp;${new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
      <section class="hero-panel"><div class="hero-copy"><span class="hero-kicker">YOUR STUDY JOURNEY</span><h2>วางแผนวันนี้<br>เพื่อเป้าหมายที่ชัดเจน</h2><p>รวมตารางเรียน งาน เครื่องมือแล็บ และการทบทวนบทเรียนไว้ในพื้นที่เดียว</p><button class="btn btn-light" data-go="planner">ไปที่ Study Planner <span>→</span></button></div><div class="hero-graphic"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="hero-orb"><span>✦</span></div><div class="float-note note-a">✓ &nbsp; Study smart</div><div class="float-note note-b">${sidebarSymbol('labmate')} &nbsp; Lab tools</div><div class="float-note note-c">${sidebarSymbol('quizgen')} &nbsp; Practice</div></div></section>
      ${resumePanel}
      <div class="stats-grid">
        <article class="stat-card"><div class="stat-icon blue">${sidebarSymbol('subjects')}</div><div><span class="stat-label">รายวิชาทั้งหมด</span><strong>${state.subjects.length}</strong><small>วิชาที่บันทึกไว้</small></div></article>
        <article class="stat-card"><div class="stat-icon orange">${sidebarSymbol('planner')}</div><div><span class="stat-label">งานที่ต้องทำ</span><strong>${pending.length}</strong><small>${overdue.length ? `${overdue.length} งานเลยกำหนด` : 'งานที่ยังไม่เสร็จ'}</small></div></article>
        <article class="stat-card"><div class="stat-icon green">✓</div><div><span class="stat-label">งานที่เสร็จแล้ว</span><strong>${completed}</strong><small>จากทั้งหมด ${state.tasks.length} งาน</small></div></article>
        <article class="stat-card"><div class="stat-icon purple">${sidebarSymbol('quizgen')}</div><div><span class="stat-label">คะแนน Quiz เฉลี่ย</span><strong>${avgScore === null ? '—' : `${avgScore}%`}</strong><small>${state.attempts.length} ครั้งที่ทำแบบทดสอบ</small></div></article>
      </div>
      <div class="section-grid dashboard-grid">
        <section class="panel"><div class="panel-heading"><div><h3>งานที่กำลังจะมาถึง</h3><p>จัดลำดับสิ่งที่ต้องทำของคุณ</p></div><button class="text-button" data-go="planner">ดูทั้งหมด →</button></div>
          ${nextTasks.length ? `<div class="task-list">${nextTasks.map(taskRow).join('')}</div>` : emptyState(sidebarSymbol('planner'), 'ยังไม่มีงานที่ต้องทำ', 'เพิ่มงานหรือกำหนดส่งใน Study Planner เพื่อเริ่มวางแผน', 'planner', 'เพิ่มงานแรก')}
        </section>
        <section class="panel quick-panel"><div class="panel-heading"><div><h3>ทางลัด</h3><p>ไปยังเครื่องมือที่ใช้บ่อย</p></div></div><div class="quick-links"><button class="quick-link" data-go="subjects"><span class="quick-icon q-blue">${sidebarSymbol('subjects')}</span><span><b>เพิ่มรายวิชา</b><small>จัดหมวดหมู่เนื้อหาที่เรียน</small></span><i>→</i></button><button class="quick-link" data-go="labmate"><span class="quick-icon q-green">${sidebarSymbol('labmate')}</span><span><b>คำนวณในแล็บ</b><small>เปิดเครื่องมือ LabMate</small></span><i>→</i></button><button class="quick-link" data-go="quizgen"><span class="quick-icon q-purple">${sidebarSymbol('quizgen')}</span><span><b>ทบทวนด้วย Quiz</b><small>ฝึกทำข้อสอบส่วนตัว</small></span><i>→</i></button><button class="quick-link" data-go="recommendations"><span class="quick-icon q-orange">${sidebarSymbol('recommendations')}</span><span><b>คำแนะนำการเรียน</b><small>จัดลำดับงานและบทที่ควรทบทวน</small></span><i>→</i></button></div></section>
      </div>
      <section class="panel recent-panel"><div class="panel-heading"><div><h3>ผลการทบทวนล่าสุด</h3><p>ติดตามพัฒนาการจากการทำแบบทดสอบ</p></div><button class="text-button" data-action="quizgen-open-history">ดูประวัติทั้งหมด →</button></div>${recentAttempts.length ? `<div class="attempt-list">${recentAttempts.map((attempt) => `<div class="attempt-row"><div class="attempt-badge">${sidebarSymbol('quizgen')}</div><div class="attempt-info"><b>${escapeHTML(attempt.title || 'แบบทดสอบ')}</b><small>${escapeHTML(attempt.subject || 'ไม่ระบุวิชา')} · ${new Date(attempt.createdAt).toLocaleDateString('th-TH')}</small></div><strong class="score-text">${attempt.percent}%</strong></div>`).join('')}</div>` : `<div class="inline-empty">ยังไม่มีประวัติการทำ Quiz เริ่มสร้างคลังข้อสอบของคุณได้ในเมนู QuizGen</div>`}</section>`;
  }

  function taskRow(task) {
    const isOverdue = !task.done && task.due && task.due < todayISO();
    return `<div class="task-row"><button class="check-button ${task.done ? 'checked' : ''}" data-action="toggle-task" data-id="${escapeHTML(task.id)}" aria-label="เปลี่ยนสถานะงาน">${task.done ? '✓' : ''}</button><div class="task-main"><b class="${task.done ? 'task-done' : ''}">${escapeHTML(task.title)}</b><small>${escapeHTML(subjectName(task.subjectId))}</small></div><span class="task-date ${isOverdue ? 'overdue' : ''}">${isOverdue ? 'เลยกำหนด · ' : ''}${formatDate(task.due)}</span></div>`;
  }
  function emptyState(icon, title, description, page, button) {
    return `<div class="empty-state"><div class="empty-icon">${icon}</div><b>${title}</b><p>${description}</p><button class="btn btn-primary btn-small" data-go="${page}">${button}</button></div>`;
  }



  function buildStudyRecommendations() {
    const recommendations = [];
    const nowDate = new Date(todayISO() + 'T00:00:00');
    const utcDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const pendingTasks = state.tasks.filter((task) => !task.done);
    pendingTasks.forEach((task) => {
      let priority = 48;
      let timing = 'ยังไม่กำหนดวันส่ง';
      if (task.due) {
        const dueDate = new Date(String(task.due) + 'T00:00:00');
        if (!Number.isNaN(dueDate.getTime())) {
          const daysLeft = Math.round((utcDay(dueDate) - utcDay(nowDate)) / 86400000);
          if (daysLeft < 0) {
            priority = 100;
            timing = 'เลยกำหนด ' + Math.abs(daysLeft) + ' วัน';
          } else if (daysLeft === 0) {
            priority = 98;
            timing = 'ครบกำหนดวันนี้';
          } else if (daysLeft <= 3) {
            priority = 94 - daysLeft;
            timing = 'เหลือ ' + daysLeft + ' วัน';
          } else if (daysLeft <= 7) {
            priority = 84 - daysLeft;
            timing = 'เหลือ ' + daysLeft + ' วัน';
          } else {
            priority = 45;
            timing = 'กำหนดส่ง ' + formatDate(task.due);
          }
        }
      }
      recommendations.push({
        type: 'task', priority, category: 'งานและกำหนดส่ง',
        title: String(task.title || 'งานที่ยังไม่เสร็จ'),
        reason: timing + ' · ' + subjectName(task.subjectId),
        action: 'เปิด Study Planner', page: 'planner'
      });
    });

    const topicStats = new Map();
    const attemptedQuestionIds = new Set();
    state.attempts.forEach((attempt) => {
      if (!Array.isArray(attempt.details)) return;
      attempt.details.forEach((detail) => {
        if (typeof detail?.correct !== 'boolean') return;
        const questionId = String(detail.questionId || '');
        if (questionId) attemptedQuestionIds.add(questionId);
        const question = state.questions.find((item) => String(item.id) === questionId);
        const topic = String(detail.topic || question?.topic || 'ไม่ระบุบท').trim() || 'ไม่ระบุบท';
        const subjectId = String(question?.subjectId || '');
        const subject = subjectId ? subjectName(subjectId) : String(attempt.subject || 'ไม่ระบุรายวิชา');
        const key = (subjectId || subject) + '::' + topic;
        if (!topicStats.has(key)) topicStats.set(key, { topic, subject, correct: 0, total: 0 });
        const stat = topicStats.get(key);
        stat.total += 1;
        if (detail.correct) stat.correct += 1;
      });
    });

    [...topicStats.values()].forEach((stat) => {
      if (stat.total < 3) return;
      const accuracy = Math.round((stat.correct / stat.total) * 100);
      if (accuracy > 70) return;
      recommendations.push({
        type: 'topic',
        priority: 82 + Math.round((70 - accuracy) * 0.2),
        category: 'หัวข้อที่ควรทบทวน',
        title: stat.topic,
        reason: stat.subject + ' · ตอบถูก ' + accuracy + '% จาก ' + stat.total + ' ข้อ',
        action: 'ฝึกหัวข้อนี้ใน QuizGen', page: 'quizgen'
      });
    });

    const latestStudyOutcome = new Map();
    [...state.attempts].sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0)).forEach((attempt) => {
      if (!Array.isArray(attempt.details)) return;
      attempt.details.forEach((detail) => {
        const questionId = String(detail?.questionId || '');
        if (questionId && typeof detail.correct === 'boolean') latestStudyOutcome.set(questionId, detail.correct);
      });
    });
    const wrongStudyCards = [...latestStudyOutcome.entries()].filter(([questionId, correct]) =>
      correct === false && isStudySetCard(state.questions.find((question) => String(question.id) === questionId))
    ).length;
    const wrongCount = getWrongQuestionPool().length + wrongStudyCards;
    if (wrongCount) {
      recommendations.push({
        type: 'review', priority: 79, category: 'ทบทวนข้อที่เคยผิด',
        title: 'มีข้อสอบหรือบัตรที่ยังตอบผิด ' + wrongCount + ' รายการ',
        reason: 'เปิด QuizGen เพื่อกลับไปฝึกข้อที่ผลล่าสุดยังไม่ถูกต้อง',
        action: 'เปิด QuizGen', page: 'quizgen'
      });
    }

    getStudySets().forEach((set) => {
      const untriedCount = set.cards.filter((card) => !attemptedQuestionIds.has(String(card.id))).length;
      if (!untriedCount) return;
      recommendations.push({
        type: 'study-set', priority: 67, category: 'ชุดการเรียนที่ยังไม่เคยฝึก',
        title: set.title,
        reason: (set.subjectId ? subjectName(set.subjectId) : 'ไม่ระบุรายวิชา') + ' · ยังไม่เคยฝึก ' + untriedCount + ' บัตร',
        action: 'เปิดชุดการเรียน', page: 'quizgen'
      });
    });

    const untriedBySubject = new Map();
    getLegacyQuestions().forEach((question) => {
      if (attemptedQuestionIds.has(String(question.id))) return;
      const subjectId = String(question.subjectId || '');
      const key = subjectId || 'unsorted';
      if (!untriedBySubject.has(key)) untriedBySubject.set(key, { subjectId, count: 0 });
      untriedBySubject.get(key).count += 1;
    });
    [...untriedBySubject.values()].forEach((item) => {
      const subject = item.subjectId ? subjectName(item.subjectId) : 'คลังข้อสอบรวม';
      recommendations.push({
        type: 'practice', priority: 66, category: 'เนื้อหาที่ยังไม่เคยฝึก',
        title: subject,
        reason: 'มีข้อสอบที่ยังไม่พบประวัติการทำ ' + item.count + ' ข้อ',
        action: 'เริ่มฝึกใน QuizGen', page: 'quizgen'
      });
    });

    const selected = recommendations.sort((a, b) => b.priority - a.priority).slice(0, 6);
    if (!selected.length) {
      if (!pendingTasks.length) {
        selected.push({
          type: 'starter', priority: 50, category: 'วางแผนการเรียน',
          title: 'เพิ่มงานหรือหัวข้ออ่านหนังสือ',
          reason: 'เมื่อมีงานและกำหนดส่ง ระบบจะช่วยจัดลำดับสิ่งที่ควรทำก่อน',
          action: 'เปิด Study Planner', page: 'planner'
        });
      }
      if (!getLegacyQuestions().length && !getStudySets().length) {
        selected.push({
          type: 'starter', priority: 45, category: 'เริ่มฝึกทำข้อสอบ',
          title: 'สร้างชุดการเรียนแรก',
          reason: 'ใส่คำถามและคำตอบเพื่อสร้าง Flashcards หรือแบบฝึกหลายรูปแบบ',
          action: 'เปิด QuizGen', page: 'quizgen'
        });
      } else if (!state.attempts.length) {
        selected.push({
          type: 'starter', priority: 45, category: 'เริ่มฝึกทำข้อสอบ',
          title: 'เริ่มฝึกจากชุดการเรียนของคุณ',
          reason: 'เลือก Flashcards หรือแบบทดสอบใน QuizGen เพื่อเริ่มบันทึกผลการฝึก',
          action: 'เริ่มทำ Quiz', page: 'quizgen'
        });
      } else if (getStudySets().length) {
        selected.push({
          type: 'starter', priority: 45, category: 'ทบทวนต่อเนื่อง',
          title: 'ทบทวนชุดการเรียนที่มีอยู่',
          reason: 'เลือก Flashcards หรือแบบฝึกอีกโหมดเพื่อฝึกซ้ำจากชุดเดิม',
          action: 'เปิดชุดการเรียน', page: 'quizgen'
        });
      }
    }
    return selected;
  }

  function renderStudyRecommendations() {
    const items = buildStudyRecommendations();
    const priorityLabel = (score) => score >= 95 ? 'เร่งด่วน' : score >= 82 ? 'ควรทำก่อน' : score >= 65 ? 'แนะนำ' : 'ทั่วไป';
    const cards = items.map((item, index) => {
      const priorityClass = item.priority >= 95 ? 'urgent' : item.priority >= 82 ? 'high' : item.priority >= 65 ? 'medium' : 'normal';
      return '<article class="panel recommendation-card"><div class="recommendation-card-top"><span class="recommendation-category">' + escapeHTML(item.category) + '</span><span class="recommendation-priority priority-' + priorityClass + '">' + priorityLabel(item.priority) + '</span></div><div class="recommendation-main"><span class="recommendation-number">' + (index + 1) + '</span><div><h3>' + escapeHTML(item.title) + '</h3><p>' + escapeHTML(item.reason) + '</p></div></div><div class="recommendation-card-actions"><button class="btn btn-outline btn-small" data-go="' + escapeHTML(item.page) + '">' + escapeHTML(item.action) + ' →</button></div></article>';
    }).join('');
    return '<div class="page-heading"><div><div class="eyebrow">SMART STUDY RECOMMENDATION</div><h1>คำแนะนำการเรียน</h1><p class="muted">ช่วยจัดลำดับสิ่งที่ควรทำ โดยดูจากกำหนดส่งงานและผลการฝึก Quiz ของคุณ</p></div><div class="heading-stat"><strong>' + items.length + '</strong><span>คำแนะนำวันนี้</span></div></div>' +
      '<section class="panel recommendation-intro"><div class="recommendation-intro-icon">' + sidebarSymbol('recommendations') + '</div><div><b>เริ่มจากสิ่งที่สำคัญที่สุดก่อน</b><p>รายการด้านล่างเรียงตามความเร่งด่วนและข้อมูลการเรียนที่บันทึกไว้ สามารถปรับแผนได้ตามเวลาจริงของคุณ</p></div></section>' +
      '<section class="recommendation-list">' + cards + '</section>' +
      '<p class="recommendation-method">หลักการจัดลำดับ: งานเลยกำหนด/ใกล้ครบกำหนดมาก่อน ตามด้วยหัวข้อที่มีคำตอบอย่างน้อย 3 ครั้งและความแม่นยำไม่เกิน 70% จากนั้นจึงแนะนำการทบทวนข้อผิดและข้อสอบที่ยังไม่เคยทำ คำแนะนำคำนวณจากข้อมูลในอุปกรณ์ของคุณ ไม่ได้เป็นการประเมินความสามารถทางการแพทย์</p>';
  }

  function renderAnalytics() {
    const model = AdvancedAnalytics.buildLearningAnalytics({
      attempts: state.attempts, questions: state.questions,
      rangeDays: analyticsRangeDays, now: Date.now(), scheduler: SpacedRepetition
    });
    const rangeLabel = analyticsRangeDays === 0 ? 'ตลอดเวลา' : analyticsRangeDays + ' วันล่าสุด';
    const percent = (value) => value === null || value === undefined ? '—' : Math.round(value) + '%';
    const delta = (value) => value === null ? 'ยังเปรียบเทียบไม่ได้' : (value > 0 ? '+' : '') + value + ' จุดเปอร์เซ็นต์';
    const deltaClass = (value) => value === null || value === 0 ? 'is-neutral' : value > 0 ? 'is-positive' : 'is-negative';
    const rangeControls = [[30,'30 วัน'],[90,'90 วัน'],[365,'1 ปี'],[0,'ทั้งหมด']].map(([days,label]) =>
      '<button type="button" class="' + (analyticsRangeDays === days ? 'is-active' : '') +
      '" data-action="analytics-range" data-days="' + days + '" aria-pressed="' + (analyticsRangeDays === days) + '">' + label + '</button>'
    ).join('');

    const trend = model.trend.length
      ? '<div class="analytics-trend">' + model.trend.map((item) => {
          const date = new Date(item.time).toLocaleDateString('th-TH',{day:'numeric',month:'short'});
          return '<div class="analytics-trend-item" title="' + escapeHTML(item.title) + ' · ' + item.percent +
            '%"><div class="analytics-trend-bar" style="height:' + Math.max(4,item.percent) +
            '%"><b>' + item.percent + '%</b></div><small>' + escapeHTML(date) + '</small></div>';
        }).join('') + '</div><p class="analytics-footnote">10 ครั้งล่าสุดในช่วงที่เลือก เรียงจากซ้ายไปขวาตามเวลา</p>'
      : '<div class="analytics-empty compact">ยังไม่มีประวัติในช่วงเวลานี้</div>';

    const subjects = model.subjects.length
      ? '<div class="analytics-performance-list">' + model.subjects.map((item) =>
          '<div class="analytics-performance-row"><div class="analytics-row-heading"><b>' + escapeHTML(item.name) +
          '</b><span>' + percent(item.accuracy) + ' · ' + item.attempts + ' ครั้ง</span></div>' +
          '<div class="analytics-progress"><span style="width:' + (item.accuracy || 0) + '%"></span></div>' +
          '<small>' + item.correct + ' / ' + item.total + ' ข้อที่ตอบถูก</small></div>'
        ).join('') + '</div>'
      : '<div class="analytics-empty compact">ยังไม่มีข้อมูลรายวิชา</div>';

    const masteryClass = (value) => value === 'ชำนาญ' ? 'is-mastered' : value === 'ควรทบทวน' ? 'is-review' : 'is-building';
    const topics = model.topics.length
      ? '<div class="analytics-mastery-list">' + model.topics.slice(0,12).map((item) =>
          '<article class="analytics-mastery-row"><div class="analytics-mastery-copy"><b>' + escapeHTML(item.topic) +
          '</b><small>' + escapeHTML(item.subject) + ' · ตอบแล้ว ' + item.total + ' ข้อ</small></div>' +
          '<div class="analytics-mastery-result"><strong>' + percent(item.accuracy) +
          '</strong><span class="analytics-mastery-status ' + masteryClass(item.status) + '">' + item.status +
          '</span></div></article>'
        ).join('') + '</div><p class="analytics-footnote">ชำนาญ: อย่างน้อย 5 ข้อและแม่นยำ ≥85% · ควรทบทวน: อย่างน้อย 3 ข้อและแม่นยำ <70% · อื่น ๆ: กำลังพัฒนา</p>'
      : '<div class="analytics-empty compact">ยังไม่มีข้อมูลรายข้อเพียงพอสำหรับประเมินระดับความชำนาญ</div>';

    const maxWeek = Math.max(1,...model.weekly.map((week)=>week.attempts));
    const weekly = model.weekly.map((week) =>
      '<div class="analytics-week-column" title="' + escapeHTML(week.label) + ' · ' + week.attempts +
      ' ครั้ง · ' + (week.accuracy === null ? 'ไม่มีคำตอบ' : week.accuracy + '%') + '">' +
      '<div class="analytics-week-bar-wrap"><div class="analytics-week-bar" style="height:' +
      (week.attempts ? Math.max(8,week.attempts/maxWeek*100) : 3) + '%"></div></div>' +
      '<b>' + week.attempts + '</b><small>' + escapeHTML(week.label) + '</small></div>'
    ).join('');
    const totalWeekly = model.weekly.reduce((sum,week)=>sum+week.attempts,0);
    const weeklyPanel = totalWeekly
      ? '<div class="analytics-weekly-chart">' + weekly + '</div><div class="analytics-weekly-legend"><span>' +
        totalWeekly + ' ครั้งใน 8 สัปดาห์ล่าสุด</span><span>' + model.weekly.reduce((sum,week)=>sum+week.total,0) +
        ' คำตอบที่ใช้คำนวณ</span></div>'
      : '<div class="analytics-empty compact">ยังไม่มีกิจกรรมใน 8 สัปดาห์ล่าสุด</div>';

    const modes = model.modes.length
      ? '<div class="analytics-mode-list">' + model.modes.map((item) =>
          '<div class="analytics-mode-row"><div><b>' + escapeHTML(item.name) + '</b><small>' +
          item.attempts + ' ครั้ง</small></div><strong>' + percent(item.averagePercent) + '</strong></div>'
        ).join('') + '</div>'
      : '<div class="analytics-empty compact">ยังไม่มีข้อมูลรูปแบบการฝึก</div>';

    const spaced = model.spaced;
    const dueSets = getSpacedReviewSets().filter((set)=>set.spacedStats.due>0)
      .sort((a,b)=>b.spacedStats.due-a.spacedStats.due).slice(0,4);
    const dueSetMarkup = dueSets.length
      ? '<div class="analytics-review-set-list">' + dueSets.map((set) =>
          '<div class="analytics-review-set-row"><div><b>' + escapeHTML(set.title) + '</b><small>' +
          set.spacedStats.due + ' ใบถึงกำหนด · ' + set.cards.length + ' ใบทั้งหมด</small></div>' +
          '<button type="button" class="btn btn-outline btn-small" data-go="quizgen">เปิด QuizGen</button></div>'
        ).join('') + '</div>'
      : '<div class="analytics-empty compact">ไม่มีบัตรที่ถึงกำหนดในขณะนี้</div>';
    const spacedPanel = spaced.total
      ? '<div class="analytics-spaced-metrics"><div><span>บัตรทั้งหมด</span><b>' + spaced.total +
        '</b></div><div><span>ถึงกำหนดแล้ว</span><b>' + spaced.dueNow +
        '</b></div><div><span>ถึงกำหนดใน 7 วัน</span><b>' + spaced.dueNext7Days +
        '</b></div><div><span>ทบทวนต่อเนื่อง</span><b>' + spaced.mature +
        '</b></div><div><span>รอบที่บันทึก</span><b>' + spaced.reviewCount +
        '</b></div><div><span>ครั้งที่ตอบ Again</span><b>' + spaced.lapses +
        '</b></div></div><p class="analytics-footnote">นับบัตรใหม่เป็นบัตรที่ถึงกำหนด และช่วง 7 วันเริ่มจากเวลาปัจจุบัน</p>' + dueSetMarkup
      : '<div class="analytics-empty compact">สร้างชุด Flashcards และเริ่มให้คะแนนหลังทบทวนเพื่อสะสมข้อมูล</div>';

    const comparePanel = analyticsRangeDays
      ? '<section class="panel analytics-comparison-panel"><div><h3>เปรียบเทียบกับช่วงก่อนหน้า</h3><p>ช่วงนี้ ' +
        percent(model.averagePercent) + ' · ก่อนหน้า ' + percent(model.previousAveragePercent) +
        '</p></div><div class="analytics-comparison-result"><span class="analytics-change ' + deltaClass(model.averageChange) +
        '">' + delta(model.averageChange) + '</span><small>' + model.attempts + ' ครั้ง · ก่อนหน้า ' +
        model.previousAttempts + ' ครั้ง</small></div></section>'
      : '<section class="panel analytics-comparison-panel"><div><h3>แนวโน้ม 5 ครั้งล่าสุด</h3><p>เทียบ 5 ครั้งล่าสุดกับ 5 ครั้งก่อนหน้า</p></div>' +
        '<div class="analytics-comparison-result"><div>ล่าสุด ' + percent(model.recentFiveAverage) + ' · ก่อนหน้า ' +
        percent(model.previousFiveAverage) + '</div><span class="analytics-change ' + deltaClass(model.improvement) +
        '">' + delta(model.improvement) + '</span></div></section>';

    const recentRows = [...state.attempts].filter((item) => {
      const time = Number(item.createdAt);
      return Number.isFinite(time) && (!model.rangeDays || time >= model.rangeStartAt) && time <= Date.now() && getPercentForAnalytics(item) !== null;
    }).sort((a,b)=>Number(b.createdAt)-Number(a.createdAt)).slice(0,6);
    const recent = recentRows.length
      ? '<div class="attempt-list">' + recentRows.map((item) =>
          '<div class="attempt-row"><div class="attempt-badge">' + sidebarSymbol('quizgen') + '</div><div class="attempt-info"><b>' +
          escapeHTML(item.title || 'แบบทดสอบ') + '</b><small>' + escapeHTML(item.subject || 'ไม่ระบุวิชา') +
          ' · ' + new Date(Number(item.createdAt)).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric'}) +
          '</small></div><strong class="score-text">' + Math.round(getPercentForAnalytics(item)) + '%</strong></div>'
        ).join('') + '</div>'
      : '<div class="analytics-empty compact">ยังไม่มีประวัติในช่วงเวลานี้</div>';

    const exam = model.exam;
    const examBreakdownRows = (items, labelField) => items.length
      ? '<div class="analytics-exam-breakdown-list">' + items.slice(0, 8).map((item) => {
          const label = item[labelField] || item.name || 'ไม่ระบุ';
          const accuracyWidth = Math.max(0, Math.min(100, item.accuracy || 0));
          return '<div class="analytics-exam-breakdown-row"><div class="analytics-exam-breakdown-copy"><b>' +
            escapeHTML(label) + '</b><small>' + item.attempts + ' ครั้ง · ตอบถูก ' + item.correct +
            ' · ตอบผิด ' + item.wrong + ' · ไม่ตอบ ' + item.unanswered + '</small></div>' +
            '<div class="analytics-exam-breakdown-result"><strong>' + percent(item.accuracy) +
            '</strong><div class="analytics-progress"><span style="width:' + accuracyWidth + '%"></span></div>' +
            '<small>คำตอบ ' + item.answered + ' ตัวอย่าง</small></div></div>';
        }).join('') + '</div>'
      : '<div class="analytics-empty compact">ยังไม่มีข้อมูลรายข้อในช่วงเวลานี้</div>';

    const examTypes = examBreakdownRows(exam.types, 'name');
    const examSubjects = examBreakdownRows(exam.subjects, 'name');
    const examTopics = examBreakdownRows(exam.topics, 'topic');
    const examModes = exam.modes.length
      ? '<div class="analytics-exam-mode-list">' + exam.modes.map((item) =>
          '<article class="analytics-exam-mode-row"><div><b>' + escapeHTML(item.name) + '</b><small>' +
          item.attempts + ' ครั้ง · คะแนนเฉลี่ย ' + percent(item.averageScore) +
          ' · ความแม่นยำ ' + percent(item.accuracy) + '</small><small>ตอบถูก ' + item.correct +
          ' · ตอบผิด ' + item.wrong + ' · ไม่ตอบ ' + item.unanswered + '</small></div>' +
          '<strong>' + (item.averageElapsedMinutes === null ? '—' : item.averageElapsedMinutes + ' นาที') +
          '</strong></article>'
        ).join('') + '</div>'
      : '<div class="analytics-empty compact">ยังไม่มีข้อมูลโหมดการทำข้อสอบ</div>';

    const frequentMisses = exam.frequentMisses.length
      ? '<div class="analytics-frequent-miss-list">' + exam.frequentMisses.map((item) =>
          '<article class="analytics-frequent-miss-row"><div><b>' + escapeHTML(item.prompt) + '</b><small>' +
          escapeHTML(item.subject) + ' · ' + escapeHTML(item.topic) + ' · ' + escapeHTML(item.type) +
          '</small></div><div class="analytics-frequent-miss-stats"><strong>ผิด ' + item.wrong + ' / ' +
          item.answered + ' ครั้ง</strong><small>ไม่ตอบ ' + item.unanswered + ' · ความแม่นยำ ' +
          percent(item.accuracy) + '</small></div></article>'
        ).join('') + '</div>'
      : '<div class="analytics-empty compact">' + (exam.detailedAttempts
          ? 'ยังไม่มีข้อที่ตอบผิดซ้ำอย่างน้อย 2 ครั้งในช่วงเวลานี้'
          : 'ยังไม่มีรายละเอียดคำตอบรายข้อที่ส่งแล้วสำหรับวิเคราะห์') + '</div>';
    const summaryOnlyNote = exam.summaryOnlyAttempts
      ? '<p class="analytics-footnote">มีอีก ' + exam.summaryOnlyAttempts +
        ' ครั้งที่บันทึกเฉพาะคะแนนโดยไม่มีรายละเอียดรายข้อ จึงไม่นำมาคำนวณแยกหัวข้อหรือประเภทข้อสอบ</p>'
      : '';
    const examAnalyticsPanel = '<section class="panel analytics-exam-panel"><div class="panel-heading"><div>' +
      '<span class="eyebrow">ADVANCED EXAM ANALYTICS</span><h3>การวิเคราะห์ผลสอบเชิงลึก</h3>' +
      '<p>แยกผลตามรายวิชา หัวข้อ ประเภทข้อสอบ และโหมด โดยใช้เฉพาะประวัติที่ส่งแล้ว</p></div>' +
      '<span class="analytics-exam-count">' + exam.attempts + ' ครั้ง</span></div>' +
      '<div class="analytics-exam-summary">' +
      '<div><span>ความแม่นยำ</span><b>' + percent(exam.accuracy) + '</b><small>' + exam.correctCount + ' / ' + exam.answeredCount + ' คำตอบ</small></div>' +
      '<div><span>ตอบผิด</span><b>' + exam.wrongCount + '</b><small>แยกจากข้อที่ไม่ได้ตอบ</small></div>' +
      '<div><span>ไม่ได้ตอบ</span><b>' + exam.unansweredCount + '</b><small>ไม่รวมในตัวหารความแม่นยำ</small></div>' +
      '<div><span>เวลาเฉลี่ย</span><b>' + (exam.averageElapsedMinutes === null ? '—' : exam.averageElapsedMinutes) +
        (exam.averageElapsedMinutes === null ? '' : ' นาที') + '</b><small>' + exam.elapsedSessions + ' ครั้งที่มีข้อมูลเวลา</small></div>' +
      '</div>' +
      '<div class="analytics-exam-grid"><section><h4>ผลตามประเภทข้อสอบ</h4>' + examTypes + '</section>' +
      '<section><h4>ผลตามโหมดการทำข้อสอบ</h4>' + examModes + '</section></div>' +
      '<div class="analytics-exam-grid"><section><h4>ผลตามรายวิชา</h4>' + examSubjects + '</section>' +
      '<section><h4>ผลตามหัวข้อ</h4>' + examTopics + '</section></div>' +
      '<section class="analytics-exam-misses"><div class="panel-heading"><div><h4>ข้อที่มักตอบผิด</h4>' +
      '<p>แสดงเมื่อมีคำตอบอย่างน้อย 2 ครั้งและตอบผิดอย่างน้อย 2 ครั้ง</p></div></div>' +
      frequentMisses + '</section>' + summaryOnlyNote + '</section>';

    return '<div class="page-heading"><div><div class="eyebrow">ADVANCED LEARNING ANALYTICS</div><h1>Learning Analytics</h1>' +
      '<p class="muted">วิเคราะห์ความก้าวหน้า ความสม่ำเสมอ ความชำนาญรายหัวข้อ และการทบทวน Flashcards</p></div>' +
      '<div class="heading-stat"><strong>' + model.attempts + '</strong><span>ครั้งในช่วงที่เลือก</span></div></div>' +
      '<section class="analytics-range-toolbar"><div><b>ช่วงเวลาที่วิเคราะห์</b><small>' + rangeLabel +
      '</small></div><div class="analytics-range-switch" role="group" aria-label="เลือกช่วงเวลาวิเคราะห์">' + rangeControls + '</div></section>' +
      '<div class="stats-grid analytics-stat-grid">' +
      '<article class="stat-card"><div class="stat-icon purple">◈</div><div><span class="stat-label">คะแนนเฉลี่ย</span><strong>' + percent(model.averagePercent) + '</strong><small>' + rangeLabel + '</small></div></article>' +
      '<article class="stat-card"><div class="stat-icon green">↑</div><div><span class="stat-label">คะแนนสูงสุด</span><strong>' + percent(model.bestPercent) + '</strong><small>ในช่วงที่เลือก</small></div></article>' +
      '<article class="stat-card"><div class="stat-icon blue">✓</div><div><span class="stat-label">ความแม่นยำ</span><strong>' + percent(model.accuracy) + '</strong><small>' + model.correctCount + ' / ' + model.answeredCount + ' ข้อที่ตอบแล้ว</small></div></article>' +
      '<article class="stat-card"><div class="stat-icon orange">▣</div><div><span class="stat-label">วันที่ได้ฝึก</span><strong>' + model.activeDays + '</strong><small>' + model.unansweredCount + ' ข้อที่ไม่ได้ตอบ</small></div></article>' +
      '</div>' + comparePanel +
      '<div class="analytics-grid"><section class="panel"><div class="panel-heading"><div><h3>แนวโน้มคะแนน</h3><p>10 ครั้งล่าสุด</p></div></div>' + trend +
      '</section><section class="panel"><div class="panel-heading"><div><h3>ผลตามรายวิชา</h3><p>ความแม่นยำจากคำตอบที่ตอบแล้ว</p></div></div>' + subjects + '</section></div>' +
      '<div class="analytics-grid analytics-advanced-grid"><section class="panel"><div class="panel-heading"><div><h3>ความสม่ำเสมอรายสัปดาห์</h3><p>กิจกรรม 8 สัปดาห์ล่าสุด</p></div></div>' + weeklyPanel +
      '</section><section class="panel"><div class="panel-heading"><div><h3>ผลตามรูปแบบการฝึก</h3><p>คะแนนเฉลี่ยแต่ละรูปแบบ</p></div></div>' + modes +
      (model.averageElapsedMinutes === null ? '' : '<p class="analytics-footnote">เวลาเฉลี่ยต่อ session: ' + model.averageElapsedMinutes + ' นาที (' + model.timedAttempts + ' sessions)</p>') +
      '</section></div>' + examAnalyticsPanel +
      '<section class="panel analytics-weak-panel"><div class="panel-heading"><div><h3>ระดับความชำนาญรายหัวข้อ</h3><p>ใช้จำนวนคำตอบขั้นต่ำเพื่อป้องกันการจัดระดับจากข้อมูลน้อย</p></div></div>' + topics + '</section>' +
      '<section class="panel analytics-spaced-panel"><div class="panel-heading"><div><h3>ภาพรวม Spaced Repetition</h3><p>สถานะคลัง Flashcards และรอบทบทวน</p></div></div>' + spacedPanel + '</section>' +
      '<section class="panel analytics-recent-panel"><div class="panel-heading"><div><h3>ประวัติการทำล่าสุด</h3><p>ผลล่าสุดในช่วงที่เลือก</p></div><button class="text-button" data-go="quizgen">ไปที่ QuizGen →</button></div>' + recent + '</section>';
  }

  function getPercentForAnalytics(attempt) {
    const score = Number(attempt?.score), total = Number(attempt?.total), stored = Number(attempt?.percent);
    if (Number.isFinite(score) && Number.isFinite(total) && total > 0) return Math.max(0,Math.min(100,score/total*100));
    return Number.isFinite(stored) ? Math.max(0,Math.min(100,stored)) : null;
  }
  function renderSubjects() {
    const editingSubject = state.subjects.find((subject) => subject.id === editingSubjectId) || null;
    if (editingSubjectId && !editingSubject) editingSubjectId = null;
    const currentSubject = editingSubject;
    return `<div class="page-heading"><div><div class="eyebrow">STUDY ORGANIZATION</div><h1>รายวิชาของฉัน</h1><p class="muted">จัดการรายวิชาและเชื่อมโยงกับงานหรือคลังข้อสอบได้ในที่เดียว</p></div></div>
      <div class="section-grid form-layout"><section class="panel"><div class="panel-heading"><div><h3>${currentSubject ? 'แก้ไขรายวิชา' : 'เพิ่มรายวิชาใหม่'}</h3><p>${currentSubject ? 'แก้ไขชื่อ รหัสวิชา หรือรายละเอียด โดยไม่กระทบงานและข้อสอบเดิม' : 'กรอกชื่อวิชาที่กำลังศึกษา'}</p></div><span class="panel-icon">${currentSubject ? '✎' : '＋'}</span></div><form id="subjectForm" class="stack-form"><label>ชื่อรายวิชา <input name="name" required maxlength="70" value="${escapeHTML(currentSubject?.name || '')}" placeholder="เช่น Hematology" /></label><label>รหัสวิชา (ถ้ามี) <input name="code" maxlength="30" value="${escapeHTML(currentSubject?.code || '')}" placeholder="เช่น MT 203" /></label><label>รายละเอียดเพิ่มเติม <textarea name="description" rows="3" maxlength="240" placeholder="ขอบเขตหรือหมายเหตุของรายวิชา">${escapeHTML(currentSubject?.description || '')}</textarea></label><button class="btn btn-primary" type="submit">${currentSubject ? 'บันทึกการแก้ไข' : '＋ เพิ่มรายวิชา'}</button>${currentSubject ? '<button class="btn btn-outline" type="button" data-action="cancel-edit-subject">ยกเลิกการแก้ไข</button>' : ''}</form></section>
      <section class="panel"><div class="panel-heading"><div><h3>รายการรายวิชา</h3><p>${state.subjects.length} รายวิชาที่บันทึกไว้</p></div><span class="count-pill">${state.subjects.length} วิชา</span></div>${state.subjects.length ? `<div class="subject-list">${state.subjects.map((subject, index) => `<article class="subject-card"><div class="subject-symbol symbol-${index % 4}">${['H','C','M','I'][index % 4]}</div><div class="subject-content"><b>${escapeHTML(subject.name)}</b><small>${escapeHTML(subject.code || 'ไม่มีรหัสวิชา')} · ${state.tasks.filter((task) => task.subjectId === subject.id).length} งาน · ${state.questions.filter((q) => q.subjectId === subject.id).length} ข้อ</small>${subject.description ? `<p>${escapeHTML(subject.description)}</p>` : ''}</div><div class="subject-actions"><button class="icon-button" data-action="edit-subject" data-id="${escapeHTML(subject.id)}" title="แก้ไขรายวิชา" aria-label="แก้ไขรายวิชา">✎</button><button class="icon-button danger-hover" data-action="delete-subject" data-id="${escapeHTML(subject.id)}" title="ลบรายวิชา" aria-label="ลบรายวิชา">×</button></div></article>`).join('')}</div>` : emptyState(sidebarSymbol('subjects'), 'ยังไม่มีรายวิชา', 'เพิ่มรายวิชาแรกเพื่อเริ่มจัดการการเรียนของคุณ', 'subjects', 'เพิ่มรายวิชา')}</section></div>`;
  }

  function renderIntelligentStudyPlanner() {
    const dayNames = [
      { value: 1, label: 'จันทร์' }, { value: 2, label: 'อังคาร' },
      { value: 3, label: 'พุธ' }, { value: 4, label: 'พฤหัสบดี' },
      { value: 5, label: 'ศุกร์' }, { value: 6, label: 'เสาร์' },
      { value: 0, label: 'อาทิตย์' }
    ];
    const selectedDays = new Set(studyPlannerSettings.availableDays);
    const days = dayNames.map((day) =>
      '<label class="study-plan-day-option"><input type="checkbox" name="availableDays" value="' +
      day.value + '"' + (selectedDays.has(day.value) ? ' checked' : '') +
      '><span>' + day.label + '</span></label>'
    ).join('');
    const dailyOptions = Array.from({ length: 24 }, (_, index) => (index + 1) * 15).map((minutes) =>
      '<option value="' + minutes + '"' + (studyPlannerSettings.dailyMinutes === minutes ? ' selected' : '') +
      '>' + minutes + ' นาที / วัน</option>'
    ).join('');
    const planned = state.tasks.filter((task) => task.kind === PLAN_TASK_KIND)
      .sort((a, b) => String(a.due || '').localeCompare(String(b.due || '')) || Number(a.done) - Number(b.done));
    const pending = planned.filter((task) => !task.done);
    const completed = planned.length - pending.length;
    const rows = pending.map((task) =>
      '<article class="study-plan-task" data-plan-task-id="' + escapeHTML(task.id) + '">' +
        '<button type="button" class="check-button" data-action="toggle-task" data-id="' + escapeHTML(task.id) +
        '" aria-label="ทำรายการนี้เสร็จแล้ว"> </button>' +
        '<div class="study-plan-task-copy"><b>' + escapeHTML(task.title) + '</b>' +
        '<small>' + escapeHTML(subjectName(task.subjectId)) + ' · ' + escapeHTML(task.due ? formatDate(task.due) : 'ยังไม่กำหนดวัน') + '</small>' +
        (task.notes ? '<p>' + escapeHTML(task.notes) + '</p>' : '') + '</div>' +
        '<label class="study-plan-date-field">วันที่ทำ<input type="date" data-study-plan-date data-id="' +
        escapeHTML(task.id) + '" value="' + escapeHTML(task.due || '') + '" aria-label="ย้ายวันทำรายการ ' + escapeHTML(task.title) + '"></label>' +
        '<button type="button" class="icon-button danger-hover" data-action="delete-task" data-id="' +
        escapeHTML(task.id) + '" aria-label="ลบรายการที่วางแผนไว้">×</button>' +
      '</article>'
    ).join('');
    const summary = lastStudyPlanSummary
      ? '<div class="study-plan-result"><strong>สร้างแผนแล้ว ' + lastStudyPlanSummary.scheduledCount +
        ' ช่วง · ' + lastStudyPlanSummary.totalMinutes + ' นาที</strong>' +
        '<span>' + (lastStudyPlanSummary.unscheduledCount
          ? 'ยังจัดเวลาไม่ได้ ' + lastStudyPlanSummary.unscheduledCount + ' รายการ (' +
            lastStudyPlanSummary.unscheduledMinutes + ' นาที) เนื่องจากเวลาว่างใน 7 วันไม่พอ'
          : 'จัดสรรรายการที่พบลงในวันว่างที่เลือกได้ครบ') + '</span></div>'
      : '';
    return '<section class="panel intelligent-study-plan">' +
      '<div class="panel-heading"><div><span class="eyebrow">LEVEL D · INTELLIGENT PLANNER</span>' +
      '<h3>วางแผนอ่านหนังสืออัจฉริยะ</h3>' +
      '<p>จัดตาราง 7 วันจากงานใกล้ครบกำหนด จุดอ่อนจากผลสอบ และ Flashcards ใหม่/ถึงกำหนด</p></div>' +
      '<span class="study-plan-count">' + pending.length + ' รายการค้าง</span></div>' +
      '<form id="studyPlanSettingsForm" class="study-plan-settings">' +
        '<label class="study-plan-budget-label">เวลาที่ต้องการใช้ต่อวัน<select name="dailyMinutes">' + dailyOptions + '</select></label>' +
        '<fieldset class="study-plan-days"><legend>วันที่สะดวกอ่านหนังสือ</legend><div class="study-plan-day-grid">' + days + '</div></fieldset>' +
        '<div class="study-plan-submit"><p>ระบบจะไม่แก้กำหนดส่งของงานต้นฉบับ และจะจัดสรรเฉพาะวันที่เลือก</p>' +
        '<button type="submit" class="btn btn-primary">✦ สร้างแผน 7 วัน</button></div>' +
      '</form>' + summary +
      '<div class="study-plan-generated"><div class="study-plan-generated-heading"><div><b>รายการตามแผน</b>' +
      '<small>ย้ายวัน ทำเครื่องหมายเสร็จ หรือลบรายการได้เหมือน Task ทั่วไป</small></div>' +
      '<span>' + pending.length + ' ค้าง · ' + completed + ' เสร็จแล้ว</span></div>' +
      (pending.length ? '<div class="study-plan-task-list">' + rows + '</div>' :
        '<div class="study-plan-empty">ยังไม่มีช่วงอ่านหนังสือที่สร้างไว้ กำหนดเวลาว่างด้านบนแล้วกดสร้างแผนได้เลย</div>') +
      '</div><p class="study-plan-footnote">ช่วงอ่านหนังสือจะถูกบันทึกเป็น Task ชนิด “แผนอ่านหนังสือ” และซิงก์ผ่าน Cloud Sync เดิมได้ ส่วนค่าความสะดวกและเวลาต่อวันเก็บไว้ในอุปกรณ์นี้ และรวมอยู่ในไฟล์ Backup เมื่อ Export</p>' +
    '</section>';
  }

  function generateIntelligentStudyPlan(availableDays, dailyMinutes) {
    const now = Date.now();
    const settings = StudyPlanner.normalizeSettings({ availableDays, dailyMinutes });
    const analytics = AdvancedAnalytics.buildLearningAnalytics({
      attempts: state.attempts,
      questions: state.questions,
      rangeDays: 0,
      now,
      scheduler: SpacedRepetition
    });
    const subjectIds = new Map(state.subjects.map((subject) => [
      String(subject.name || '').trim().toLocaleLowerCase(), String(subject.id || '')
    ]));
    const weakTopics = analytics.topics
      .filter((topic) => topic.total >= 3 && topic.accuracy !== null && topic.accuracy < 70)
      .map((topic) => ({ ...topic, subjectId: subjectIds.get(String(topic.subject || '').trim().toLocaleLowerCase()) || '' }));
    const nextWeekAt = now + 7 * StudyPlanner.DAY_MS;
    const flashcardSets = getStudySets().map((set) => {
      const dueCards = set.cards.filter((card) => {
        const review = SpacedRepetition.getState(card.options, now);
        return review.isNew || review.dueAt <= nextWeekAt;
      });
      return { ...set, dueCards };
    }).filter((set) => set.dueCards.length);
    return StudyPlanner.buildStudyPlan({
      tasks: state.tasks,
      weakTopics,
      flashcardSets,
      settings,
      now,
      startDate: todayISO(),
      horizonDays: 7
    });
  }

  function createPlanTasks(plan) {
    const now = Date.now();
    state.tasks = state.tasks.filter((task) => task.done || task.kind !== PLAN_TASK_KIND);
    plan.sessions.forEach((session) => {
      const lateNote = session.isLate && session.deadline
        ? ' · วางหลังวันครบกำหนดเดิม ' + formatDate(session.deadline)
        : '';
      state.tasks.push({
        id: uid(),
        title: session.title,
        subjectId: session.subjectId || '',
        due: session.scheduledDate,
        kind: PLAN_TASK_KIND,
        notes: 'ใช้เวลา ' + session.minutes + ' นาที · ' + session.reason + lateNote,
        done: false,
        createdAt: now
      });
    });
    lastStudyPlanSummary = {
      scheduledCount: plan.scheduledCount,
      totalMinutes: plan.totalMinutes,
      unscheduledCount: plan.unscheduled.length,
      unscheduledMinutes: plan.unscheduled.reduce((sum, item) => sum + item.remainingMinutes, 0)
    };
    saveState();
    render();
    if (!plan.candidateCount) {
      toast('ยังไม่พบงาน จุดอ่อน หรือ Flashcards ที่ถึงกำหนดสำหรับแผน 7 วันนี้');
    } else if (plan.unscheduled.length) {
      toast('สร้างแผนแล้วบางส่วน · ยังมี ' + plan.unscheduled.length + ' รายการที่ต้องจัดเวลาเพิ่ม');
    } else {
      toast('สร้างแผนอ่านหนังสือ 7 วันแล้ว');
    }
  }

  function renderPlanner() {
    const filter = $('#taskFilter')?.value || 'all';
    const tasks = [...state.tasks].filter((task) => task.kind !== PLAN_TASK_KIND && (filter === 'all' || (filter === 'done' ? task.done : !task.done)))
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const dueToday = state.tasks.filter((task) => !task.done && task.due === todayISO()).length;
    const overdueCount = state.tasks.filter((task) => !task.done && task.due && task.due < todayISO()).length;
    const reminderStatus = reminderPermissionLabel();
    const viewSwitch = '<div class="planner-view-switch"><button type="button" class="' + (plannerView === 'list' ? 'is-active' : '') +
      '" data-action="planner-view" data-view="list">รายการ</button><button type="button" class="' + (plannerView === 'calendar' ? 'is-active' : '') +
      '" data-action="planner-view" data-view="calendar">ปฏิทิน</button></div>';
    const reminderBanner = '<section class="planner-reminder-banner"><div><b>การแจ้งเตือนกำหนดส่ง</b><small>' +
      escapeHTML(reminderStatus) + '</small>' +
      (dueToday || overdueCount ? '<p>' + (dueToday ? 'ครบกำหนดวันนี้ ' + dueToday + ' งาน' : '') +
        (dueToday && overdueCount ? ' · ' : '') + (overdueCount ? 'เลยกำหนด ' + overdueCount + ' งาน' : '') + '</p>' : '') +
      '</div><button type="button" class="btn btn-outline btn-small" data-action="enable-due-reminders">' +
      (NotificationSupportedAndGranted() ? 'ตรวจสอบการแจ้งเตือน' : 'เปิดแจ้งเตือน') + '</button></section>';
    const plannerContent = plannerView === 'calendar'
      ? renderStudyCalendar()
      : '<div class="section-grid form-layout"><section class="panel"><div class="panel-heading"><div><h3>เพิ่มรายการใหม่</h3><p>กำหนดสิ่งที่ต้องทำและวันครบกำหนด</p></div><span class="panel-icon">＋</span></div><form id="taskForm" class="stack-form"><label>ชื่องาน / หัวข้อที่ต้องอ่าน <input name="title" required maxlength="100" placeholder="เช่น อ่านบท RBC Morphology" /></label><label>รายวิชา <select name="subjectId">' + subjectOptions() + '</select></label><div class="form-two"><label>กำหนดวันที่ <input type="date" name="due" /></label><label>ประเภท<select name="kind"><option value="อ่านหนังสือ">อ่านหนังสือ</option><option value="งานที่ได้รับมอบหมาย">งานที่ได้รับมอบหมาย</option><option value="สอบ / Quiz">สอบ / Quiz</option><option value="อื่น ๆ">อื่น ๆ</option></select></label></div><label>หมายเหตุ <textarea name="notes" rows="3" maxlength="300" placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)"></textarea></label><button class="btn btn-primary" type="submit">＋ บันทึกรายการ</button></form></section>' +
        '<section class="panel"><div class="panel-heading"><div><h3>รายการที่ต้องจัดการ</h3><p>' + state.tasks.filter((task) => task.kind !== PLAN_TASK_KIND && !task.done).length +
        ' รายการที่ยังไม่เสร็จ</p></div><select class="filter-select" id="taskFilter" aria-label="กรองรายการ"><option value="all"' + (filter === 'all' ? ' selected' : '') +
        '>ทั้งหมด</option><option value="open"' + (filter === 'open' ? ' selected' : '') + '>ยังไม่เสร็จ</option><option value="done"' + (filter === 'done' ? ' selected' : '') +
        '>เสร็จแล้ว</option></select></div>' + (tasks.length ? '<div class="planner-list">' + tasks.map((task) =>
          '<article class="planner-task ' + (task.done ? 'is-done' : '') + '"><button class="check-button ' + (task.done ? 'checked' : '') +
          '" data-action="toggle-task" data-id="' + escapeHTML(task.id) + '">' + (task.done ? '✓' : '') +
          '</button><div class="planner-task-content"><b>' + escapeHTML(task.title) + '</b><div class="task-meta"><span>' +
          escapeHTML(subjectName(task.subjectId)) + '</span><span>·</span><span>' + escapeHTML(task.kind || 'งาน') +
          '</span>' + (task.sourceMetadata?.source === 'mycourseville' ? '<span class="mcv-source-badge">MyCourseVille</span>' : '') + '</div>' + (task.notes ? '<p>' + escapeHTML(task.notes) + '</p>' : '') +
          '<small class="' + (!task.done && task.due && task.due < todayISO() ? 'overdue' : '') + '">กำหนด: ' + formatDate(task.due) +
          '</small></div><button class="icon-button danger-hover" data-action="delete-task" data-id="' + escapeHTML(task.id) + '" title="ลบงาน">×</button></article>'
        ).join('') + '</div>' : '<div class="inline-empty">ไม่พบรายการในหมวดนี้ เพิ่มงานจากแบบฟอร์มด้านซ้ายได้เลย</div>') + '</section></div>';
    return '<div class="page-heading"><div><div class="eyebrow">PLAN & TRACK</div><h1>Study Planner</h1><p class="muted">วางแผนงาน วันสอบ และสิ่งที่ต้องอ่าน พร้อมติดตามสถานะได้ในที่เดียว</p></div><div class="heading-stat"><strong>' +
      state.tasks.filter((task) => task.done).length + '/' + state.tasks.length + '</strong><span>งานที่เสร็จแล้ว</span></div></div>' +
      renderIntelligentStudyPlanner() + '<div class="planner-toolbar">' + viewSwitch + reminderBanner + '</div>' + renderMyCourseVilleImportPanel() + plannerContent;
  }


  function myCourseVilleSubjectOptions(selectedId) {
    return '<option value="">ไม่ผูกกับวิชา</option>' + state.subjects.map((subject) =>
      '<option value="' + escapeHTML(subject.id) + '"' + (String(subject.id) === String(selectedId || '') ? ' selected' : '') + '>' +
      escapeHTML((subject.code ? subject.code + ' · ' : '') + subject.name) + '</option>'
    ).join('');
  }

  function findMyCourseVilleTask(event, calendarName) {
    return state.tasks.find((task) =>
      task.sourceMetadata?.source === 'mycourseville' &&
      String(task.sourceMetadata.uidKey || '') === String(event.uidKey) &&
      String(task.sourceMetadata.calendarName || '') === String(calendarName || '')
    ) || state.tasks.find((task) => task.id === ICalendar.stableTaskId(calendarName, event.uidKey));
  }

  function formatMyCourseVilleEventDate(event) {
    if (!event.dueDate) return 'ไม่ระบุวันครบกำหนด';
    if (event.allDay) return formatDate(event.dueDate) + ' · ทั้งวัน';
    if (event.dueAt) {
      const time = new Date(event.dueAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
      return formatDate(event.dueDate) + ' · ' + time + (event.timeZone ? ' (' + event.timeZone + ')' : '');
    }
    return formatDate(event.dueDate);
  }

  function getVisibleMyCourseVilleEvents() {
    if (!myCourseVilleImport) return [];
    return ICalendar.filterEvents(myCourseVilleImport.events, myCourseVilleFilter, todayISO(), myCourseVilleSearch);
  }

  function renderMyCourseVilleEventCards() {
    if (!myCourseVilleImport) return '';
    const visible = getVisibleMyCourseVilleEvents();
    if (!visible.length) {
      return '<div class="inline-empty mcv-no-events">ไม่พบรายการในตัวกรองนี้ ลองเปลี่ยนช่วงเวลาหรือคำค้นหา</div>';
    }
    return visible.map(({ event: item, index }) => {
      const selected = myCourseVilleImport.selectedKeys.has(item.uidKey);
      const imported = Boolean(findMyCourseVilleTask(item, myCourseVilleImport.calendarName));
      const hasSubject = Object.prototype.hasOwnProperty.call(myCourseVilleImport.subjectByKey, item.uidKey);
      const subjectValue = hasSubject ? myCourseVilleImport.subjectByKey[item.uidKey] : '';
      const isCancelled = item.status === 'CANCELLED';
      const statusLabel = isCancelled
        ? '<span class="mcv-cancelled-label">ยกเลิกในต้นทาง · เลือกนำเข้าไม่ได้</span>'
        : imported ? '<span class="mcv-imported-label">มีอยู่แล้ว · นำเข้าซ้ำจะอัปเดต</span>' : '';
      const description = item.description
        ? '<p class="mcv-event-description">' + escapeHTML(item.description.slice(0, 240)) + (item.description.length > 240 ? '…' : '') + '</p>' : '';
      return '<article class="mcv-event-card">' +
        '<label class="mcv-event-check"><input type="checkbox" data-mcv-event-select="' + index + '"' + (selected ? ' checked' : '') + (isCancelled ? ' disabled' : '') + '><span class="sr-only">เลือกกิจกรรมนี้</span></label>' +
        '<div class="mcv-event-copy"><div class="mcv-event-title"><b>' + escapeHTML(item.summary) + '</b>' + statusLabel + '</div>' +
        '<small>' + escapeHTML(formatMyCourseVilleEventDate(item)) + '</small>' + description + '</div>' +
        '<label class="mcv-event-subject">รายวิชา<select data-mcv-event-subject="' + index + '"' + (isCancelled ? ' disabled' : '') + '>' + myCourseVilleSubjectOptions(subjectValue) + '</select></label>' +
        '</article>';
    }).join('');
  }

  function queueMyCourseVilleStatusRefresh() {
    const api = window.MedStudyFlowCloud;
    if (myCourseVilleConnectionStatus !== null || myCourseVilleConnectionLoading || !api?.isSignedIn?.()) return;
    myCourseVilleConnectionLoading = true;
    myCourseVilleConnectionError = '';
    api.invokeMyCourseVille('status').then((result) => {
      myCourseVilleConnectionStatus = result.connection || { connected: false };
    }).catch((error) => {
      myCourseVilleConnectionError = String(error?.message || 'ตรวจสอบสถานะปฏิทินไม่สำเร็จ');
      myCourseVilleConnectionStatus = { connected: false };
    }).finally(() => {
      myCourseVilleConnectionLoading = false;
      if (currentPage === 'planner') render();
    });
  }

  async function previewMyCourseVilleFeed(feedUrl = '') {
    const api = window.MedStudyFlowCloud;
    if (!api?.isSignedIn?.()) { toast('กรุณาเข้าสู่ระบบ MT StudyFlow Cloud ก่อน'); return; }
    myCourseVilleConnectionPreview = null;
    myCourseVillePendingFeedUrl = '';
    try {
      myCourseVilleConnectionError = '';
      const result = await api.invokeMyCourseVille('preview', feedUrl ? { feedUrl } : {});
      myCourseVilleConnectionPreview = {
        calendarName: result.calendarName || 'MyCourseVille',
        events: Array.isArray(result.events) ? result.events : [],
        selectedKeys: new Set(Array.isArray(result.selectedEventKeys) ? result.selectedEventKeys : []),
        autoIncludeNewEvents: Boolean(result.autoIncludeNewEvents),
        totalCount: Number(result.eventCount || 0)
      };
      if (feedUrl) myCourseVillePendingFeedUrl = feedUrl;
      myCourseVilleFilter = 'upcoming';
      myCourseVilleSearch = '';
      render();
      toast('ปฏิทินพร้อมตรวจสอบแล้ว · เลือกเฉพาะรายการที่ต้องการซิงก์');
    } catch (error) {
      myCourseVillePendingFeedUrl = '';
      myCourseVilleConnectionError = String(error?.message || 'อ่าน Calendar Feed ไม่สำเร็จ');
      render();
      toast('อ่าน Calendar Feed ไม่สำเร็จ: ' + myCourseVilleConnectionError);
    }
  }

  async function runMyCourseVilleConnectionAction(action, payload = {}) {
    const api = window.MedStudyFlowCloud;
    if (!api?.isSignedIn?.()) { toast('กรุณาเข้าสู่ระบบ MT StudyFlow Cloud ก่อน'); return; }
    try {
      const result = await api.invokeMyCourseVille(action, payload);
      myCourseVilleConnectionStatus = result.connection || myCourseVilleConnectionStatus;
      myCourseVilleConnectionError = '';
      if (action === 'connect' || action === 'set-selection' || action === 'sync') {
        await api.syncNow(true);
      }
      if (action === 'connect' || action === 'set-selection' || action === 'disconnect') {
        myCourseVilleConnectionPreview = null;
        myCourseVillePendingFeedUrl = '';
      }
      render();
      if (action === 'disconnect') toast('ยกเลิกการเชื่อมต่อแล้ว · งานที่นำเข้าไว้เดิมยังคงอยู่');
      else if (action === 'set-selection') toast('บันทึกรายการที่จะซิงก์แล้ว · งานเดิมที่ยกเลิกการเลือกจะไม่ถูกลบ');
      else if (action === 'status') toast(myCourseVilleConnectionStatus?.connected ? 'ตรวจสอบการเชื่อมต่อแล้ว' : 'ยังไม่มีการเชื่อมต่อปฏิทิน');
      else {
        const sync = result.sync || {};
        toast(sync.notModified ? 'ปฏิทินยังไม่มีการเปลี่ยนแปลง' :
          'ซิงก์ปฏิทินแล้ว · ตรวจสอบ ' + (sync.selectedEvents || 0) + ' รายการที่เลือก');
      }
    } catch (error) {
      myCourseVilleConnectionError = String(error?.message || 'เชื่อมต่อปฏิทินไม่สำเร็จ');
      render();
      toast('ดำเนินการไม่สำเร็จ: ' + myCourseVilleConnectionError);
    }
  }

  function saveMyCourseVilleAutoSelection() {
    const preview = myCourseVilleConnectionPreview;
    if (!preview || !preview.selectedKeys.size) {
      toast('กรุณาเลือก Assignment หรือรายการที่ต้องการเพิ่มใน Study Planner อย่างน้อย 1 รายการ');
      return;
    }
    const payload = {
      selectedEventKeys: [...preview.selectedKeys],
      autoIncludeNewEvents: Boolean(preview.autoIncludeNewEvents),
      defaultSubjectId: $('#mcvDefaultSubject')?.value || ''
    };
    if (myCourseVillePendingFeedUrl) {
      runMyCourseVilleConnectionAction('connect', { feedUrl: myCourseVillePendingFeedUrl, ...payload });
    } else {
      runMyCourseVilleConnectionAction('set-selection', payload);
    }
  }

  function renderMyCourseVilleAutoEventCards() {
    const preview = myCourseVilleConnectionPreview;
    if (!preview) return '';
    const visible = ICalendar.filterEvents(preview.events, myCourseVilleFilter, todayISO(), myCourseVilleSearch);
    if (!visible.length) return '<div class="inline-empty">ไม่พบรายการในตัวกรองนี้</div>';
    return visible.map(({ event: item, index }) => {
      const cancelled = item.status === 'CANCELLED';
      const checked = preview.selectedKeys.has(item.uidKey);
      const description = item.description
        ? '<small class="mcv-auto-event-description">' + escapeHTML(item.description.slice(0, 180)) + (item.description.length > 180 ? '…' : '') + '</small>' : '';
      return '<label class="mcv-auto-event' + (cancelled ? ' is-cancelled' : '') + '">' +
        '<input type="checkbox" data-mcv-auto-event="' + index + '"' + (checked ? ' checked' : '') + (cancelled ? ' disabled' : '') + '>' +
        '<span><b>' + escapeHTML(item.summary) + '</b><small>' + escapeHTML(formatMyCourseVilleEventDate(item)) +
        (cancelled ? ' · ยกเลิกในต้นทาง' : '') + '</small>' + description + '</span></label>';
    }).join('');
  }

  function refreshMyCourseVilleAutoEventPreview() {
    const list = $('#mcvAutoEventList');
    if (list) list.innerHTML = renderMyCourseVilleAutoEventCards();
    const count = myCourseVilleConnectionPreview?.selectedKeys.size || 0;
    const label = $('#mcvAutoSelectedCount');
    if (label) label.textContent = 'เลือก ' + count + ' / ' + (myCourseVilleConnectionPreview?.events.length || 0) + ' รายการ';
    const save = $('[data-action="mcv-calendar-save-selection"]');
    if (save) save.disabled = count === 0;
  }

  function renderMyCourseVilleAutoSyncPanel() {
    const status = myCourseVilleConnectionStatus || {};
    const api = window.MedStudyFlowCloud;
    const signedIn = Boolean(api?.isSignedIn?.());
    const connected = signedIn && Boolean(status.connected);
    const preview = myCourseVilleConnectionPreview;
    const subjectOptions = '<option value="">ไม่กำหนดวิชาเริ่มต้น</option>' + state.subjects.map((subject) =>
      '<option value="' + escapeHTML(subject.id) + '"' +
      (String(subject.id) === String(status.defaultSubjectId || '') ? ' selected' : '') + '>' +
      escapeHTML((subject.code ? subject.code + ' · ' : '') + subject.name) + '</option>'
    ).join('');
    const stateLabel = myCourseVilleConnectionLoading ? 'กำลังตรวจสอบสถานะ...' :
      !signedIn ? 'กรุณาเข้าสู่ระบบ MT StudyFlow Cloud เพื่อใช้งานการซิงก์อัตโนมัติ' :
      connected ? 'เชื่อมต่อแล้ว · ซิงก์ล่าสุด ' + (status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString('th-TH') : 'ยังไม่มีประวัติ') :
      'ยังไม่ได้เชื่อมต่อ Calendar URL';
    const error = myCourseVilleConnectionError || status.lastError || '';
    const filterOptions = [
      ['upcoming', 'ยังไม่ถึงกำหนด + ไม่ระบุวัน'],
      ['past', 'ผ่านมาแล้ว'],
      ['all', 'ทั้งหมด']
    ].map(([value, label]) => '<option value="' + value + '"' + (myCourseVilleFilter === value ? ' selected' : '') + '>' + label + '</option>').join('');
    const previewHtml = preview
      ? '<div class="mcv-auto-preview"><div class="mcv-auto-preview-head"><div><b>' + escapeHTML(preview.calendarName) +
        '</b><small>พบ ' + preview.events.length + ' กิจกรรม · เลือกรายการ Assignment ที่ต้องการซิงก์</small></div>' +
        '<button type="button" class="text-button" data-action="mcv-calendar-clear-preview">ยกเลิกตัวอย่าง</button></div>' +
        '<div class="mcv-filter-bar"><label>ค้นหารายการ<input type="search" id="mcvAutoEventSearch" value="' + escapeHTML(myCourseVilleSearch) + '" placeholder="ค้นหาชื่องานหรือรายละเอียด"></label>' +
        '<label>ช่วงเวลา<select id="mcvAutoEventFilter">' + filterOptions + '</select></label></div>' +
        '<div class="mcv-auto-event-list" id="mcvAutoEventList">' + renderMyCourseVilleAutoEventCards() + '</div>' +
        '<div class="mcv-auto-selection-footer"><span id="mcvAutoSelectedCount">เลือก ' + preview.selectedKeys.size + ' / ' + preview.events.length + ' รายการ</span>' +
        '<button type="button" class="btn btn-primary btn-small" data-action="mcv-calendar-save-selection"' + (preview.selectedKeys.size ? '' : ' disabled') + '>บันทึกและเริ่มซิงก์รายการที่เลือก</button></div>' +
        '<label class="mcv-auto-new-events"><input type="checkbox" id="mcvAutoIncludeNewEvents"' + (preview.autoIncludeNewEvents ? ' checked' : '') + '> <span><b>เพิ่มกิจกรรมใหม่ในอนาคตโดยอัตโนมัติ</b><small>ใช้เฉพาะเมื่อ Calendar Feed นี้มีเฉพาะ Assignment ที่ต้องการเท่านั้น กิจกรรม/ประชุมใหม่ที่มีกำหนดวันอาจถูกเพิ่มเป็นงานด้วย</small></span></label></div>'
      : '';
    return '<section class="mcv-auto-panel">' +
      '<div class="mcv-auto-head"><div><b>Automatic Calendar Sync</b><span>Near-real-time · ตรวจสอบข้อมูลทุก 5 นาที</span></div>' +
      '<span class="mcv-auto-state ' + (connected ? 'is-connected' : '') + '">' + (connected ? 'CONNECTED' : 'NOT CONNECTED') + '</span></div>' +
      '<p class="mcv-auto-description">เพิ่ม Calendar URL จาก Account → My Calendar ใน MyCourseVille ระบบจะตรวจสอบ Feed อัตโนมัติทุก 5 นาที โดยไม่ต้องใช้ OAuth2 หรือรหัสผ่าน MyCourseVille ก่อนเริ่มซิงก์จะให้เลือกเฉพาะรายการที่ต้องการ เพื่อไม่ให้นัดประชุมถูกเพิ่มเป็นงานโดยไม่ตั้งใจ</p>' +
      '<form id="mcvCalendarConnectForm" class="mcv-auto-form">' +
      '<label>Calendar URL<input type="url" id="mcvCalendarUrl" name="feedUrl" maxlength="4096" autocomplete="off" spellcheck="false"' + (connected ? '' : ' required') + ' placeholder="' + (connected ? 'เว้นว่างเพื่อใช้ Feed ที่เชื่อมต่อไว้ หรือใส่ URL ใหม่' : 'วาง Calendar URL ส่วนตัวจาก MyCourseVille') + '"></label>' +
      '<label>วิชาเริ่มต้นสำหรับงานใหม่<select id="mcvDefaultSubject">' + subjectOptions + '</select></label>' +
      '<button type="submit" class="btn btn-primary"' + (!signedIn ? ' disabled' : '') + '>' + (connected ? 'ตรวจสอบ Calendar Feed' : 'ตรวจสอบ Calendar URL') + '</button>' +
      '</form>' +
      '<div class="mcv-auto-status" role="status"><span>' + escapeHTML(stateLabel) + '</span>' +
      (error ? '<small class="mcv-auto-error">' + escapeHTML(error) + '</small>' : '') +
      (connected ? '<small>ติดตาม ' + Number(status.selectedEventCount || 0) + ' รายการที่เลือก · ' +
        (status.autoIncludeNewEvents ? 'เปิดเพิ่มรายการใหม่ที่มีกำหนดวัน' : 'รายการใหม่ต้องเลือกก่อน') + '</small>' : '') +
      '</div>' +
      '<div class="mcv-auto-actions">' +
      '<button type="button" class="btn btn-outline btn-small" data-action="mcv-calendar-status"' + (!signedIn || myCourseVilleConnectionLoading ? ' disabled' : '') + '>ตรวจสอบสถานะ</button>' +
      (connected ? '<button type="button" class="btn btn-outline btn-small" data-action="mcv-calendar-preview-saved">โหลดรายการจาก Feed ที่เชื่อมต่อ</button>' +
        '<button type="button" class="btn btn-outline btn-small" data-action="mcv-calendar-sync-now">ซิงก์ตอนนี้</button>' +
        '<button type="button" class="text-button mcv-disconnect" data-action="mcv-calendar-disconnect">ยกเลิกการเชื่อมต่อ</button>' : '') +
      '</div>' + previewHtml +
      '<small class="mcv-auto-security">Calendar URL เป็นลิงก์ส่วนตัว ระบบจะส่งตรงไปยัง Supabase ฝั่งเซิร์ฟเวอร์และเก็บใน Vault เท่านั้น ไม่เก็บใน Local Storage, Cloud task metadata หรือ log อย่าส่ง URL นี้ในแชตหรือให้ผู้อื่น</small>' +
      '</section>';
  }

  function renderMyCourseVilleImportPanel() {
    const preview = myCourseVilleImport;
    const fileInput = '<label class="file-drop mcv-file-drop">＋ เลือกไฟล์ปฏิทิน (.ics)<input type="file" id="myCourseVilleIcsFile" accept=".ics,text/calendar" hidden></label>';
    const heading = '<div class="panel-heading"><div><h3>MyCourseVille Personal Course Sync</h3><p>ซิงก์ปฏิทินอัตโนมัติแบบ Near-real-time หรือเลือกนำเข้าไฟล์ด้วยตนเอง</p></div><span class="panel-icon">↻</span></div>';
    if (!preview) {
      return '<section class="panel mcv-import-panel">' + heading + renderMyCourseVilleAutoSyncPanel() +
        '<div class="mcv-import-intro"><p>หรือเลือกนำเข้าไฟล์ iCalendar (.ics) ด้วยตนเอง แล้วตรวจสอบและเลือกเฉพาะ Assignment หรือกำหนดส่งที่ต้องการเพิ่มใน Study Planner</p>' +
        fileInput + '<small>ไฟล์ .ics จะถูกอ่านภายในเบราว์เซอร์นี้เท่านั้น</small></div></section>';
    }
    const selectedCount = preview.selectedKeys.size;
    const visibleCount = getVisibleMyCourseVilleEvents().length;
    const filterOptions = [
      ['upcoming', 'ยังไม่ถึงกำหนด + ไม่ระบุวัน'],
      ['past', 'ผ่านมาแล้ว'],
      ['all', 'ทั้งหมด']
    ].map(([value, label]) => '<option value="' + value + '"' + (myCourseVilleFilter === value ? ' selected' : '') + '>' + label + '</option>').join('');
    return '<section class="panel mcv-import-panel">' + heading + renderMyCourseVilleAutoSyncPanel() +
      '<div class="mcv-import-toolbar"><div><b>' + escapeHTML(preview.calendarName || 'ปฏิทิน MyCourseVille') + '</b><small>' +
      escapeHTML(preview.fileName) + ' · พบทั้งหมด ' + preview.events.length + ' กิจกรรม</small></div><div class="mcv-import-file-actions">' +
      fileInput + '<button type="button" class="text-button" data-action="mcv-clear-preview">ล้างตัวอย่าง</button></div></div>' +
      '<p class="mcv-import-guidance">ค่าเริ่มต้นซ่อนรายการที่เลยวันกำหนดแล้ว เพื่อลดงานเก่าจำนวนมาก โดยไม่ลบข้อมูลต้นทาง คุณยังเปิดดูย้อนหลังได้จากตัวกรอง และเลือกทั้งหมดเฉพาะรายการที่กำลังแสดงได้</p>' +
      '<div class="mcv-filter-bar"><label>ค้นหากิจกรรม<input type="search" id="myCourseVilleEventSearch" value="' + escapeHTML(myCourseVilleSearch) + '" placeholder="ค้นหาชื่องานหรือรายละเอียด"></label>' +
      '<label>ช่วงเวลา<select id="myCourseVilleEventFilter">' + filterOptions + '</select></label></div>' +
      '<div class="mcv-bulk-actions"><button type="button" class="btn btn-outline btn-small" data-action="mcv-select-visible">เลือกทั้งหมดที่แสดง</button>' +
      '<button type="button" class="text-button" data-action="mcv-deselect-visible">ยกเลิกการเลือกที่แสดง</button></div>' +
      '<div class="mcv-event-list" id="myCourseVilleEventList">' + renderMyCourseVilleEventCards() + '</div>' +
      '<div class="mcv-import-footer"><span id="mcvSelectedCount">เลือก ' + selectedCount + ' รายการ · แสดง ' + visibleCount + ' / ' + preview.events.length + ' รายการ</span>' +
      '<button type="button" class="btn btn-primary" data-action="mcv-import-selected"' + (selectedCount ? '' : ' disabled') + '>นำเข้ารายการที่เลือก</button></div></section>';
  }

  function updateMyCourseVilleImportSummary() {
    const count = myCourseVilleImport?.selectedKeys.size || 0;
    const visibleCount = getVisibleMyCourseVilleEvents().length;
    const totalCount = myCourseVilleImport?.events.length || 0;
    const label = $('#mcvSelectedCount');
    if (label && myCourseVilleImport) {
      label.textContent = 'เลือก ' + count + ' รายการ · แสดง ' + visibleCount + ' / ' + totalCount + ' รายการ';
    }
    const button = $('[data-action="mcv-import-selected"]');
    if (button) button.disabled = count === 0;
  }

  function refreshMyCourseVilleSearchResults() {
    const list = $('#myCourseVilleEventList');
    if (list) list.innerHTML = renderMyCourseVilleEventCards();
    updateMyCourseVilleImportSummary();
  }

  function selectVisibleMyCourseVilleEvents(shouldSelect) {
    if (!myCourseVilleImport) return;
    getVisibleMyCourseVilleEvents().forEach(({ event }) => {
      if (event.status === 'CANCELLED') return;
      if (shouldSelect) myCourseVilleImport.selectedKeys.add(event.uidKey);
      else myCourseVilleImport.selectedKeys.delete(event.uidKey);
    });
    render();
  }

  function readMyCourseVilleCalendarFile(file) {
    if (!file) return;
    if (!/\.ics$/i.test(file.name || '') && file.type !== 'text/calendar') {
      toast('กรุณาเลือกไฟล์ปฏิทินนามสกุล .ics');
      return;
    }
    if (file.size > ICalendar.MAX_FILE_LENGTH) {
      toast('ไฟล์ .ics มีขนาดเกิน 2 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const decodedCalendar = ICalendar.decodeCalendarBytes(reader.result, file.type || '');
        const parsed = ICalendar.parseICalendar(decodedCalendar);
        myCourseVilleFilter = 'upcoming';
        myCourseVilleSearch = '';
        myCourseVilleImport = {
          fileName: file.name || 'calendar.ics',
          calendarName: parsed.calendarName,
          events: parsed.events,
          selectedKeys: new Set(),
          subjectByKey: {}
        };
        render();
        toast('อ่านปฏิทินแล้ว · กรุณาเลือกเฉพาะงานที่ต้องการนำเข้า');
      } catch (error) {
        toast('อ่านไฟล์ปฏิทินไม่สำเร็จ: ' + String(error.message || error));
      }
    };
    reader.onerror = () => toast('ไม่สามารถอ่านไฟล์ .ics ได้');
    reader.readAsArrayBuffer(file);
  }

  function importSelectedMyCourseVilleEvents() {
    if (!myCourseVilleImport) return;
    const chosen = myCourseVilleImport.events.filter((item) => myCourseVilleImport.selectedKeys.has(item.uidKey));
    if (!chosen.length) { toast('กรุณาเลือกอย่างน้อย 1 รายการ'); return; }
    const now = Date.now();
    let created = 0;
    let updated = 0;
    chosen.forEach((event) => {
      const existing = findMyCourseVilleTask(event, myCourseVilleImport.calendarName);
      const previous = existing?.sourceMetadata || {};
      const subjectWasSelected = Object.prototype.hasOwnProperty.call(myCourseVilleImport.subjectByKey, event.uidKey);
      const subjectId = subjectWasSelected ? myCourseVilleImport.subjectByKey[event.uidKey] : (existing?.subjectId || '');
      const previousAppliedTitle = previous.appliedTitle || previous.importedTitle || '';
      const previousWasAutoTruncated = Boolean(existing && !previous.appliedTitle && previous.importedTitle &&
        existing.title === ICalendar.fitTaskTitle(previous.importedTitle));
      const titleWasEdited = Boolean(existing && previousAppliedTitle && existing.title !== previousAppliedTitle && !previousWasAutoTruncated);
      const dueWasEdited = Boolean(existing && Object.prototype.hasOwnProperty.call(previous, 'importedDue') &&
        String(existing.due || '') !== String(previous.importedDue || ''));
      const title = titleWasEdited ? existing.title : ICalendar.fitTaskTitle(event.summary);
      const due = dueWasEdited ? existing.due : (event.dueDate || '');
      const sourceMetadata = {
        ...previous,
        source: 'mycourseville',
        type: 'icalendar',
        uid: event.uid,
        uidKey: event.uidKey,
        uidSynthetic: Boolean(event.uidSynthetic),
        calendarName: myCourseVilleImport.calendarName || '',
        importedTitle: event.summary,
        appliedTitle: title,
        importedDue: event.dueDate || '',
        dueAt: event.dueAt || '',
        allDay: Boolean(event.allDay),
        timeZone: event.timeZone || '',
        startAt: event.startAt || '',
        endAt: event.endAt || '',
        description: event.description || '',
        sourceUrl: event.url || '',
        lastModified: event.lastModified || '',
        status: event.status || 'CONFIRMED',
        importedAt: previous.importedAt || new Date(now).toISOString(),
        lastSyncedAt: new Date(now).toISOString()
      };
      if (existing) {
        existing.title = title;
        existing.due = due;
        existing.subjectId = subjectId;
        existing.kind = 'งานที่ได้รับมอบหมาย';
        // Preserve the user's completion state and personal notes on every re-import.
        existing.sourceMetadata = sourceMetadata;
        updated++;
      } else {
        state.tasks.push({
          id: ICalendar.stableTaskId(myCourseVilleImport.calendarName, event.uidKey),
          title: ICalendar.fitTaskTitle(event.summary),
          subjectId,
          due: event.dueDate || '',
          kind: 'งานที่ได้รับมอบหมาย',
          notes: event.description || '',
          done: false,
          createdAt: now,
          sourceMetadata
        });
        created++;
      }
    });
    myCourseVilleImport.selectedKeys.clear();
    saveState();
    render();
    toast('นำเข้าปฏิทินแล้ว · เพิ่ม ' + created + ' งาน · อัปเดต ' + updated + ' งาน');
  }

  function NotificationSupportedAndGranted() {
    return 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem(REMINDER_ENABLED_KEY) === '1';
  }

  function renderLabMate() {
    const tabs = [{ id: 'dilution', label: 'Dilution', icon: '◉' }, { id: 'molarity', label: 'Molarity', icon: '∑' }, { id: 'cfu', label: 'CFU/mL', icon: '▦' }, { id: 'serial', label: 'Serial dilution', icon: '⇢' }, { id: 'hemoglobin', label: 'Hb', icon: 'H' }, { id: 'wbc', label: 'WBC Diff', icon: 'W' }, { id: 'phagocytosis', label: 'Phagocytosis', icon: 'P' }];
    return `<div class="page-heading"><div><div class="eyebrow">MEDICAL LAB TOOLS</div><h1>LabMate</h1><p class="muted">เครื่องมือคำนวณพื้นฐานสำหรับการเรียนและฝึกปฏิบัติการทางห้องปฏิบัติการ</p></div><div class="safe-chip">ⓘ เพื่อการศึกษา</div></div>
      <div class="notice-banner"><span>ⓘ</span><p><b>โปรดตรวจสอบสูตร หน่วย และเงื่อนไขของโจทย์ทุกครั้ง</b><br>ผลคำนวณนี้มีไว้เพื่อการศึกษา ไม่ใช้แทนการตรวจสอบหรือรายงานผลผู้ป่วยจริง</p></div>
      <section class="panel calculator-panel"><div class="panel-heading"><div><h3>เครื่องคำนวณ</h3><p>เลือกเครื่องมือที่ต้องการใช้งาน</p></div><span class="panel-icon">${sidebarSymbol('labmate')}</span></div><div class="calc-tabs">${tabs.map((tab) => `<button class="calc-tab ${calculatorTab === tab.id ? 'selected' : ''}" data-action="calc-tab" data-tab="${tab.id}"><span>${tab.icon}</span>${tab.label}</button>`).join('')}</div><div id="calculatorArea">${renderCalculator()}</div></section>
      <section class="panel formula-guide"><div class="panel-heading"><div><h3>สูตรที่ใช้</h3><p>ทบทวนความหมายของตัวแปรก่อนคำนวณ</p></div></div><div class="formula-grid"><div><b>Dilution</b><div class="formula">C₁V₁ = C₂V₂</div><small>ความเข้มข้นและปริมาตรก่อน-หลังเจือจาง</small></div><div><b>Molarity</b><div class="formula">M = n / V</div><small>โมลของตัวถูกละลายต่อปริมาตรสารละลาย (L)</small></div><div><b>CFU/mL</b><div class="formula">Colonies × dilution factor / volume</div><small>จำนวนโคโลนีคูณ dilution factor หารด้วยปริมาตรที่หยอด (mL)</small></div><div><b>Serial dilution</b><div class="formula">DF total = DF₁ × DF₂ × ...</div><small>คูณ dilution factor ของแต่ละขั้น</small></div><div><b>Hemoglobin</b><div class="formula">Hb = Abs × Factor</div><small>ใช้ factor จากวิธี/Protocol ที่กำหนด</small></div><div><b>Absolute WBC differential</b><div class="formula">WBC × (% / 100)</div><small>คำนวณจำนวนเซลล์ของเม็ดเลือดขาวแต่ละชนิด</small></div><div><b>Phagocytic activity</b><div class="formula">Phagocytes / Total × 100</div><small>สัดส่วน WBC ที่แสดงการ phagocytosis</small></div></div></section>`;
  }
  function renderCalculator() {
    if (calculatorTab === 'hemoglobin') return `<form id="calcHb" class="calc-form"><div class="calc-description"><b>คำนวณ Hemoglobin (Hb)</b><p>คำนวณจากค่า Absorbance และ Factor ตามวิธีตรวจหรือ Protocol ของการทดลอง</p></div><div class="calc-fields"><label>Absorbance (Abs)<input type="number" name="absorbance" min="0" step="any" required placeholder="เช่น 0.25"></label><label>Factor ตาม Protocol<input type="number" name="factor" min="0" step="any" required placeholder="กรอก Factor ของวิธีที่ใช้"></label></div><button class="btn btn-primary" type="submit">คำนวณ Hb</button><div class="calc-result" id="calcResult" hidden></div></form>`;
    if (calculatorTab === 'wbc') return `<form id="calcWbcDiff" class="calc-form"><div class="calc-description"><b>คำนวณ Absolute WBC Differential</b><p>แปลงร้อยละของเม็ดเลือดขาวแต่ละชนิดเป็นจำนวนเซลล์ โดยผลลัพธ์ใช้หน่วยเดียวกับ Total WBC ที่กรอก</p></div><div class="calc-fields"><label>Total WBC<input type="number" name="totalWbc" min="0" step="any" required placeholder="เช่น 8.0"></label><label>หน่วยของ Total WBC<select name="unit"><option value="×10³/µL">×10³/µL</option><option value="cells/µL">cells/µL</option></select></label><label>เปอร์เซ็นต์ของเซลล์ชนิดที่ต้องการ (%)<input type="number" name="percentage" min="0" max="100" step="any" required placeholder="เช่น 58"></label></div><button class="btn btn-primary" type="submit">คำนวณ Absolute Count</button><div class="calc-result" id="calcResult" hidden></div></form>`;
    if (calculatorTab === 'phagocytosis') return `<form id="calcPhago" class="calc-form"><div class="calc-description"><b>คำนวณ Phagocytic Activity</b><p>ใช้จำนวน phagocytic WBC เทียบกับ WBC ทั้งหมดที่นับ ภายใต้เกณฑ์การนับของการทดลอง</p></div><div class="calc-fields"><label>จำนวน Phagocytic WBC<input type="number" name="phagocytes" min="0" step="1" required placeholder="เช่น 8"></label><label>จำนวน WBC ทั้งหมดที่นับ<input type="number" name="totalWbc" min="1" step="1" required placeholder="เช่น 50"></label></div><button class="btn btn-primary" type="submit">คำนวณ Phagocytic Activity</button><div class="calc-result" id="calcResult" hidden></div></form>`;
    if (calculatorTab === 'molarity') return `<form id="calcMolarity" class="calc-form"><div class="calc-description"><b>คำนวณความเข้มข้นโมลาร์ (Molarity)</b><p>คำนวณจากจำนวนโมลของตัวถูกละลายและปริมาตรสารละลายหน่วยลิตร</p></div><div class="calc-fields"><label>จำนวนโมล (mol)<input type="number" name="moles" min="0" step="any" required placeholder="เช่น 0.5"></label><label>ปริมาตรสารละลาย (L)<input type="number" name="volume" min="0" step="any" required placeholder="เช่น 1"></label></div><button class="btn btn-primary" type="submit">คำนวณ Molarity</button><div class="calc-result" id="calcResult" hidden></div></form>`;
    if (calculatorTab === 'cfu') return `<form id="calcCfu" class="calc-form"><div class="calc-description"><b>คำนวณจำนวนเชื้อ (CFU/mL)</b><p>ใช้จำนวนโคโลนี ค่า dilution factor แบบค่าผกผัน (เช่น dilution 10⁻⁴ ให้กรอก 10,000) และปริมาตรที่นำไปเพาะ (mL)</p></div><div class="calc-fields"><label>จำนวนโคโลนี (colonies)<input type="number" name="colonies" min="0" step="1" required placeholder="เช่น 86"></label><label>Dilution factor<input type="number" name="factor" min="0" step="any" required placeholder="เช่น 10000"></label><label>ปริมาตรที่หยอด (mL)<input type="number" name="volume" min="0" step="any" required placeholder="เช่น 0.1"></label></div><button class="btn btn-primary" type="submit">คำนวณ CFU/mL</button><div class="calc-result" id="calcResult" hidden></div></form>`;
    if (calculatorTab === 'serial') return `<form id="calcSerial" class="calc-form"><div class="calc-description"><b>คำนวณ Serial dilution</b><p>กรอก dilution factor ของแต่ละขั้น คั่นด้วยเครื่องหมายจุลภาค เช่น 10, 10, 100</p></div><label>ตัวคูณ dilution factor ของแต่ละขั้น<input name="steps" required placeholder="เช่น 10, 10, 100"></label><button class="btn btn-primary" type="submit">คำนวณ Dilution รวม</button><div class="calc-result" id="calcResult" hidden></div></form>`;
    return `<form id="calcDilution" class="calc-form"><div class="calc-description"><b>คำนวณการเจือจาง (C₁V₁ = C₂V₂)</b><p>คำนวณปริมาตรสารตั้งต้น V₁ ที่ต้องใช้เพื่อเตรียมสารละลายตามความเข้มข้นและปริมาตรที่กำหนด</p></div><div class="calc-fields four-fields"><label>C₁ ความเข้มข้นตั้งต้น<input type="number" name="c1" min="0" step="any" required placeholder="เช่น 10"></label><label>V₁ ปริมาตรตั้งต้น (mL)<input type="number" name="v1" min="0" step="any" placeholder="คำนวณอัตโนมัติ"></label><label>C₂ ความเข้มข้นสุดท้าย<input type="number" name="c2" min="0" step="any" required placeholder="เช่น 2"></label><label>V₂ ปริมาตรสุดท้าย (mL)<input type="number" name="v2" min="0" step="any" required placeholder="เช่น 10"></label></div><p class="field-hint">กรอก C₁, C₂ และ V₂ เพื่อคำนวณ V₁ โดยใช้สมการ C₁V₁ = C₂V₂</p><button class="btn btn-primary" type="submit">คำนวณ V₁</button><div class="calc-result" id="calcResult" hidden></div></form>`;
  }


  const STUDY_SET_PREFIX = '__MSF_SET__|';
  const EXAM_QUESTION_PREFIX = '__MSF_EXAM__|';
  const STUDY_MODE_LABELS = {
    flashcards: 'Flashcards',
    multiple_choice: 'Multiple Choice',
    true_false: 'ถูก / ผิด',
    matching: 'จับคู่',
    short_answer: 'เติมคำสั้น ๆ'
  };
  const EXAM_TYPE_LABELS = {
    MCQ: 'Multiple Choice',
    TRUE_FALSE: 'ถูก / ผิด',
    MATCHING: 'จับคู่',
    SHORT_ANSWER: 'Short Answer'
  };

  function getStudySetMeta(question) {
    const topic = String(question?.topic || '');
    if (!topic.startsWith(STUDY_SET_PREFIX)) return null;
    const parts = topic.split('|');
    if (parts.length < 3) return null;
    try {
      return { id: decodeURIComponent(parts[1]), title: decodeURIComponent(parts.slice(2).join('|')) };
    } catch (error) {
      return null;
    }
  }
  function isStudySetCard(question) { return Boolean(getStudySetMeta(question)); }
  function getStudySetTopic(setId, title) {
    return STUDY_SET_PREFIX + encodeURIComponent(setId) + '|' + encodeURIComponent(title);
  }
  function getExamQuestionMeta(question) {
    const topic = String(question?.topic || '');
    if (!topic.startsWith(EXAM_QUESTION_PREFIX)) return null;
    const parts = topic.slice(EXAM_QUESTION_PREFIX.length).split('|');
    if (parts.length < 3) return null;
    try {
      const type = String(parts[2] || '').toUpperCase();
      if (!Object.prototype.hasOwnProperty.call(EXAM_TYPE_LABELS, type)) return null;
      return { id: decodeURIComponent(parts[0]), title: decodeURIComponent(parts[1]), type };
    } catch (error) {
      return null;
    }
  }
  function isExamQuestion(question) { return Boolean(getExamQuestionMeta(question)); }
  function getExamQuestionTopic(setId, title, type) {
    return EXAM_QUESTION_PREFIX + encodeURIComponent(setId) + '|' + encodeURIComponent(title) + '|' + type;
  }
  function getExamSets() {
    const groups = new Map();
    state.questions.forEach((question) => {
      const meta = getExamQuestionMeta(question);
      if (!meta) return;
      if (!groups.has(meta.id)) groups.set(meta.id, {
        id: meta.id, title: meta.title, subjectId: question.subjectId || '',
        questions: [], createdAt: question.createdAt || 0
      });
      const group = groups.get(meta.id);
      group.questions.push(question);
      if (!group.subjectId && question.subjectId) group.subjectId = question.subjectId;
      if (question.createdAt && (!group.createdAt || question.createdAt < group.createdAt)) group.createdAt = question.createdAt;
    });
    return [...groups.values()].map((group) => ({
      ...group,
      questions: group.questions.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
    })).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  }
  function getLegacyQuestions() {
    return state.questions.filter((question) => !isStudySetCard(question) && !isExamQuestion(question));
  }
  function getStudySets() {
    const groups = new Map();
    state.questions.forEach((question) => {
      const meta = getStudySetMeta(question);
      if (!meta) return;
      if (!groups.has(meta.id)) {
        groups.set(meta.id, { id: meta.id, title: meta.title, subjectId: question.subjectId || '', cards: [], createdAt: question.createdAt || 0 });
      }
      const group = groups.get(meta.id);
      group.cards.push(question);
      if (!group.subjectId && question.subjectId) group.subjectId = question.subjectId;
      if (question.createdAt && (!group.createdAt || question.createdAt < group.createdAt)) group.createdAt = question.createdAt;
    });
    return [...groups.values()].map((group) => ({
      ...group,
      cards: group.cards.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
    })).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  }
  function parseStudySetImport(rawText, delimiterMode) {
    return QuizGenText.parseStudySetImport(rawText, delimiterMode);
  }
  function normalizeStudyAnswer(value) {
    return String(value || '').normalize('NFKC').toLocaleLowerCase().trim()
      .replace(/\s+/g, ' ').replace(/[.,;:!?。！？]+$/g, '');
  }
  function shuffleStudyItems(items) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  }
  function renderStudySetDraft() {
    if (!studySetDraft) return '';
    const rows = studySetDraft.cards.map((card, index) =>
      '<article class="study-draft-row">' +
        '<div class="study-draft-row-head"><span>บัตรที่ ' + (index + 1) + '</span>' +
        '<button type="button" class="icon-button danger-hover" data-action="study-set-remove-row" data-id="' + index + '" aria-label="ลบบัตรนี้">×</button></div>' +
        '<label>คำถาม / คำศัพท์<input data-study-draft-field="term" data-study-index="' + index + '" value="' + escapeHTML(card.term) + '" placeholder="เช่น Fc receptor"></label>' +
        '<label>คำตอบ / คำอธิบาย<textarea data-study-draft-field="definition" data-study-index="' + index + '" rows="2" placeholder="ใส่ความหมายหรือคำตอบ">' + escapeHTML(card.definition) + '</textarea></label>' +
      '</article>'
    ).join('');
    return '<section class="study-draft-panel"><div class="study-draft-heading"><div><h3>ตรวจสอบรายการก่อนสร้าง</h3><p>แก้ไขคำถามและคำตอบได้ทุกบัตร · ' + studySetDraft.cards.length + ' บัตร</p></div><span class="count-pill">' + studySetDraft.cards.length + ' รายการ</span></div>' +
      (studySetDraft.skipped ? '<p class="study-import-warning">ข้าม ' + studySetDraft.skipped + ' บรรทัดที่ไม่พบตัวคั่นหรือข้อมูลไม่ครบ</p>' : '') +
      '<div class="study-draft-list">' + rows + '</div>' +
      '<div class="study-draft-actions"><button type="button" class="btn btn-outline btn-small" data-action="study-set-add-row">＋ เพิ่มบัตรเปล่า</button><div><button type="button" class="btn btn-outline btn-small" data-action="study-set-cancel">ยกเลิก</button> <button type="button" class="btn btn-primary" data-action="study-set-save">บันทึกชุดการเรียน</button></div></div></section>';
  }
  function renderExamSetDraft() {
    if (!examSetDraft) return '';
    const items = examSetDraft.questions.map((question, index) => {
      let detail = '';
      if (question.type === 'MCQ') {
        detail = '<ol class="exam-preview-options">' + question.options.map((option, optionIndex) =>
          '<li class="' + (optionIndex === question.answer ? 'is-answer' : '') + '">' +
          String.fromCharCode(65 + optionIndex) + '. ' + escapeHTML(option) +
          (optionIndex === question.answer ? ' ✓' : '') + '</li>').join('') + '</ol>';
      } else if (question.type === 'TRUE_FALSE') {
        detail = '<p class="exam-preview-answer">เฉลย: ' + (question.answer ? 'TRUE / ถูก' : 'FALSE / ผิด') + '</p>';
      } else if (question.type === 'MATCHING') {
        detail = '<div class="exam-preview-matching"><div><b>LEFT</b>' +
          question.left.map((item) => '<span>' + escapeHTML(item.id + ': ' + item.text) + '</span>').join('') +
          '</div><div><b>RIGHT</b>' +
          question.right.map((item) => '<span>' + escapeHTML(item.id + ': ' + item.text) + '</span>').join('') +
          '</div></div><p class="exam-preview-answer">กำหนดคู่คำตอบแล้ว ' + Object.keys(question.pairs).length + ' คู่</p>';
      } else {
        detail = '<p class="exam-preview-answer">คำตอบ: ' + escapeHTML(question.answerText) +
          (question.acceptedAnswers.length ? ' · คำตอบที่ยอมรับเพิ่ม: ' + escapeHTML(question.acceptedAnswers.join(', ')) : '') + '</p>';
      }
      return '<article class="exam-draft-card"><div class="exam-draft-top"><span class="exam-type-pill type-' +
        question.type.toLowerCase() + '">' + escapeHTML(EXAM_TYPE_LABELS[question.type]) +
        '</span><span class="question-number">QUESTION ' + (index + 1) + '</span>' +
        '<button type="button" class="icon-button danger-hover" data-action="exam-set-remove-draft" data-id="' + index + '" aria-label="ลบข้อนี้">×</button></div>' +
        '<h4>' + escapeHTML(question.question) + '</h4>' + detail +
        (question.explanation ? '<div class="explanation-box">' + escapeHTML(question.explanation) + '</div>' : '') +
        '</article>';
    }).join('');
    return '<section class="exam-draft-panel"><div class="panel-heading"><div><h3>ตรวจสอบข้อสอบก่อนบันทึก</h3>' +
      '<p>ตรวจประเภทโจทย์ ตัวเลือก และเฉลยของแต่ละข้อให้ครบถ้วน</p></div><span class="count-pill">' +
      examSetDraft.questions.length + ' ข้อ</span></div><div class="exam-draft-list">' + items + '</div>' +
      '<div class="study-draft-actions"><button type="button" class="btn btn-outline btn-small" data-action="exam-set-cancel">ยกเลิก</button>' +
      '<button type="button" class="btn btn-primary" data-action="exam-set-save">บันทึกชุดข้อสอบ</button></div></section>';
  }

  function parseExamImport(rawText) {
    return QuizGenText.parseExamImport(rawText);
  }

  function renderStudySetBuilder() {
    const draft = studySetDraft;
    return '<section class="panel study-set-builder"><div class="panel-heading"><div><span class="quizgen-modal-kicker">CREATE FLASHCARDS</span><h3>สร้างชุด Flashcards</h3><p>เพิ่มคำศัพท์และคำอธิบายด้วยการวางข้อมูลหรือกรอกเอง</p></div><span class="panel-icon">▤</span></div>' +
      '<form id="studySetImportForm" class="study-import-form">' +
      '<div class="study-builder-fields"><label>ชื่อชุด Flashcards<input id="studySetTitle" name="title" required maxlength="100" value="' + escapeHTML(draft?.title || '') + '" placeholder="เช่น Hematology: RBC Morphology"></label>' +
      '<label>รายวิชา (ไม่บังคับ)<select id="studySetSubject" name="subjectId">' + subjectOptions(draft?.subjectId || '') + '</select></label></div>' +
      '<label>วางคู่คำถาม–คำตอบ<textarea name="rawText" id="studySetRawText" rows="5" placeholder="Fc receptor&#9;ตัวรับบนผิวเซลล์ที่จับกับส่วน Fc ของแอนติบอดี&#10;Phagocytosis&#9;กระบวนการที่เซลล์กลืนกินอนุภาค">' + escapeHTML(draft?.rawText || '') + '</textarea></label>' +
      '<div class="study-import-controls"><label>ตัวคั่นระหว่างคำถามกับคำตอบ<select name="delimiter"><option value="auto" ' + (!draft || draft.delimiter === 'auto' ? 'selected' : '') + '>ตรวจหาอัตโนมัติ</option><option value="tab" ' + (draft?.delimiter === 'tab' ? 'selected' : '') + '>Tab (แนะนำสำหรับ Excel)</option><option value="comma" ' + (draft?.delimiter === 'comma' ? 'selected' : '') + '>จุลภาค (,)</option><option value="pipe" ' + (draft?.delimiter === 'pipe' ? 'selected' : '') + '>|</option><option value="dash" ' + (draft?.delimiter === 'dash' ? 'selected' : '') + '>ขีดกลาง ( - )</option></select></label>' +
      '<button type="button" class="btn btn-outline" data-action="study-set-manual">＋ กรอกเอง</button><button type="submit" class="btn btn-primary">แสดงตัวอย่างบัตร →</button></div>' +
      '<p class="study-import-hint">รองรับ Unicode, อักษรกรีก (α, β, μ), สัญลักษณ์พิเศษ และ LaTeX: $...$ หรือ \\( ... \\) · สมการหลายบรรทัดใช้ $$...$$ หรือ \\[ ... \\] · สูตรที่มี comma หรือ | แนะนำให้ใช้ Tab เป็นตัวคั่น</p></form>' +
      renderStudySetDraft() + '</section>';
  }

  function renderExamSetBuilder() {
    return '<section class="panel exam-builder-panel"><div class="panel-heading"><div><span class="quizgen-modal-kicker">CREATE EXAM</span><h3>สร้างชุดข้อสอบ</h3><p>กำหนดประเภทโจทย์ ตัวเลือก และเฉลยของแต่ละข้อด้วยตัวเอง</p></div><span class="panel-icon">✎</span></div>' +
      '<form id="examSetImportForm" class="exam-import-form">' +
      '<div class="study-builder-fields"><label>ชื่อชุดข้อสอบ<input name="title" required maxlength="100" value="' + escapeHTML(examSetDraft?.title || '') + '" placeholder="เช่น WBC Function – Chapter 3"></label>' +
      '<label>รายวิชา (ไม่บังคับ)<select name="subjectId">' + subjectOptions(examSetDraft?.subjectId || '') + '</select></label></div>' +
      '<label>วางโจทย์ตามรูปแบบมาตรฐาน<textarea name="rawText" rows="14" required placeholder="[MCQ]&#10;QUESTION: เซลล์ใดผลิต Antibody?&#10;A: Neutrophil&#10;B: Plasma cell&#10;C: Basophil&#10;D: Eosinophil&#10;ANSWER: B&#10;EXPLANATION: Plasma cell ทำหน้าที่ผลิต Antibody&#10;&#10;---&#10;&#10;[TRUE_FALSE]&#10;QUESTION: Macrophage สามารถทำ Phagocytosis ได้&#10;ANSWER: TRUE&#10;EXPLANATION: Macrophage สามารถจับกินและย่อยสลายสิ่งแปลกปลอมได้&#10;&#10;---&#10;&#10;[MATCHING]&#10;QUESTION: จงจับคู่เซลล์กับหน้าที่&#10;LEFT:&#10;L1: B lymphocyte&#10;L2: Neutrophil&#10;RIGHT:&#10;R1: Phagocytosis&#10;R2: Antibody production&#10;ANSWER:&#10;L1 = R2&#10;L2 = R1&#10;&#10;---&#10;&#10;[SHORT_ANSWER]&#10;QUESTION: Immunoglobulin ชนิดใดพบมากใน Mucosal secretion?&#10;ANSWER: IgA&#10;ACCEPTED_ANSWERS: Immunoglobulin A">' + escapeHTML(examSetDraft?.rawText || '') + '</textarea></label>' +
      '<div class="exam-format-guide"><b>ประเภทข้อสอบที่รองรับ</b><span>[MCQ] ปรนัย 4 ตัวเลือก</span><span>[TRUE_FALSE] ถูก / ผิด</span><span>[MATCHING] จับคู่ LEFT และ RIGHT</span><span>[SHORT_ANSWER] เติมคำสั้น ๆ และคำตอบที่ยอมรับเพิ่มได้</span></div>' +
      '<p class="quizgen-math-help">รองรับ Unicode, อักษรกรีก และสัญลักษณ์พิเศษ · สูตรในบรรทัดใช้ $...$ หรือ \\( ... \\) · สมการหลายบรรทัดใช้ $$...$$ หรือ \\[ ... \\] · ข้อความหลายบรรทัดใต้ QUESTION, ตัวเลือก A–E และ EXPLANATION จะถูกรวมไว้โดยไม่ตัดทิ้ง</p>' +
      '<button type="submit" class="btn btn-primary">ตรวจรูปแบบและแสดงตัวอย่างข้อสอบ →</button></form>' +
      renderExamSetDraft() + '</section>';
  }



  function formatSpacedDueDate(timestamp) {
    if (!timestamp) return 'ยังไม่มีรอบทบทวนถัดไป';
    return new Date(timestamp).toLocaleString('th-TH', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }
  function getSpacedReviewSets(now = Date.now()) {
    return getStudySets().map((set) => ({
      ...set,
      spacedStats: SpacedRepetition.getStats(set.cards, now)
    }));
  }

  function getQuestionBookmark(questionId) {
    return (state.bookmarks || []).find((bookmark) => String(bookmark.id) === String(questionId)) || null;
  }

  function updateQuestionBookmark(questionId, flag, value) {
    const question = state.questions.find((item) => String(item.id) === String(questionId));
    if (!question) { toast('ไม่พบคำถามที่ต้องการบันทึก'); return; }
    const existing = getQuestionBookmark(questionId);
    const next = {
      id: question.id,
      isBookmarked: Boolean(existing?.isBookmarked),
      markedForReview: Boolean(existing?.markedForReview),
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    next[flag] = Boolean(value);
    if (!next.isBookmarked && !next.markedForReview) {
      state.bookmarks = (state.bookmarks || []).filter((item) => String(item.id) !== String(questionId));
    } else {
      const index = (state.bookmarks || []).findIndex((item) => String(item.id) === String(questionId));
      if (index >= 0) state.bookmarks[index] = next;
      else state.bookmarks = [...(state.bookmarks || []), next];
    }
    saveState();
    render();
    toast(flag === 'isBookmarked'
      ? (next.isBookmarked ? 'บันทึกคำถามไว้แล้ว' : 'นำออกจากรายการ Bookmark แล้ว')
      : (next.markedForReview ? 'ทำเครื่องหมายว่าต้องทบทวนแล้ว' : 'ยกเลิกเครื่องหมายทบทวนแล้ว'));
  }

  function clearSavedQuestionFlags(questionId, persist = true) {
    const previousLength = (state.bookmarks || []).length;
    state.bookmarks = (state.bookmarks || []).filter((item) => String(item.id) !== String(questionId));
    const removed = state.bookmarks.length !== previousLength;
    if (removed && persist) saveState();
    return removed;
  }

  function clearSavedReviewFlag(questionId, persist = true) {
    const existing = getQuestionBookmark(questionId);
    if (!existing?.markedForReview) return false;
    if (existing.isBookmarked) {
      const next = { ...existing, markedForReview: false, updatedAt: Date.now() };
      state.bookmarks = (state.bookmarks || []).map((item) => String(item.id) === String(questionId) ? next : item);
    } else {
      state.bookmarks = (state.bookmarks || []).filter((item) => String(item.id) !== String(questionId));
    }
    if (persist) saveState();
    return true;
  }

  function renderSavedQuestions() {
    const questionsById = new Map(state.questions.map((question) => [String(question.id), question]));
    const savedItems = (state.bookmarks || []).map((bookmark) => {
      const question = questionsById.get(String(bookmark.id));
      if (!question) return null;
      const flashcardMeta = getStudySetMeta(question);
      const examMeta = getExamQuestionMeta(question);
      return { bookmark, question, kind: flashcardMeta ? 'flashcards' : examMeta ? 'exams' : 'other', meta: flashcardMeta || examMeta };
    }).filter(Boolean).sort((a, b) => Number(b.bookmark.updatedAt || b.bookmark.createdAt || 0) -
      Number(a.bookmark.updatedAt || a.bookmark.createdAt || 0));
    const filterOptions = [
      ['all', 'ทั้งหมด'], ['bookmarked', 'Bookmark'], ['review', 'ต้องทบทวน'],
      ['flashcards', 'Flashcards'], ['exams', 'ข้อสอบ']
    ];
    const visible = savedItems.filter((item) => {
      if (savedQuestionFilter === 'bookmarked') return item.bookmark.isBookmarked;
      if (savedQuestionFilter === 'review') return item.bookmark.markedForReview;
      if (savedQuestionFilter === 'flashcards') return item.kind === 'flashcards';
      if (savedQuestionFilter === 'exams') return item.kind === 'exams';
      return true;
    });
    const filters = filterOptions.map(([value, label]) =>
      '<button type="button" class="quizgen-filter-button ' + (savedQuestionFilter === value ? 'is-active' : '') +
      '" data-action="saved-question-filter" data-filter="' + value + '">' + label + '</button>'
    ).join('');
    const rows = visible.map(({ bookmark, question, kind, meta }) => {
      const title = meta?.title || 'รายการที่บันทึกไว้';
      const subject = question.subjectId ? subjectName(question.subjectId) : 'ไม่ระบุรายวิชา';
      const flags = [
        bookmark.isBookmarked ? '<span class="saved-question-tag is-bookmarked">★ Bookmark</span>' : '',
        bookmark.markedForReview ? '<span class="saved-question-tag is-review">↻ ต้องทบทวน</span>' : ''
      ].filter(Boolean).join('');
      return '<article class="saved-question-card"><div class="saved-question-copy">' +
        '<div class="saved-question-meta"><span>' + (kind === 'flashcards' ? 'FLASHCARD' : 'EXAM QUESTION') + '</span><span>' + escapeHTML(subject) + '</span></div>' +
        '<h3>' + escapeHTML(question.prompt || 'ไม่มีข้อความคำถาม') + '</h3>' +
        '<p>' + escapeHTML(title) + '</p><div class="saved-question-tags">' + flags + '</div></div>' +
        '<div class="saved-question-actions"><button type="button" class="btn btn-primary btn-small" data-action="saved-question-open" data-id="' +
        escapeHTML(question.id) + '" data-kind="' + kind + '" data-set-id="' + escapeHTML(meta?.id || '') + '">' +
        (kind === 'flashcards' ? 'เปิดบัตรนี้' : 'เปิดข้อนี้') + ' →</button>' +
        (bookmark.isBookmarked ? '<button type="button" class="btn btn-outline btn-small" data-action="saved-question-unbookmark" data-id="' + escapeHTML(question.id) + '">เลิก Bookmark</button>' : '') +
        (bookmark.markedForReview ? '<button type="button" class="btn btn-outline btn-small" data-action="saved-question-unreview" data-id="' + escapeHTML(question.id) + '">ยกเลิกทบทวน</button>' : '') +
        '</div></article>';
    }).join('');
    const empty = '<div class="quizgen-empty saved-question-empty"><div class="quizgen-empty-icon">☆</div>' +
      '<h3>' + (savedItems.length ? 'ไม่พบรายการในตัวกรองนี้' : 'ยังไม่มีรายการที่บันทึกไว้') + '</h3>' +
      '<p>ระหว่างเรียน Flashcards หรือทำข้อสอบ กด Bookmark หรือ “ต้องทบทวน” เพื่อรวบรวมรายการไว้ที่นี่</p>' +
      '<button type="button" class="btn btn-outline" data-action="quizgen-view" data-view="library">กลับไปคลังการเรียน</button></div>';
    return '<main class="quizgen-library saved-questions-page">' + renderQuizGenTabs('saved') +
      '<header class="quizgen-library-hero"><div><span class="quizgen-library-kicker">YOUR SAVED STUDY ITEMS</span>' +
      '<h1>รายการที่บันทึกไว้</h1><p>รวม Flashcards และข้อสอบที่ต้องการกลับมาทบทวน</p>' +
      '<div class="quizgen-library-stats"><span><b>' + savedItems.length + '</b> รายการ</span><i></i>' +
      '<span><b>' + savedItems.filter((item) => item.bookmark.isBookmarked).length + '</b> Bookmark</span><i></i>' +
      '<span><b>' + savedItems.filter((item) => item.bookmark.markedForReview).length + '</b> ต้องทบทวน</span></div></div></header>' +
      '<section class="quizgen-library-toolbar saved-question-toolbar"><div class="quizgen-filters">' + filters + '</div></section>' +
      (rows ? '<section class="saved-question-list">' + rows + '</section>' : empty) + '</main>';
  }

  function renderQuizGenTabs(activeView = 'library') {
    const dueCount = getSpacedReviewSets().reduce((sum, set) => sum + set.spacedStats.due, 0);
    const savedCount = (state.bookmarks || []).filter((item) => item.isBookmarked || item.markedForReview).length;
    return '<nav class="quizgen-section-tabs" aria-label="ส่วนของ QuizGen">' +
      '<button type="button" class="' + (activeView === 'library' ? 'is-active' : '') + '" data-action="quizgen-view" data-view="library">คลังการเรียน</button>' +
      '<button type="button" class="' + (activeView === 'review' ? 'is-active' : '') + '" data-action="quizgen-view" data-view="review">ระบบทบทวน <span>' + dueCount + '</span></button>' +
      '<button type="button" class="' + (activeView === 'history' ? 'is-active' : '') + '" data-action="quizgen-view" data-view="history">ประวัติการสอบ <span>' + state.attempts.length + '</span></button>' +
      '<button type="button" class="' + (activeView === 'saved' ? 'is-active' : '') + '" data-action="quizgen-view" data-view="saved">บันทึกไว้ <span>' + savedCount + '</span></button>' +
      '</nav>';
  }
  function renderSpacedReviewDashboard() {
    const now = Date.now();
    const sets = getSpacedReviewSets(now);
    const allCards = sets.flatMap((set) => set.cards);
    const summary = SpacedRepetition.getStats(allCards, now);
    const dueSets = sets.filter((set) => set.spacedStats.due > 0)
      .sort((a, b) => b.spacedStats.due - a.spacedStats.due);
    const upcomingSets = sets.filter((set) => set.spacedStats.due === 0 && set.spacedStats.nextDueAt)
      .sort((a, b) => a.spacedStats.nextDueAt - b.spacedStats.nextDueAt);
    const dueMarkup = dueSets.length
      ? '<div class="spaced-review-list">' + dueSets.map((set) =>
          '<article class="spaced-review-row"><div class="spaced-review-row-copy"><b>' + escapeHTML(set.title) + '</b>' +
          '<span>' + set.spacedStats.due + ' ใบถึงกำหนด · บัตรใหม่ ' + set.spacedStats.newCards +
          ' ใบ · ทั้งชุด ' + set.cards.length + ' ใบ</span></div><button type="button" class="btn btn-primary btn-small" data-action="study-set-start" data-id="' +
          escapeHTML(set.id) + '" data-mode="flashcards">เริ่มทบทวน →</button></article>'
        ).join('') + '</div>'
      : '<div class="spaced-empty"><b>วันนี้ไม่มีบัตรที่ถึงกำหนดแล้ว</b><p>' +
        (upcomingSets.length
          ? 'รอบถัดไป: ' + escapeHTML(upcomingSets[0].title) + ' · ' + escapeHTML(formatSpacedDueDate(upcomingSets[0].spacedStats.nextDueAt))
          : 'สร้างชุด Flashcards เพื่อเริ่มสะสมรอบทบทวน') +
        '</p><button type="button" class="btn btn-outline btn-small" data-action="quizgen-view" data-view="library">กลับไปคลังการเรียน</button></div>';
    const upcomingMarkup = upcomingSets.length
      ? '<div class="spaced-upcoming-list">' + upcomingSets.slice(0, 5).map((set) =>
          '<div class="spaced-upcoming-row"><span>' + escapeHTML(set.title) + '</span><small>' +
          escapeHTML(formatSpacedDueDate(set.spacedStats.nextDueAt)) + '</small></div>'
        ).join('') + '</div>'
      : '<div class="inline-empty">ยังไม่มีบัตรที่ถูกกำหนดรอบทบทวนในอนาคต</div>';

    const recommendationModel = AdvancedAnalytics.buildFlashcardRecommendations({
      attempts: state.attempts,
      questions: state.questions,
      subjects: state.subjects,
      now,
      scheduler: SpacedRepetition,
      limit: 50
    });
    const recommendations = recommendationModel.items;
    const filters = [
      { id: 'all', label: 'ทั้งหมด', count: recommendations.length },
      { id: 'due', label: 'ถึงกำหนด / ใกล้ถึง', count: recommendations.filter((item) => item.signals.dueNow || item.signals.dueSoon).length },
      { id: 'exam', label: 'ผลสอบชี้จุดอ่อน', count: recommendations.filter((item) => item.signals.weakTopic || item.signals.frequentMiss).length },
      { id: 'lapses', label: 'เคยกด Again', count: recommendations.filter((item) => item.signals.lapses).length }
    ];
    const allowedFilters = new Set(filters.map((item) => item.id));
    if (!allowedFilters.has(flashcardRecommendationFilter)) flashcardRecommendationFilter = 'all';
    const filterMatches = (item) => flashcardRecommendationFilter === 'all' ||
      (flashcardRecommendationFilter === 'due' && (item.signals.dueNow || item.signals.dueSoon)) ||
      (flashcardRecommendationFilter === 'exam' && (item.signals.weakTopic || item.signals.frequentMiss)) ||
      (flashcardRecommendationFilter === 'lapses' && item.signals.lapses);
    const filteredRecommendations = recommendations.filter(filterMatches);
    const recommendationFilters = filters.map((filter) =>
      '<button type="button" class="' + (flashcardRecommendationFilter === filter.id ? 'is-active' : '') +
      '" data-action="flashcard-recommendation-filter" data-filter="' + filter.id + '" aria-pressed="' +
      (flashcardRecommendationFilter === filter.id) + '">' + filter.label + ' <span>' + filter.count + '</span></button>'
    ).join('');
    const recommendationBadges = (item) => [
      item.signals.dueNow ? '<span class="recommendation-reason is-due">' + (item.isNew ? 'บัตรใหม่' : 'ถึงกำหนดแล้ว') + '</span>' : '',
      item.signals.dueSoon ? '<span class="recommendation-reason is-upcoming">ถึงกำหนดใน 7 วัน</span>' : '',
      item.signals.weakTopic ? '<span class="recommendation-reason is-exam">หัวข้อคะแนนต่ำ</span>' : '',
      item.signals.frequentMiss ? '<span class="recommendation-reason is-missed">โจทย์ตอบผิดซ้ำ</span>' : '',
      item.signals.lapses ? '<span class="recommendation-reason is-lapse">เคยกด Again</span>' : ''
    ].filter(Boolean).join('');
    const recommendationRows = filteredRecommendations.slice(0, 12).map((item) =>
      '<article class="flashcard-recommendation-row" data-card-id="' + escapeHTML(item.cardId) + '">' +
      '<div class="flashcard-recommendation-main"><div class="flashcard-recommendation-meta"><span>' +
      escapeHTML(item.subject || 'ไม่ระบุรายวิชา') + ' · ' + escapeHTML(item.setTitle) + '</span>' +
      '<span class="recommendation-priority priority-' + (item.priority === 'สูง' ? 'high' : item.priority === 'ปานกลาง' ? 'medium' : 'normal') +
      '">' + item.priority + '</span></div><h4>' + escapeHTML(item.prompt || 'Flashcard') + '</h4>' +
      '<div class="flashcard-recommendation-reasons">' + recommendationBadges(item) + '</div>' +
      '<ul class="flashcard-recommendation-evidence">' + item.reasons.map((reason) =>
        '<li>' + escapeHTML(reason) + '</li>'
      ).join('') + '</ul><small class="flashcard-recommendation-due">' +
      (item.signals.dueNow ? 'ถึงกำหนดแล้ว' : 'รอบทบทวน ' + escapeHTML(formatSpacedDueDate(item.dueAt))) +
      (item.reviewCount ? ' · ทบทวนแล้ว ' + item.reviewCount + ' ครั้ง' : '') + '</small></div>' +
      '<button type="button" class="btn btn-primary btn-small flashcard-recommendation-start" data-action="flashcard-recommendation-start" data-id="' +
      escapeHTML(item.cardId) + '" data-set-id="' + escapeHTML(item.setId) + '">ทบทวนบัตรนี้ →</button></article>'
    ).join('');
    const recommendationsMarkup = '<section class="panel flashcard-recommendation-panel">' +
      '<div class="panel-heading"><div><span class="eyebrow">SMART FLASHCARD RECOMMENDATION</span>' +
      '<h3>คำแนะนำการทบทวนอัจฉริยะ</h3><p>จัดลำดับจากกำหนดทบทวน ประวัติ Again และหลักฐานจากผลสอบ</p></div>' +
      '<span class="count-pill">' + recommendationModel.total + ' ใบ</span></div>' +
      '<div class="flashcard-recommendation-filters" role="group" aria-label="กรองคำแนะนำ">' + recommendationFilters + '</div>' +
      (filteredRecommendations.length
        ? '<div class="flashcard-recommendation-list">' + recommendationRows + '</div>' +
          (filteredRecommendations.length > 12 ? '<p class="analytics-footnote">แสดง 12 รายการแรกจาก ' + filteredRecommendations.length + ' รายการ เรียงตามความสำคัญ</p>' : '')
        : '<div class="flashcard-recommendation-empty"><b>' +
          (recommendationModel.total ? 'ไม่มีคำแนะนำในตัวกรองนี้' : 'ยังไม่มีบัตรที่เข้าเกณฑ์แนะนำ') +
          '</b><p>' + (recommendationModel.total
            ? 'เปลี่ยนตัวกรองเพื่อดูคำแนะนำกลุ่มอื่น'
            : 'ระบบจะแนะนำเมื่อบัตรถึงกำหนด ใกล้ถึงกำหนด เคยกด Again หรือมีผลสอบที่เชื่อมโยงกับหัวข้อ/คำถามของบัตร') +
          '</p></div>') +
      '<p class="analytics-footnote">การเชื่อมผลสอบใช้ชื่อหัวข้อกับชื่อชุด Flashcards ที่ตรงกัน และข้อความโจทย์ที่ตรงกับหน้าบัตรเท่านั้น · ไม่สร้างเนื้อหาบัตรใหม่</p>' +
      '</section>';

    return '<main class="quizgen-library quizgen-spaced-review">' + renderQuizGenTabs('review') +
      '<div class="page-heading"><div><div class="eyebrow">SPACED REPETITION</div><h1>ระบบทบทวนตามกำหนด</h1>' +
      '<p class="muted">จัดช่วงเวลาทบทวนแต่ละบัตรตามระดับความมั่นใจที่คุณเลือก และบันทึกรอบถัดไปให้อัตโนมัติ</p></div></div>' +
      '<div class="spaced-summary-grid">' +
      '<div class="spaced-summary-card is-due"><span>ถึงกำหนดแล้ว</span><strong>' + summary.due + '</strong><small>รวมบัตรใหม่</small></div>' +
      '<div class="spaced-summary-card"><span>บัตรใหม่</span><strong>' + summary.newCards + '</strong><small>ยังไม่เคยทบทวน</small></div>' +
      '<div class="spaced-summary-card"><span>กำหนดไว้ภายหลัง</span><strong>' + summary.scheduled + '</strong><small>รอถึงเวลา</small></div>' +
      '<div class="spaced-summary-card"><span>จำได้ต่อเนื่อง</span><strong>' + summary.mature + '</strong><small>ผ่านการทบทวนอย่างน้อย 3 รอบ</small></div>' +
      '</div>' + recommendationsMarkup +
      '<section class="panel spaced-due-panel"><div class="panel-heading"><div><h3>พร้อมทบทวนวันนี้</h3><p>บัตรใหม่และบัตรที่ถึงกำหนดจะอยู่ในรายการนี้</p></div><span class="count-pill">' + summary.due + ' ใบ</span></div>' +
      (sets.length ? dueMarkup : '<div class="spaced-empty"><b>ยังไม่มีชุด Flashcards</b><p>สร้างชุดบัตรในคลังการเรียนเพื่อเริ่มใช้ระบบทบทวน</p><button type="button" class="btn btn-primary btn-small" data-action="quizgen-view" data-view="library">ไปที่คลังการเรียน</button></div>') +
      '</section>' +
      '<section class="panel spaced-upcoming-panel"><div class="panel-heading"><div><h3>รอบทบทวนถัดไป</h3><p>รายการที่ยังไม่ถึงกำหนด</p></div></div>' + upcomingMarkup + '</section>' +
      '<p class="spaced-method-note">ช่วงทบทวนเริ่มต้น: อีกครั้ง 10 นาที · ยาก 1 วันหรือเพิ่มเล็กน้อย · ดี 1/3 วันและคูณค่าความง่าย · ง่าย 4/6 วันและเว้นช่วงนานขึ้น</p>' +
      '</main>';
  }



  function getExamDraftFeedCards() {
    return Array.from(document.querySelectorAll('.exam-draft-feed-track .exam-draft-item'));
  }

  function syncExamDraftFeedLayout(options = {}) {
    const center = document.querySelector('.exam-draft-center');
    if (!center) return;
    const stage = center.querySelector('.exam-draft-feed-stage');
    const track = center.querySelector('.exam-draft-feed-track');
    const cards = track ? Array.from(track.querySelectorAll('.exam-draft-item')) : [];
    if (!stage || !track || !cards.length) return;

    let activeCard = cards.find((card) => card.dataset.draftId === String(examDraftActiveId || ''));
    if (!activeCard) {
      activeCard = cards[0];
      examDraftActiveId = activeCard.dataset.draftId || '';
      examDraftCenterCollapsed = true;
    }

    const activeIndex = cards.indexOf(activeCard);
    cards.forEach((card, index) => {
      const isActive = card === activeCard;
      const content = card.querySelector('.draft-card-content');
      const summary = card.querySelector('.collapsed-summary');
      const toggle = card.querySelector('[data-action="exam-draft-toggle"]');
      const collapsed = !isActive || examDraftCenterCollapsed;

      card.classList.toggle('is-active', isActive);
      card.classList.toggle('is-previous', index === activeIndex - 1);
      card.classList.toggle('is-next', index === activeIndex + 1);
      card.classList.toggle('is-collapsed', collapsed);
      card.setAttribute('aria-hidden', String(!isActive));
      card.inert = !isActive;

      if (content) {
        content.hidden = collapsed;
        content.inert = collapsed;
        content.setAttribute('aria-hidden', String(collapsed));
      }
      if (summary) summary.setAttribute('aria-hidden', String(!collapsed));
      if (toggle) {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'ขยายข้อสอบฉบับร่าง' : 'ย่อข้อสอบฉบับร่าง');
        toggle.title = collapsed ? 'ขยาย' : 'ย่อ';
      }
    });

    const counter = center.querySelector('.edc-draft-counter');
    if (counter) counter.textContent = 'DRAFT ' + (activeIndex + 1) + ' / ' + cards.length;

    // The stage measures only the active card. The stage and track themselves
    // stay transparent and do not clip the outgoing/incoming card animation.
    const stageHeight = Math.max(1, Math.ceil(
      activeCard.getBoundingClientRect().height || activeCard.scrollHeight || (examDraftCenterCollapsed ? 56 : 70)
    ));
    stage.style.height = stageHeight + 'px';
    track.style.height = stageHeight + 'px';
    track.style.transform = 'none';

    if (options.animate === false) {
      stage.style.transition = 'none';
      window.requestAnimationFrame(() => stage.style.removeProperty('transition'));
    }
  }

  function setExamDraftCardExpanded(draftId, expanded) {
    if (String(draftId || '') !== String(examDraftActiveId || '') || examDraftFeedWheelLocked) return;

    const center = document.querySelector('.exam-draft-center');
    const stage = center?.querySelector('.exam-draft-feed-stage');
    const track = center?.querySelector('.exam-draft-feed-track');
    const card = getExamDraftFeedCards().find((item) => item.dataset.draftId === String(draftId || ''));
    if (!center || !stage || !track || !card || expanded === !examDraftCenterCollapsed) return;

    const startCardHeight = Math.max(1, Math.ceil(card.getBoundingClientRect().height));
    const startStageHeight = Math.max(1, Math.ceil(stage.getBoundingClientRect().height));
    const startTrackHeight = Math.max(1, Math.ceil(track.getBoundingClientRect().height));
    const startPadding = getComputedStyle(card).padding;
    const startRadius = getComputedStyle(card).borderRadius;
    const originalCardTransition = card.style.transition;
    const originalStageTransition = stage.style.transition;
    const originalTrackTransition = track.style.transition;
    const originalContentStyle = card.querySelector('.draft-card-content')?.getAttribute('style') ?? null;
    const originalSummaryStyle = card.querySelector('.collapsed-summary')?.getAttribute('style') ?? null;
    const content = card.querySelector('.draft-card-content');
    const summary = card.querySelector('.collapsed-summary');
    const prefersReducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const restoreTransition = (element, value) => {
      if (value) element.style.transition = value;
      else element.style.removeProperty('transition');
    };
    const restoreInlineStyle = (element, value) => {
      if (!element) return;
      if (value === null) element.removeAttribute('style');
      else element.setAttribute('style', value);
    };

    const cleanupOverlays = () => {
      restoreInlineStyle(content, originalContentStyle);
      restoreInlineStyle(summary, originalSummaryStyle);
    };

    // Read the compact/expanded target layout using the same card element.
    // The summary is temporarily anchored to the card's lower edge as an
    // overlay, so it stays in place while the expanded content folds into it.
    card.style.transition = 'none';
    stage.style.transition = 'none';
    track.style.transition = 'none';
    examDraftCenterCollapsed = !expanded;
    syncExamDraftFeedLayout();

    if (summary) {
      summary.style.display = 'flex';
      summary.style.position = 'absolute';
      summary.style.left = '0';
      summary.style.right = '0';
      summary.style.bottom = '0';
      summary.style.zIndex = '3';
      summary.style.pointerEvents = 'none';
      summary.style.opacity = expanded ? '1' : '0';
    }
    if (content && !expanded) {
      // Keep the outgoing expanded information visible as a non-interactive
      // overlay until its opacity animation finishes; it no longer affects
      // the compact target's measured height.
      content.hidden = false;
      content.inert = true;
      content.setAttribute('aria-hidden', 'true');
      content.style.position = 'absolute';
      content.style.inset = '0';
      content.style.zIndex = '2';
      content.style.overflow = 'hidden';
      content.style.pointerEvents = 'none';
      content.style.opacity = '1';
    } else if (content) {
      content.style.opacity = '0';
    }

    const targetCardHeight = Math.max(1, Math.ceil(card.getBoundingClientRect().height));
    const targetStageHeight = Math.max(1, Math.ceil(stage.getBoundingClientRect().height));
    const targetTrackHeight = Math.max(1, Math.ceil(track.getBoundingClientRect().height));
    const targetPadding = getComputedStyle(card).padding;
    const targetRadius = getComputedStyle(card).borderRadius;

    // Reset to the starting geometry before playing. Since the parent is
    // bottom-fixed, animating the card and stage heights together keeps the
    // lower edge stationary in both directions.
    card.style.height = startCardHeight + 'px';
    stage.style.height = startStageHeight + 'px';
    track.style.height = startTrackHeight + 'px';
    void card.offsetHeight;
    void stage.offsetHeight;
    restoreTransition(card, originalCardTransition);
    restoreTransition(stage, originalStageTransition);
    restoreTransition(track, originalTrackTransition);

    const finishMorph = () => {
      card.style.removeProperty('height');
      cleanupOverlays();
      stage.style.transition = 'none';
      track.style.transition = 'none';
      stage.style.height = targetStageHeight + 'px';
      track.style.height = targetTrackHeight + 'px';
      syncExamDraftFeedLayout();
      window.requestAnimationFrame(() => {
        restoreTransition(stage, originalStageTransition);
        restoreTransition(track, originalTrackTransition);
      });
      clearTimeout(examDraftFeedUnlockTimer);
      examDraftFeedUnlockTimer = null;
      examDraftFeedWheelLocked = false;
    };

    if (prefersReducedMotion || typeof card.animate !== 'function') {
      finishMorph();
      return;
    }

    examDraftFeedWheelLocked = true;
    clearTimeout(examDraftFeedUnlockTimer);
    const duration = 460;
    const easing = 'cubic-bezier(.22,.72,.24,1)';
    const startKeyframe = {
      height: startCardHeight + 'px',
      padding: startPadding,
      borderRadius: startRadius
    };
    const targetKeyframe = {
      height: targetCardHeight + 'px',
      padding: targetPadding,
      borderRadius: targetRadius
    };
    const cardAnimation = card.animate([startKeyframe, targetKeyframe], { duration, easing, fill: 'both' });
    const stageAnimation = stage.animate(
      [{ height: startStageHeight + 'px' }, { height: targetStageHeight + 'px' }],
      { duration, easing, fill: 'both' }
    );
    const trackAnimation = track.animate(
      [{ height: startTrackHeight + 'px' }, { height: targetTrackHeight + 'px' }],
      { duration, easing, fill: 'both' }
    );
    const contentAnimation = content
      ? content.animate(
          expanded ? [{ opacity: 0.15 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
          { duration: expanded ? 320 : 250, easing: 'ease-out', fill: 'both' }
        )
      : null;
    const summaryAnimation = summary
      ? summary.animate(
          expanded ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }],
          { duration: 250, easing: 'ease-out', fill: 'both' }
        )
      : null;
    let finished = false;
    const completeMorph = () => {
      if (finished) return;
      finished = true;
      cardAnimation.cancel();
      stageAnimation.cancel();
      trackAnimation.cancel();
      contentAnimation?.cancel();
      summaryAnimation?.cancel();
      finishMorph();
    };

    cardAnimation.onfinish = completeMorph;
    examDraftFeedUnlockTimer = window.setTimeout(completeMorph, duration + 120);
  }
  function moveExamDraftFeed(direction) {
    if (examDraftFeedWheelLocked) return false;
    const cards = getExamDraftFeedCards();
    if (cards.length < 2) return false;

    const currentIndex = cards.findIndex((card) => card.dataset.draftId === String(examDraftActiveId || ''));
    const nextIndex = Math.max(0, Math.min(cards.length - 1, (currentIndex < 0 ? 0 : currentIndex) + direction));
    if (nextIndex === currentIndex) return false;

    const currentCard = currentIndex >= 0 ? cards[currentIndex] : null;
    const nextCard = cards[nextIndex];
    if (!currentCard || !nextCard) return false;

    examDraftFeedWheelLocked = true;
    clearTimeout(examDraftFeedUnlockTimer);
    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const wasCollapsed = examDraftCenterCollapsed;
    const transitionMs = 500;
    const leaveClass = direction > 0 ? 'is-sliding-out-up' : 'is-sliding-out-down';
    const enterClass = direction > 0 ? 'is-sliding-in-from-bottom' : 'is-sliding-in-from-top';

    const unlockFeed = () => {
      examDraftFeedUnlockTimer = window.setTimeout(() => {
        examDraftFeedWheelLocked = false;
        examDraftFeedUnlockTimer = null;
      }, 60);
    };

    const finishMove = () => {
      currentCard.classList.remove('is-sliding-out', 'is-sliding-out-up', 'is-sliding-out-down', 'is-sliding-out-now');
      nextCard.classList.remove('is-sliding-in', 'is-sliding-in-from-bottom', 'is-sliding-in-from-top', 'is-sliding-in-now');
      examDraftActiveId = nextCard.dataset.draftId || '';
      // Preserve the current view mode. When expanded, the incoming card is
      // expanded before it enters, so both complete Draft blocks slide past.
      examDraftCenterCollapsed = wasCollapsed;
      syncExamDraftFeedLayout();
      unlockFeed();
    };

    // Prepare the incoming card in the same collapsed/expanded state as the
    // current card while keeping it inert until the transition has completed.
    if (!wasCollapsed) {
      nextCard.classList.remove('is-collapsed');
      const nextContent = nextCard.querySelector('.draft-card-content');
      const nextSummary = nextCard.querySelector('.collapsed-summary');
      const nextToggle = nextCard.querySelector('[data-action="exam-draft-toggle"]');
      if (nextContent) {
        nextContent.hidden = false;
        nextContent.inert = true;
        nextContent.setAttribute('aria-hidden', 'true');
      }
      if (nextSummary) nextSummary.setAttribute('aria-hidden', 'true');
      if (nextToggle) {
        nextToggle.setAttribute('aria-expanded', 'true');
        nextToggle.setAttribute('aria-label', 'ย่อข้อสอบฉบับร่าง');
        nextToggle.title = 'ย่อ';
      }
    }

    // Start with the current card centered and the adjacent card just outside
    // the slot. Both full cards travel together in the same scroll step.
    currentCard.classList.add('is-sliding-out', leaveClass);
    nextCard.classList.add('is-sliding-in', enterClass);
    void currentCard.offsetWidth;
    void nextCard.offsetWidth;

    if (reducedMotion) {
      finishMove();
      return true;
    }

    window.requestAnimationFrame(() => {
      currentCard.classList.add('is-sliding-out-now');
      nextCard.classList.add('is-sliding-in-now');
      examDraftFeedUnlockTimer = window.setTimeout(finishMove, transitionMs);
    });
    return true;
  }
  function handleExamDraftFeedWheel(event) {
    const stage = event.target?.closest?.('.exam-draft-feed-stage');
    if (!stage || Math.abs(event.deltaY) < 12) return;
    if (event.target?.closest?.('button, a, input, select, textarea, [contenteditable="true"]')) return;
    const direction = event.deltaY > 0 ? 1 : -1;
    const cards = getExamDraftFeedCards();
    const currentIndex = cards.findIndex((card) => card.dataset.draftId === String(examDraftActiveId || ''));
    const canMove = currentIndex + direction >= 0 && currentIndex + direction < cards.length;
    if (!canMove) return;
    event.preventDefault();
    if (examDraftFeedWheelLocked) return;
    moveExamDraftFeed(direction);
  }

  function truncateExamDraftDisplayTitle(value, maxLength = 12) {
    const fullTitle = String(value || '').trim();
    if (!fullTitle) return 'ข้อสอบฉบับร่าง';

    let characters;
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      const segmenter = new Intl.Segmenter('th', { granularity: 'grapheme' });
      characters = Array.from(segmenter.segment(fullTitle), (part) => part.segment);
    } else {
      // Fallback keeps combining marks attached to their preceding character.
      characters = fullTitle.match(/\P{M}\p{M}*|\p{M}+/gu) || Array.from(fullTitle);
    }
    if (characters.length <= maxLength) return fullTitle;
    return characters.slice(0, maxLength).join('').trimEnd() + '...';
  }

  function renderExamDraftCenter() {
    const drafts = getExamDraftSyncRecords();
    if (!drafts.length) {
      examDraftActiveId = '';
      examDraftCenterCollapsed = true;
      return '';
    }
    if (!drafts.some((record) => String(record.id) === String(examDraftActiveId || ''))) {
      examDraftActiveId = String(drafts[0].id);
      examDraftCenterCollapsed = true;
    }

    const currentDraftIndex = Math.max(0, drafts.findIndex((record) => String(record.id) === String(examDraftActiveId || '')));
    const draftItems = drafts.map((record) => {
      const draft = record.draft;
      const total = draft.questions.length;
      const answered = (Array.isArray(draft.answerStatus) ? draft.answerStatus : []).filter(Boolean).length;
      const progress = total ? Math.round((answered / total) * 100) : 0;
      const savedAt = Number(record.updatedAt || draft.savedAt || record.createdAt) || 0;
      const savedLabel = savedAt
        ? new Date(savedAt).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        : 'ยังไม่มีข้อมูลเวลาบันทึก';
      const modeLabel = draft.mode === 'timed' ? 'Timed Exam' : 'Practice Mode';
      const timeLabel = draft.mode === 'timed'
        ? (Number(draft.deadlineAt) <= Date.now() ? 'หมดเวลาแล้ว' : formatExamTime(Math.max(0, Math.ceil((Number(draft.deadlineAt) - Date.now()) / 1000))))
        : formatExamTime(Math.floor(Math.max(0, Number(draft.practiceElapsedMs) || 0) / 1000));
      const draftSubject = draft.subjectId ? subjectName(draft.subjectId) : '';
      const subjectLabel = draftSubject && draftSubject !== 'ไม่ระบุรายวิชา' ? draftSubject : 'ไม่ระบุรายวิชา';
      const title = draft.title || 'ข้อสอบฉบับร่าง';
      const id = escapeHTML(record.id);
      const artId = 'edc-' + String(record.id).replace(/[^a-zA-Z0-9_-]/g, '');
      const titleFullSafe = escapeHTML(title);
      const titleSafe = escapeHTML(truncateExamDraftDisplayTitle(title, 12));
      const subjectSafe = escapeHTML(subjectLabel);
      const modeIcon = draft.mode === 'timed'
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2.5"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="8" r="2.5"/><path d="M2.8 19c.4-3.2 2.2-5 5.2-5s4.8 1.8 5.2 5M14 14.4c3.9-.6 6.5 1.1 6.9 4.6"/></svg>';
      const savedIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17M8 13h3M8 16.5h2"/></svg>';
      const progressIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5h16M6.5 16V10M12 16V5M17.5 16v-8"/></svg>';
      const timeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/></svg>';
      const docIcon = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M18 10.5h19l11 11v17"/><path d="M37 10.5v12h11"/><path d="M24 31h13M24 39h9"/><path d="M18 10.5v39a4 4 0 0 0 4 4h10"/><circle cx="43.5" cy="45" r="10.5"/><path d="M43.5 39v6.5l4.2 2.5"/></svg>';
      const illustration = '<svg viewBox="0 0 420 250" role="presentation" aria-hidden="true">' +
        '<defs><linearGradient id="' + artId + '-orbit" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--edc-art-blue)"/><stop offset=".48" stop-color="var(--edc-art-purple)"/><stop offset="1" stop-color="var(--edc-art-blue)"/></linearGradient>' +
        '<linearGradient id="' + artId + '-paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--edc-art-paper)"/><stop offset="1" stop-color="var(--edc-art-paper-end)"/></linearGradient>' +
        '<linearGradient id="' + artId + '-clock" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--edc-art-clock)"/><stop offset="1" stop-color="var(--edc-art-clock-end)"/></linearGradient>' +
        '<filter id="' + artId + '-shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="8"/></filter></defs>' +
        '<ellipse cx="215" cy="128" rx="170" ry="61" transform="rotate(-13 215 128)" fill="none" stroke="url(#' + artId + '-orbit)" stroke-width="3.2" opacity=".78"/>' +
        '<ellipse cx="215" cy="128" rx="130" ry="82" transform="rotate(19 215 128)" fill="none" stroke="var(--edc-art-line)" stroke-width="1.5" opacity=".75"/>' +
        '<ellipse cx="215" cy="128" rx="174" ry="61" transform="rotate(-13 215 128)" fill="none" stroke="var(--edc-art-glow)" stroke-width="12" opacity=".16" filter="url(#' + artId + '-shadow)"/>' +
        '<path d="M80 116l4 10 10 4-10 4-4 10-4-10-10-4 10-4zM328 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="var(--edc-art-star)"/>' +
        '<circle cx="57" cy="72" r="2.5" fill="var(--edc-art-star)"/><circle cx="360" cy="175" r="2" fill="var(--edc-art-star)"/>' +
        '<g transform="translate(150 25) rotate(8 75 85)"><rect x="8" y="10" width="148" height="178" rx="18" fill="var(--edc-art-glow)" opacity=".28" filter="url(#' + artId + '-shadow)"/>' +
        '<rect x="10" y="5" width="148" height="178" rx="17" fill="url(#' + artId + '-paper)" stroke="var(--edc-art-paper-border)" stroke-width="1.5"/>' +
        '<rect x="31" y="34" width="16" height="16" rx="5" fill="var(--edc-art-check-bg)"/><path d="m35 42 4 4 7-9" fill="none" stroke="var(--edc-art-check)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="57" y="36" width="73" height="7" rx="3.5" fill="var(--edc-art-paper-line)"/><rect x="57" y="49" width="53" height="5" rx="2.5" fill="var(--edc-art-paper-line)" opacity=".65"/>' +
        '<rect x="31" y="75" width="16" height="16" rx="5" fill="var(--edc-art-check-bg)"/><path d="m35 83 4 4 7-9" fill="none" stroke="var(--edc-art-check)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="57" y="77" width="78" height="7" rx="3.5" fill="var(--edc-art-paper-line)"/><rect x="57" y="90" width="48" height="5" rx="2.5" fill="var(--edc-art-paper-line)" opacity=".65"/>' +
        '<rect x="31" y="116" width="16" height="16" rx="5" fill="var(--edc-art-check-bg)"/><path d="m35 124 4 4 7-9" fill="none" stroke="var(--edc-art-check)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="57" y="118" width="68" height="7" rx="3.5" fill="var(--edc-art-paper-line)"/><rect x="57" y="131" width="58" height="5" rx="2.5" fill="var(--edc-art-paper-line)" opacity=".65"/></g>' +
        '<g transform="translate(267 123)"><circle cx="47" cy="47" r="47" fill="var(--edc-art-glow)" opacity=".34" filter="url(#' + artId + '-shadow)"/>' +
        '<circle cx="47" cy="47" r="43" fill="url(#' + artId + '-clock)" stroke="var(--edc-art-clock-border)" stroke-width="3"/>' +
        '<circle cx="47" cy="47" r="33" fill="none" stroke="var(--edc-art-clock-inner)" stroke-width="1.2" opacity=".55"/><path d="M47 25v23l17 9" fill="none" stroke="var(--edc-art-clock-hand)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';

      return '<article class="exam-draft-item draft-card is-collapsed" data-draft-id="' + id + '">' +
        '<div class="card-aura aura-one" aria-hidden="true"></div><div class="card-aura aura-two" aria-hidden="true"></div>' +
        '<button class="minimize-toggle" type="button" data-action="exam-draft-toggle" data-draft-id="' + id + '" aria-expanded="false" aria-label="ขยายข้อสอบฉบับร่าง" title="ขยาย">' +
        '<svg class="minimize-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg><svg class="expand-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>' +
        '<div class="collapsed-summary" aria-hidden="true"><div class="collapsed-draft-icon">' + docIcon + '</div>' +
        '<div class="collapsed-copy"><span class="collapsed-eyebrow">EXAM DRAFT CENTER</span><strong title="' + titleFullSafe + '">' + titleSafe + ' <span>·</span> ' + subjectSafe + '</strong></div></div>' +
        '<div class="draft-card-content" hidden aria-hidden="true" inert>' +
        '<div class="draft-card-main">' +
        '<div class="hero-row"><div class="hero-copy"><div class="hero-heading-row"><div class="draft-icon">' + docIcon +
        '</div><div class="heading-divider" aria-hidden="true"></div><div class="heading-copy"><div class="eyebrow">EXAM DRAFT CENTER</div>' +
        '<h1 title="' + titleFullSafe + '">' + titleSafe + '</h1><p class="exam-subtitle">' + subjectSafe + ' <span class="subtitle-separator">·</span> บันทึกไว้แล้ว กลับมาทำต่อได้ทุกเมื่อ</p>' +
        '<div class="exam-tags"><span class="tag">' + modeIcon + escapeHTML(modeLabel) + '</span>' +
        '<span class="tag"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v13H4zM8 9h8M8 13h5"/></svg>' + total + ' Questions</span></div></div></div></div>' +
        '<div class="hero-illustration" aria-hidden="true">' + illustration + '</div></div>' +
        '<div class="meta-panel" aria-label="รายละเอียดฉบับร่าง">' +
        '<div class="meta-item"><div class="meta-icon">' + savedIcon + '</div><div class="meta-copy"><span class="meta-label">บันทึกล่าสุด</span><strong>' + escapeHTML(savedLabel) + '</strong></div></div>' +
        '<div class="meta-item"><div class="meta-icon">' + progressIcon + '</div><div class="meta-copy"><span class="meta-label">ความคืบหน้า</span><strong>' + answered + ' <small>/ ' + total + ' ข้อ</small></strong>' +
        '<div class="mini-progress" role="progressbar" aria-label="ความคืบหน้าข้อสอบ" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + progress + '"><span style="width:' + progress + '%"></span></div></div></div>' +
        '<div class="meta-item"><div class="meta-icon">' + timeIcon + '</div><div class="meta-copy"><span class="meta-label">' + (draft.mode === 'timed' ? 'เวลาสอบที่เหลือ' : 'เวลาที่ใช้') + '</span><strong class="time-value">' + escapeHTML(timeLabel) + '</strong></div></div></div>' +
        '</div><div class="action-row"><button class="btn edc-btn-primary" type="button" data-action="exam-session-resume" data-draft-id="' + id + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h11l3 3v12H5z"/><path d="M8 4.5v6h8v-6M8.5 19.5v-6h7v6"/></svg><span>ทำข้อสอบต่อ</span>' +
        '<svg class="arrow-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 5l7 7-7 7"/></svg></button>' +
        '<button class="btn edc-btn-secondary" type="button" data-action="exam-draft-discard" data-draft-id="' + id + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg><span>ลบร่าง</span></button></div>' +
        '</div></article>';
    }).join('');

    return '<aside class="exam-draft-center exam-draft-floating" aria-label="Exam Draft Center">' +
      '<div class="edc-draft-counter" aria-live="polite" aria-atomic="true">DRAFT ' + (currentDraftIndex + 1) + ' / ' + drafts.length + '</div>' +
      '<div class="exam-draft-feed-stage" role="region" tabindex="0" aria-label="Exam Draft Center">' +
      '<div class="exam-draft-feed-track">' + draftItems + '</div></div></aside>';
  }
  function renderNewQuizGen() {
    const sets = getStudySets();
    const exams = getExamSets();
    const draftPanel = renderExamDraftCenter();
    const query = String(quizGenSearch || '').trim().toLocaleLowerCase();
    const visibleSets = sets.filter((set) => {
      const subject = set.subjectId ? subjectName(set.subjectId) : '';
      const text = [set.title, subject, ...set.cards.map((card) => card.prompt + ' ' + card.explanation)].join(' ').toLocaleLowerCase();
      return !query || text.includes(query);
    });
    const visibleExams = exams.filter((set) => {
      const subject = set.subjectId ? subjectName(set.subjectId) : '';
      const text = [set.title, subject, ...set.questions.map((question) => [question.prompt, question.explanation, ...(question.options || [])].join(' '))].join(' ').toLocaleLowerCase();
      return !query || text.includes(query);
    });
    const showFlashcards = quizGenFilter === 'all' || quizGenFilter === 'flashcards';
    const showExams = quizGenFilter === 'all' || quizGenFilter === 'exams';
    const flashcardCards = visibleSets.map((set) => {
      const subject = set.subjectId ? subjectName(set.subjectId) : 'ไม่ระบุรายวิชา';
      const searchText = [set.title, subject, ...set.cards.map((card) => card.prompt + ' ' + card.explanation)].join(' ').toLocaleLowerCase();
      const menuOpen = quizGenCardMenu?.kind === 'flashcards' && quizGenCardMenu.id === set.id;
      const menu = menuOpen ? '<div class="quizgen-card-menu"><button type="button" data-action="quizgen-card-edit" data-kind="flashcards" data-id="' + escapeHTML(set.id) + '"><span>✎</span> แก้ไขชุด</button><button type="button" class="is-danger" data-action="quizgen-card-delete" data-kind="flashcards" data-id="' + escapeHTML(set.id) + '"><span>⌫</span> ลบชุด</button></div>' : '';
      return '<article class="quizgen-set-card quizgen-flashcard-card" data-kind="flashcards" data-search="' + escapeHTML(searchText) + '">' +
        '<div class="quizgen-card-art quizgen-art-flashcards"><span>▤</span><small>FLASHCARDS</small></div>' +
        '<div class="quizgen-card-body"><div class="quizgen-card-meta"><span>' + escapeHTML(subject) + '</span><span class="quizgen-card-count">' + set.cards.length + ' cards</span></div>' +
        '<h3>' + escapeHTML(set.title) + '</h3>' +
        '<div class="quizgen-card-footer"><button type="button" class="btn btn-primary btn-small quizgen-continue-button" data-action="study-set-start" data-id="' + escapeHTML(set.id) + '" data-mode="flashcards">Continue <span>→</span></button>' +
        '<div class="quizgen-card-menu-wrap"><button type="button" class="icon-button quizgen-more-button" data-action="quizgen-card-menu" data-kind="flashcards" data-id="' + escapeHTML(set.id) + '" aria-label="เพิ่มเติม" aria-expanded="' + (menuOpen ? 'true' : 'false') + '">⋯</button>' + menu + '</div></div></div></article>';
    }).join('');
    const examCards = visibleExams.map((set) => {
      const counts = { MCQ: 0, TRUE_FALSE: 0, MATCHING: 0, SHORT_ANSWER: 0 };
      set.questions.forEach((question) => {
        const meta = getExamQuestionMeta(question);
        if (meta) counts[meta.type] = (counts[meta.type] || 0) + 1;
      });
      const labels = Object.keys(counts).filter((type) => counts[type]).map((type) =>
        '<span class="exam-type-pill type-' + type.toLowerCase() + '">' + escapeHTML(EXAM_TYPE_LABELS[type]) + ' ' + counts[type] + '</span>'
      ).join('');
      const subject = set.subjectId ? subjectName(set.subjectId) : 'ไม่ระบุรายวิชา';
      const searchText = [set.title, subject, ...set.questions.map((question) => [question.prompt, question.explanation, ...(question.options || [])].join(' '))].join(' ').toLocaleLowerCase();
      const menuOpen = quizGenCardMenu?.kind === 'exams' && quizGenCardMenu.id === set.id;
      const menu = menuOpen ? '<div class="quizgen-card-menu"><button type="button" data-action="quizgen-card-edit" data-kind="exams" data-id="' + escapeHTML(set.id) + '"><span>✎</span> แก้ไขชุดข้อสอบ</button><button type="button" class="is-danger" data-action="quizgen-card-delete" data-kind="exams" data-id="' + escapeHTML(set.id) + '"><span>⌫</span> ลบชุดข้อสอบ</button></div>' : '';
      return '<article class="quizgen-set-card quizgen-exam-card" data-kind="exams" data-search="' + escapeHTML(searchText) + '">' +
        '<div class="quizgen-card-art quizgen-art-exam"><span>✎</span><small>EXAM SET</small></div>' +
        '<div class="quizgen-card-body"><div class="quizgen-card-meta"><span>' + escapeHTML(subject) + '</span><span>' + set.questions.length + ' questions</span></div>' +
        '<h3>' + escapeHTML(set.title) + '</h3><div class="quizgen-exam-types">' + labels + '</div>' +
        '<div class="quizgen-card-footer"><button type="button" class="btn btn-primary btn-small quizgen-continue-button" data-action="exam-set-continue" data-id="' + escapeHTML(set.id) + '">Continue <span>→</span></button>' +
        '<div class="quizgen-card-menu-wrap"><button type="button" class="icon-button quizgen-more-button" data-action="quizgen-card-menu" data-kind="exams" data-id="' + escapeHTML(set.id) + '" aria-label="เพิ่มเติม" aria-expanded="' + (menuOpen ? 'true' : 'false') + '">⋯</button>' + menu + '</div></div></div></article>';
    }).join('');
    const displayedCount = (showFlashcards ? visibleSets.length : 0) + (showExams ? visibleExams.length : 0);
    const emptySearch = query && !displayedCount
      ? '<div class="quizgen-empty quizgen-search-empty"><div class="quizgen-empty-icon">⌕</div><h3>ไม่พบชุดการเรียน</h3><p>ลองเปลี่ยนคำค้นหา หรือสร้างชุดใหม่ด้วยปุ่ม +</p></div>'
      : '<div class="quizgen-empty quizgen-search-empty" hidden><div class="quizgen-empty-icon">⌕</div><h3>ไม่พบชุดการเรียน</h3><p>ลองเปลี่ยนคำค้นหา หรือสร้างชุดใหม่ด้วยปุ่ม +</p></div>';
    const emptyLibrary = !sets.length && !exams.length
      ? '<div class="quizgen-empty"><div class="quizgen-empty-icon">✦</div><h3>เริ่มจัดคลังการเรียนของคุณ</h3><p>สร้าง Flashcards สำหรับทบทวน หรือสร้างชุดข้อสอบสำหรับฝึกทำแบบทดสอบ</p><button type="button" class="btn btn-primary" data-action="quizgen-create-toggle">＋ สร้างชุดแรก</button></div>'
      : '';
    const createMenu = quizGenCreateMenuOpen
      ? '<div class="quizgen-create-menu"><button type="button" data-action="quizgen-create-flashcards"><span class="quizgen-menu-icon menu-flashcards">▤</span><span><b>สร้าง Flashcards</b><small>บัตรคำศัพท์และคำอธิบาย</small></span><i>→</i></button>' +
        '<button type="button" data-action="quizgen-create-exam"><span class="quizgen-menu-icon menu-exam">✎</span><span><b>สร้างชุดข้อสอบ</b><small>ปรนัย ถูก/ผิด จับคู่ และเติมคำ</small></span><i>→</i></button></div>'
      : '';
    const createModal = quizGenCreateType
      ? '<div class="quizgen-modal-backdrop" data-quizgen-modal-backdrop><div class="quizgen-create-modal" role="dialog" aria-modal="true" aria-label="สร้างชุดการเรียน">' +
        '<div class="quizgen-modal-head"><div><span class="quizgen-modal-kicker">' + (quizGenCreateType === 'flashcards' ? 'NEW STUDY SET' : 'NEW EXAM SET') +
        '</span><h2>' + (quizGenCreateType === 'flashcards' ? 'สร้าง Flashcards' : 'สร้างชุดข้อสอบ') + '</h2></div>' +
        '<button type="button" class="quizgen-modal-close" data-action="quizgen-create-close" aria-label="ปิดหน้าต่าง">×</button></div>' +
        (quizGenCreateType === 'flashcards' ? renderStudySetBuilder() : renderExamSetBuilder()) + '</div></div>'
      : '';
    const examLaunchSet = quizGenExamLaunchId ? exams.find((set) => set.id === quizGenExamLaunchId) : null;
    const examLaunchModal = examLaunchSet
      ? '<div class="quizgen-modal-backdrop quizgen-launch-backdrop" data-exam-launch-backdrop><section class="quizgen-launch-modal" role="dialog" aria-modal="true" aria-labelledby="examLaunchTitle">' +
        '<div class="quizgen-launch-head"><div><span class="quizgen-modal-kicker">READY TO CONTINUE</span><h2 id="examLaunchTitle">' + escapeHTML(examLaunchSet.title) + '</h2><p>' + examLaunchSet.questions.length + ' ข้อสอบ · เลือกรูปแบบการทำข้อสอบ</p></div><button class="quizgen-modal-close" type="button" data-action="exam-launch-close" aria-label="ปิด">×</button></div>' +
        '<div class="quizgen-launch-options"><button type="button" class="quizgen-launch-option" data-action="exam-launch-practice" data-id="' + escapeHTML(examLaunchSet.id) + '"><span class="quizgen-launch-option-icon launch-practice">' + sidebarSymbol('quizgen') + '</span><span><b>โหมดฝึก</b><small>ตอบทีละข้อและดูเฉลยได้ทันทีหลังตอบ</small></span><i>→</i></button>' +
        '<div class="quizgen-launch-option timed-option"><span class="quizgen-launch-option-icon launch-timed">◷</span><span class="quizgen-launch-time-copy"><b>สอบจับเวลา</b><small>ทำข้อสอบทั้งหมดก่อนดูคะแนนและเฉลย</small></span><select class="quizgen-launch-duration-select" id="quizgenExamDuration" aria-label="เวลาสอบ"><option value="5" ' + (quizGenExamDuration === 5 ? 'selected' : '') + '>5 นาที</option><option value="10" ' + (quizGenExamDuration === 10 ? 'selected' : '') + '>10 นาที</option><option value="15" ' + (quizGenExamDuration === 15 ? 'selected' : '') + '>15 นาที</option><option value="20" ' + (quizGenExamDuration === 20 ? 'selected' : '') + '>20 นาที</option><option value="30" ' + (quizGenExamDuration === 30 ? 'selected' : '') + '>30 นาที</option><option value="45" ' + (quizGenExamDuration === 45 ? 'selected' : '') + '>45 นาที</option><option value="60" ' + (quizGenExamDuration === 60 ? 'selected' : '') + '>60 นาที</option><option value="custom" ' + (quizGenExamDurationCustom ? 'selected' : '') + '>กำหนดเอง</option></select>' + (quizGenExamDurationCustom ? '<label class="quizgen-launch-custom-duration"><span>กำหนดเวลา (1–180 นาที)</span><input id="quizgenExamCustomMinutes" type="number" min="1" max="180" step="1" value="' + escapeHTML(String(quizGenExamCustomMinutes)) + '" inputmode="numeric" placeholder="เช่น 75"></label>' : '') + '<button type="button" class="btn btn-primary btn-small" data-action="exam-launch-timed" data-id="' + escapeHTML(examLaunchSet.id) + '">เริ่มสอบ →</button></div></div>' +
        '<p class="quizgen-launch-footnote">โหมดสอบจะยังไม่แสดงเฉลยจนกว่าจะส่งข้อสอบหรือหมดเวลา</p></section></div>'
      : '';
    const filterButton = (key, label) => '<button type="button" class="quizgen-filter-button ' + (quizGenFilter === key ? 'is-active' : '') + '" data-action="quizgen-filter" data-filter="' + key + '">' + label + '</button>';
    const flashcardSection = showFlashcards && (visibleSets.length || !query)
      ? '<section class="quizgen-library-section"><div class="quizgen-section-heading"><div><span class="quizgen-section-kicker">REVIEW & REMEMBER</span><h2>Flashcards</h2><p>ชุดบัตรที่สร้างไว้สำหรับทบทวนเนื้อหา</p></div><span class="quizgen-section-count">' + visibleSets.length + ' ชุด</span></div>' +
        (visibleSets.length ? '<div class="quizgen-library-grid">' + flashcardCards + '</div>' : '<div class="quizgen-section-empty"><span>▤</span><div><b>ยังไม่มี Flashcards</b><small>กด + สร้าง เพื่อเพิ่มชุดบัตรแรก</small></div></div>') + '</section>'
      : '';
    const examSection = showExams && (visibleExams.length || !query)
      ? '<section class="quizgen-library-section"><div class="quizgen-section-heading"><div><span class="quizgen-section-kicker">PRACTICE & ASSESS</span><h2>ชุดข้อสอบ</h2><p>ข้อสอบที่กำหนดรูปแบบและเฉลยไว้แล้ว</p></div><span class="quizgen-section-count">' + visibleExams.length + ' ชุด</span></div>' +
        (visibleExams.length ? '<div class="quizgen-library-grid">' + examCards + '</div>' : '<div class="quizgen-section-empty"><span>✎</span><div><b>ยังไม่มีชุดข้อสอบ</b><small>กด + สร้าง เพื่อเพิ่มชุดข้อสอบแรก</small></div></div>') + '</section>'
      : '';
    return '<main class="quizgen-library">' + renderQuizGenTabs('library') + draftPanel + '<header class="quizgen-library-hero"><div><span class="quizgen-library-kicker">YOUR PERSONAL STUDY SPACE</span><h1>คลังการเรียนของฉัน</h1><p>รวมทุกชุด Flashcards และข้อสอบไว้ในที่เดียว พร้อมกลับไปเรียนต่อได้ทันที</p>' +
      '<div class="quizgen-library-stats"><span><b>' + sets.length + '</b> Flashcards</span><i></i><span><b>' + exams.length + '</b> ชุดข้อสอบ</span><i></i><span><b>' + (sets.reduce((sum,set)=>sum+set.cards.length,0) + exams.reduce((sum,set)=>sum+set.questions.length,0)) + '</b> รายการเรียน</span></div></div>' +
      '<div class="quizgen-create-wrap"><button type="button" class="quizgen-create-button" data-action="quizgen-create-toggle"><span>＋</span> สร้าง</button>' + createMenu + '</div></header>' +
      '<section class="quizgen-library-toolbar"><label class="quizgen-search"><span>⌕</span><input type="search" id="quizgenSearch" value="' + escapeHTML(quizGenSearch) + '" placeholder="ค้นหาชื่อชุด วิชา หรือเนื้อหา..." autocomplete="off"></label><div class="quizgen-filters">' +
      filterButton('all','ทั้งหมด') + filterButton('flashcards','Flashcards') + filterButton('exams','ข้อสอบ') + '</div></section>' +
      emptyLibrary + emptySearch + flashcardSection + examSection + '</main>' + createModal + examLaunchModal;
  }
    function startStudyMode(setId, mode, options = {}) {
    stopStudyAutoPlay(activeStudySession);
    const set = getStudySets().find((item) => item.id === setId);
    if (!set || !set.cards.length) { toast('ไม่พบชุดการเรียนนี้'); return; }
    const allSetCards = [...set.cards];
    const selectedCardIds = Array.isArray(options.cardIds) ? new Set(options.cardIds.map(String)) : null;
    const cards = selectedCardIds
      ? allSetCards.filter((card) => selectedCardIds.has(String(card.id)))
      : allSetCards;
    if (!cards.length) { toast('ไม่พบบัตรที่เลือกในชุดนี้'); return; }
    if (mode === 'flashcards') {
      const now = Date.now();
      const stats = SpacedRepetition.getStats(allSetCards, now);
      const includeAll = Boolean(options.includeAll);
      const reviewCards = includeAll
        ? SpacedRepetition.sortCards(cards, now)
        : SpacedRepetition.sortCards(cards.filter((card) => SpacedRepetition.isDue(card.options, now)), now);
      if (!reviewCards.length) {
        activeStudySession = {
          setId, title: set.title, subjectId: set.subjectId,
          mode: 'flashcards-empty', cards: [], totalCards: cards.length,
          nextDueAt: stats.nextDueAt, includeAll: false
        };
      } else {
        activeStudySession = {
          setId, title: set.title, subjectId: set.subjectId, mode,
          cards: reviewCards,
          cardIds: selectedCardIds ? [...selectedCardIds] : null,
          savedQuestionReview: Boolean(options.savedQuestionReview),
          index: options.startCardId ? Math.max(0, reviewCards.findIndex((card) => String(card.id) === String(options.startCardId))) : 0,
          generalIndex: options.startCardId ? Math.max(0, reviewCards.findIndex((card) => String(card.id) === String(options.startCardId))) : 0,
          testIndex: options.testMode && options.startCardId
            ? Math.max(0, reviewCards.findIndex((card) => String(card.id) === String(options.startCardId))) : 0,
          flipped: false, knownIds: [],
          reviewedCount: 0, includeAll, dueAtStart: stats.due,
          testMode: Boolean(options.testMode), testMenuOpen: false,
          autoPlay: false, autoPlayTimerId: null
        };
      }
      render();
      return;
    }
    if (mode === 'matching' && cards.length < 2) { toast('โหมดจับคู่ต้องมีอย่างน้อย 2 บัตร'); return; }
    if (mode === 'matching' && new Set(cards.map((card) => normalizeStudyAnswer(card.explanation))).size !== cards.length) { toast('โหมดจับคู่ต้องมีคำตอบที่ไม่ซ้ำกัน เพื่อให้เลือกคู่ได้ชัดเจน'); return; }
    if (mode === 'true_false' && new Set(cards.map((card) => normalizeStudyAnswer(card.explanation))).size < 2) { toast('โหมดถูก–ผิดต้องมีคำตอบที่แตกต่างกันอย่างน้อย 2 แบบ'); return; }
    let items = [];
    if (mode === 'multiple_choice') {
      items = shuffleStudyItems(cards).map((card) => {
        const others = shuffleStudyItems(cards.filter((other) => other.id !== card.id && normalizeStudyAnswer(other.explanation) !== normalizeStudyAnswer(card.explanation)));
        const choices = shuffleStudyItems([card, ...others.slice(0, 3)]);
        return { cardId: card.id, prompt: card.prompt, answer: card.explanation, options: choices.map((choice) => choice.explanation), correctIndex: choices.findIndex((choice) => choice.id === card.id), answered: false };
      });
      if (items.some((item) => item.options.length < 2)) { toast('Multiple Choice ต้องมีคำตอบที่แตกต่างกันอย่างน้อย 2 แบบ'); return; }
    } else if (mode === 'true_false') {
      items = shuffleStudyItems(cards).map((card) => {
        const useFalse = cards.length > 1 && Math.random() < 0.5;
        const alternatives = cards.filter((other) => other.id !== card.id && normalizeStudyAnswer(other.explanation) !== normalizeStudyAnswer(card.explanation));
        const falseCard = alternatives.length ? alternatives[Math.floor(Math.random() * alternatives.length)] : null;
        const isTrue = !(useFalse && falseCard);
        return { cardId: card.id, prompt: card.prompt, answer: card.explanation, displayAnswer: isTrue ? card.explanation : falseCard.explanation, correctValue: isTrue ? 'true' : 'false', options: [{value:'true',label:'ถูกต้อง'},{value:'false',label:'ไม่ถูกต้อง'}], answered: false };
      });
    } else if (mode === 'short_answer') {
      items = shuffleStudyItems(cards).map((card) => ({ cardId: card.id, prompt: card.prompt, answer: card.explanation, answered: false }));
    }
    if (!items.length && mode !== 'matching') { toast('ไม่สามารถสร้างแบบฝึกจากชุดนี้ได้'); return; }
    activeStudySession = {
      setId, title: set.title, subjectId: set.subjectId, mode,
      cards, items, index: 0, selectedTermId: null, selectedDefinitionId: null,
      termOrder: mode === 'matching' ? shuffleStudyItems(cards.map((card) => card.id)) : [],
      definitionOrder: mode === 'matching' ? shuffleStudyItems(cards.map((card) => card.id)) : [],
      matchedIds: [], failedIds: [], mistakes: 0, finished: false, resultSaved: false
    };
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function saveStudySessionResult() {
    const session = activeStudySession;
    if (!session || session.mode === 'flashcards' || session.resultSaved) return;
    const details = session.mode === 'matching'
      ? session.cards.map((card) => ({ questionId: card.id, topic: session.title, correct: !session.failedIds.includes(card.id) }))
      : session.items.map((item) => ({ questionId: item.cardId, topic: session.title, correct: item.correct === true }));
    const score = details.filter((item) => item.correct).length;
    const total = details.length;
    const result = {
      id: uid(), title: session.title + ' · ' + (STUDY_MODE_LABELS[session.mode] || session.mode),
      subject: session.subjectId ? subjectName(session.subjectId) : 'ทุกวิชา',
      score, total, percent: total ? Math.round(score / total * 100) : 0,
      createdAt: Date.now(), details
    };
    state.attempts.push(result);
    saveState();
    session.result = result;
    session.resultSaved = true;
  }
  function stopStudyAutoPlay(session = activeStudySession) {
    if (!session) return;
    if (session.autoPlayTimerId !== null && session.autoPlayTimerId !== undefined) {
      window.clearInterval(session.autoPlayTimerId);
    }
    session.autoPlayTimerId = null;
    session.autoPlay = false;
  }

  function toggleStudyAutoPlay(session = activeStudySession) {
    if (!session || session.mode !== 'flashcards' || session.testMode) return;
    if (session.autoPlay) {
      stopStudyAutoPlay(session);
      render();
      return;
    }
    session.autoPlay = true;
    session.flipped = false;
    session.autoPlayTimerId = window.setInterval(() => {
      if (activeStudySession !== session || !session.autoPlay || session.testMode) {
        stopStudyAutoPlay(session);
        return;
      }
      if (!session.flipped) {
        session.flipped = true;
      } else {
        session.index = (session.index + 1) % session.cards.length;
        session.generalIndex = session.index;
        session.flipped = false;
      }
      render();
    }, 5000);
    render();
  }

  function shuffleStudySessionCards(session = activeStudySession) {
    if (!session || session.mode !== 'flashcards' || session.testMode || session.cards.length < 2) return;
    stopStudyAutoPlay(session);
    const previousOrder = session.cards.map((card) => String(card.id ?? ''));
    const currentIndex = Number.isInteger(session.index) ? session.index : 0;
    const wasFlipped = Boolean(session.flipped);
    const shuffled = shuffleStudyItems([...session.cards]);
    const orderUnchanged = shuffled.every((card, index) => String(card.id ?? '') === previousOrder[index]);
    if (orderUnchanged) {
      const firstSwapIndex = Math.floor(Math.random() * shuffled.length);
      let secondSwapIndex = Math.floor(Math.random() * (shuffled.length - 1));
      if (secondSwapIndex >= firstSwapIndex) secondSwapIndex += 1;
      [shuffled[firstSwapIndex], shuffled[secondSwapIndex]] = [shuffled[secondSwapIndex], shuffled[firstSwapIndex]];
    }
    session.cards = shuffled;
    session.index = Math.min(Math.max(currentIndex, 0), shuffled.length - 1);
    session.generalIndex = session.index;
    session.flipped = wasFlipped;
    render();
  }

  function renderStudyTestSessionMenu(session) {
    const currentTheme = window.MedStudyFlowAppearance?.getResolvedTheme?.() ||
      (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
    const themeLabel = nextTheme === 'dark' ? '☾ Dark Mode' : '☀ Light Mode';
    return '<div class="exam-session-actions study-test-session-actions">' +
      '<button type="button" class="exam-session-menu-toggle" data-action="study-test-menu-toggle" aria-label="เมนู Test Mode" aria-expanded="' +
      Boolean(session.testMenuOpen) + '" aria-haspopup="true" title="เมนู Test Mode">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.7"/>' +
      '<path d="M7.4 9.5h9.2L12 15.3z" fill="currentColor"/></svg></button>' +
      (session.testMenuOpen
        ? '<div id="studyTestSessionMenu" class="exam-session-menu" role="menu">' +
          '<button type="button" role="menuitem" data-action="study-test-theme-toggle" aria-pressed="' + (currentTheme === 'dark' ? 'true' : 'false') + '">' + themeLabel + '</button>' +
          '<button type="button" role="menuitem" data-action="study-test-fullscreen-toggle">' + (document.fullscreenElement ? 'ย่อหน้าจอ' : 'เต็มจอ') + '</button>' +
          '<button type="button" role="menuitem" data-action="study-test-return-general">กลับสู่ General Mode</button></div>'
        : '') +
      '</div>';
  }

  function renderStudySession() {
    const session = activeStudySession;
    if (!session) return '';
    const goBack = '<button class="btn btn-outline btn-small" data-action="study-session-exit">← กลับชุดการเรียน</button>';
    if (session.mode === 'flashcards-empty') {
      return '<main class="quizgen-library spaced-no-due"><div class="page-heading"><div><div class="eyebrow">SPACED REPETITION</div><h1>' +
        escapeHTML(session.title) + '</h1><p class="muted">ไม่มีบัตรที่ถึงกำหนดทบทวนในขณะนี้</p></div>' + goBack + '</div>' +
        '<section class="panel spaced-empty"><div class="spaced-empty-icon">✓</div><h2>ทบทวนครบแล้ว</h2><p>' +
        (session.nextDueAt ? 'รอบถัดไป: ' + escapeHTML(formatSpacedDueDate(session.nextDueAt)) : 'ยังไม่มีรอบทบทวนที่กำหนดไว้') +
        '</p><p>สามารถเลือกเรียนทั้งชุดก่อนกำหนดได้ โดยระบบจะปรับรอบถัดไปตามระดับความมั่นใจที่เลือก</p>' +
        '<button type="button" class="btn btn-primary" data-action="study-set-start-all" data-id="' + escapeHTML(session.setId) + '">เรียนทั้งชุดก่อนกำหนด</button></section></main>';
    }
    if (session.mode === 'flashcards') {
      if (session.finished) return renderStudySessionResult();
      const card = session.cards[session.index];
      if (!card) return '';
      const ratings = [
        ['again', 'Again', 'อีก 10 นาที'],
        ['hard', 'Hard', 'ช่วงสั้น'],
        ['good', 'Good', '1 / 3 วัน หรือคูณค่าความง่าย'],
        ['easy', 'Easy', '4 / 6 วัน หรือเว้นช่วงนานขึ้น']
      ];
      const ratingButtons = ratings.map(([rating, label, description]) =>
        '<button type="button" class="spaced-rating-button rating-' + rating + '" data-action="study-card-rate" data-rating="' + rating + '" ' +
        (!session.flipped ? 'disabled' : '') + '><b>' + label + '</b><small>' + description + '</small></button>'
      ).join('');
      const cardBookmark = getQuestionBookmark(card.id);
      const bookmarkLabel = cardBookmark?.isBookmarked ? 'นำ Bookmark ออก' : 'เพิ่ม Bookmark';
      const bookmarkButton = '<button type="button" class="study-flashcard-tool-button study-flashcard-bookmark ' +
        (cardBookmark?.isBookmarked ? 'is-active' : '') + '" data-action="question-bookmark-toggle" data-id="' + escapeHTML(card.id) +
        '" aria-label="' + bookmarkLabel + '" data-tooltip="Bookmark" title="Bookmark" aria-pressed="' + Boolean(cardBookmark?.isBookmarked) + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 14.6 8.8 20.5 9.7 16.2 13.9 17.2 19.8 12 17 6.8 19.8 7.8 13.9 3.5 9.7 9.4 8.8 12 3.5Z" ' +
        (cardBookmark?.isBookmarked ? 'fill="currentColor" stroke="currentColor"' : 'fill="none" stroke="currentColor"') +
        ' stroke-width="1.65" stroke-linejoin="round"/></svg></button>';
      const autoPlayButton = '<button type="button" class="study-flashcard-tool-button ' + (session.autoPlay ? 'is-active' : '') +
        '" data-action="study-auto-play-toggle" aria-label="' + (session.autoPlay ? 'หยุดเล่นอัตโนมัติ' : 'เล่นอัตโนมัติ') +
        '" data-tooltip="Auto-play" title="Auto-play" aria-pressed="' + Boolean(session.autoPlay) + '">' +
        (session.autoPlay
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM15 5h3v14h-3z" fill="currentColor"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4.8v14.4L19 12 7.5 4.8Z" fill="currentColor"/></svg>') +
        '</button>';
      const shuffleButton = '<button type="button" class="study-flashcard-tool-button" data-action="study-card-shuffle" aria-label="สุ่มลำดับ Flashcard" ' +
        'data-tooltip="Shuffle" title="Shuffle">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="m16 3 5 0 0 5"/><path d="M4 20 21 3"/><path d="m21 16 0 5-5 0"/><path d="m15 15 6 6"/><path d="m4 4 5 5"/></svg></button>';
      const resetButton = '<button type="button" class="study-flashcard-tool-button" data-action="study-card-reset" aria-label="กลับไปบัตรใบแรก" ' +
        'data-tooltip="Reset" title="Reset">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M3 12a9 9 0 1 0 2.64-6.36L3 8"/><path d="M3 3v5h5"/></svg></button>';
      const testModeButton = '<button type="button" class="study-flashcard-tool-button" data-action="study-test-mode-enter" aria-label="เข้าสู่ Test Mode" ' +
        'data-tooltip="Test Mode" title="Test Mode">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M8 4h8a2 2 0 0 1 2 2v14H6V6a2 2 0 0 1 2-2Z"/><path d="M9 4.5v-1h6v1"/><path d="m9 12 2 2 4-4"/></svg></button>';
      const answerLabel = session.flipped ? '<span class="study-card-side">คำตอบ</span>' : '';
      const testMenu = session.testMode ? renderStudyTestSessionMenu(session) : '';
      const heading = '<div class="page-heading spaced-flashcard-heading"><div><div class="eyebrow">SPACED FLASHCARDS' +
        (session.testMode ? ' · TEST MODE' : '') + '</div><h1>' + escapeHTML(session.title) + '</h1></div>' +
        (session.testMode ? testMenu : goBack) + '</div>';
      const currentCardNumber = session.index + 1;
      const cardProgressPercent = Math.round(currentCardNumber / session.cards.length * 100);
      const testProgress = session.testMode
        ? '<div class="study-test-progress"><div class="study-test-progress-label">' + currentCardNumber + '/' + session.cards.length +
          '</div><div class="study-test-progress-track" role="progressbar" aria-label="Flashcard progress" aria-valuemin="1" aria-valuemax="' +
          session.cards.length + '" aria-valuenow="' + currentCardNumber + '"><span style="width:' + cardProgressPercent + '%"></span></div></div>'
        : '';
      const cardMarkup = '<div class="study-flashcard-wrap">' +
        (session.testMode ? '' :
          '<div class="study-flashcard-navigation" role="group" aria-label="นำทางบัตร">' +
            '<button type="button" class="study-flashcard-nav-button" data-action="study-card-prev" aria-label="บัตรก่อนหน้า" ' + (session.index === 0 ? 'disabled' : '') + '>←</button>' +
            '<span aria-live="polite">' + (session.index + 1) + '/' + session.cards.length + '</span>' +
            '<button type="button" class="study-flashcard-nav-button" data-action="study-card-next" aria-label="บัตรถัดไป" ' + (session.index >= session.cards.length - 1 ? 'disabled' : '') + '>→</button>' +
          '</div>') +
        '<button type="button" class="study-flashcard ' + (session.flipped ? 'is-flipped' : '') + '" data-action="study-card-flip">' +
        answerLabel + '<strong>' + escapeHTML(session.flipped ? card.explanation : card.prompt) + '</strong></button></div>';
      const testRatings = session.testMode
        ? '<div class="study-session-controls spaced-study-controls' + (session.flipped ? ' is-answer-visible' : '') + '"><div class="spaced-rating-actions"><p>' +
          (session.flipped ? 'คุณรู้สึกว่าจำบัตรนี้ได้ระดับไหน?' : 'พลิกบัตรเพื่อเลือกคะแนนความมั่นใจ') +
          '</p>' + ratingButtons + '</div></div>'
        : '';
      const generalToolbar = session.testMode ? '' :
        '<div class="study-flashcard-toolbar" role="group" aria-label="Flashcard controls">' +
          bookmarkButton + autoPlayButton + shuffleButton + resetButton + testModeButton +
        '</div>';
      return '<main class="quizgen-library study-flashcard-session ' + (session.testMode ? 'is-test-mode' : 'is-general-mode') + '">' +
        heading + '<section class="study-flashcard-stage">' + testProgress + cardMarkup + generalToolbar + testRatings + '</section></main>';
    }
    if (session.mode === 'matching') {
      if (session.matchedIds.length === session.cards.length) {
        saveStudySessionResult();
        return renderStudySessionResult();
      }
      const terms = (session.termOrder || session.cards.map((card) => card.id)).map((id) => session.cards.find((card) => card.id === id)).filter(Boolean);
      const definitions = (session.definitionOrder || session.cards.map((card) => card.id)).map((id) => session.cards.find((card) => card.id === id)).filter(Boolean);
      return '<div class="page-heading"><div><div class="eyebrow">MATCHING</div><h1>' + escapeHTML(session.title) + '</h1><p class="muted">เลือกคำศัพท์ทางซ้าย แล้วเลือกคำอธิบายที่ตรงกันทางขวา</p></div>' + goBack + '</div>' +
        '<div class="study-session-progress"><span>จับคู่แล้ว ' + session.matchedIds.length + ' / ' + session.cards.length + '</span><span>จับคู่ผิด ' + session.mistakes + ' ครั้ง</span></div>' +
        '<div class="study-matching-grid"><div><h3>คำถาม / คำศัพท์</h3>' + terms.map((card) => '<button type="button" class="study-match-tile ' + (session.matchedIds.includes(card.id) ? 'is-matched' : '') + ' ' + (session.selectedTermId === card.id ? 'is-selected' : '') + '" data-action="study-match-term" data-id="' + escapeHTML(card.id) + '" ' + (session.matchedIds.includes(card.id) ? 'disabled' : '') + '>' + escapeHTML(card.prompt) + '</button>').join('') + '</div><div><h3>คำตอบ / คำอธิบาย</h3>' + definitions.map((card) => '<button type="button" class="study-match-tile ' + (session.matchedIds.includes(card.id) ? 'is-matched' : '') + ' ' + (session.selectedDefinitionId === card.id ? 'is-selected' : '') + '" data-action="study-match-definition" data-id="' + escapeHTML(card.id) + '" ' + (session.matchedIds.includes(card.id) ? 'disabled' : '') + '>' + escapeHTML(card.explanation) + '</button>').join('') + '</div></div>' +
        '<p class="study-import-hint">เมื่อเลือกคู่ที่ถูกต้อง บัตรทั้งสองฝั่งจะถูกทำเครื่องหมายว่าเชื่อมกันแล้ว</p>';
    }
    if (session.finished) return renderStudySessionResult();
    const item = session.items[session.index];
    if (!item) return '';
    const progress = '<div class="study-session-progress"><span>ข้อ ' + (session.index + 1) + ' / ' + session.items.length + '</span><span>คะแนน ' + session.items.filter((entry) => entry.correct === true).length + '</span></div>';
    let prompt = '<section class="panel study-question-panel"><span class="study-question-type">' + escapeHTML(STUDY_MODE_LABELS[session.mode]) + '</span><h2>' + escapeHTML(item.prompt) + '</h2>';
    if (session.mode === 'true_false') prompt += '<p class="study-statement">' + escapeHTML(item.displayAnswer) + '</p>';
    prompt += '</section>';
    if (!item.answered) {
      if (session.mode === 'short_answer') {
        prompt += '<form id="studyShortAnswerForm" class="panel study-answer-form"><label>พิมพ์คำตอบของคุณ<textarea name="studyAnswer" rows="3" required placeholder="พิมพ์คำตอบสั้น ๆ ที่นี่"></textarea></label><button class="btn btn-primary" type="submit">ตรวจคำตอบ</button><p class="study-import-hint">ระบบเปรียบเทียบข้อความหลังปรับตัวพิมพ์และช่องว่างให้เหมือนกัน</p></form>';
      } else {
        prompt += '<form id="studyModeAnswerForm" class="panel study-answer-form"><div class="study-answer-options">' + item.options.map((option, index) => {
          const value = session.mode === 'true_false' ? option.value : String(index);
          return '<label class="study-answer-option"><input type="radio" name="studyAnswer" value="' + escapeHTML(value) + '" required><span>' + (session.mode === 'multiple_choice' ? String.fromCharCode(65 + index) + '. ' : '') + escapeHTML(session.mode === 'true_false' ? option.label : option) + '</span></label>';
        }).join('') + '</div><button class="btn btn-primary" type="submit">ตรวจคำตอบ</button></form>';
      }
    } else {
      prompt += '<div class="study-answer-feedback ' + (item.correct ? 'is-correct' : 'is-wrong') + '"><b>' + (item.correct ? '✓ ตอบถูกต้อง' : '✕ ยังไม่ถูกต้อง') + '</b><p>คำตอบ: ' + escapeHTML(item.answer) + '</p></div><div class="study-session-controls"><button type="button" class="btn btn-primary" data-action="study-session-next">' + (session.index === session.items.length - 1 ? 'ดูผลคะแนน' : 'ข้อถัดไป →') + '</button></div>';
    }
    return '<div class="page-heading"><div><div class="eyebrow">' + escapeHTML(STUDY_MODE_LABELS[session.mode]) + '</div><h1>' + escapeHTML(session.title) + '</h1></div>' + goBack + '</div>' + progress + prompt;
  }


  function saveStudySetDraft() {
    if (!studySetDraft) return;
    const title = String($('#studySetImportForm input[name="title"]')?.value || studySetDraft.title || '').trim();
    const subjectId = String($('#studySetImportForm select[name="subjectId"]')?.value || studySetDraft.subjectId || '');
    if (!title) { toast('กรุณาตั้งชื่อชุดการเรียนก่อนบันทึก'); return; }
    const cards = studySetDraft.cards.filter((card) => String(card.term || '').trim() && String(card.definition || '').trim());
    if (!cards.length) { toast('เพิ่มคำถามและคำตอบอย่างน้อย 1 คู่ก่อนบันทึก'); return; }
    const previousCards = new Map(state.questions
      .filter((question) => studySetDraft.setId && getStudySetMeta(question)?.id === studySetDraft.setId)
      .map((question) => [question.id, question]));
    if (studySetDraft.setId) state.questions = state.questions.filter((question) => getStudySetMeta(question)?.id !== studySetDraft.setId);
    const setId = studySetDraft.setId || uid();
    const now = Date.now();
    state.questions.push(...cards.map((card) => {
      const previous = previousCards.get(card.id);
      return {
        id: card.id || uid(), subjectId, topic: getStudySetTopic(setId, title),
        prompt: String(card.term).trim(), options: Array.isArray(previous?.options) ? previous.options : [], answer: 0,
        explanation: String(card.definition).trim(), createdAt: card.createdAt || now
      };
    }));
    const count = cards.length;
    studySetDraft = null;
    quizGenCreateType = '';
    saveState(); render(); toast('บันทึก Flashcards แล้ว · ' + count + ' บัตร');
  }



  function serializeExamSetForEdit(set) {
    return set.questions.map((question) => {
      const meta = getExamQuestionMeta(question);
      if (!meta) return '';
      const lines = ['[' + meta.type + ']', 'QUESTION: ' + String(question.prompt || '')];
      if (meta.type === 'MCQ') {
        (question.options || []).slice(0, 5).forEach((option, index) => lines.push(String.fromCharCode(65 + index) + ': ' + option));
        lines.push('ANSWER: ' + String.fromCharCode(65 + Number(question.answer || 0)));
      } else if (meta.type === 'TRUE_FALSE') {
        lines.push('ANSWER: ' + (Number(question.answer) === 1 ? 'TRUE' : 'FALSE'));
      } else if (meta.type === 'MATCHING') {
        const data = matchingDataForQuestion(question);
        if (!data) return '';
        lines.push('LEFT:');
        data.left.forEach((item) => lines.push(item.id + ': ' + item.text));
        lines.push('RIGHT:');
        data.right.forEach((item) => lines.push(item.id + ': ' + item.text));
        lines.push('ANSWER:');
        data.left.forEach((item) => lines.push(item.id + ' = ' + data.pairs[item.id]));
      } else {
        const accepted = Array.isArray(question.options) ? question.options : [];
        lines.push('ANSWER: ' + (accepted[0] || ''));
        if (accepted.length > 1) lines.push('ACCEPTED_ANSWERS: ' + accepted.slice(1).join('; '));
      }
      if (question.explanation) lines.push('EXPLANATION: ' + question.explanation);
      return lines.join('\n');
    }).filter(Boolean).join('\n\n---\n\n');
  }


  function saveExamSetDraft() {
    if (!examSetDraft) return;
    const title = String($('#examSetImportForm input[name="title"]')?.value || examSetDraft.title || '').trim();
    const subjectId = String($('#examSetImportForm select[name="subjectId"]')?.value || examSetDraft.subjectId || '');
    if (!title) { toast('กรุณาตั้งชื่อชุดข้อสอบ'); return; }
    if (examSetDraft.rawTextChanged) {
      const rawField = $('#examSetImportForm textarea[name="rawText"]');
      try {
        const oldIds = examSetDraft.questions.map((question) => question.id || '');
        examSetDraft.questions = parseExamImport(rawField ? rawField.value : examSetDraft.rawText)
          .map((question, index) => ({ ...question, id: oldIds[index] || '' }));
        examSetDraft.rawText = rawField ? rawField.value : examSetDraft.rawText;
        examSetDraft.rawTextChanged = false;
      } catch (error) {
        toast(error.message || 'รูปแบบข้อสอบไม่ถูกต้อง');
        return;
      }
    }
    if (!examSetDraft.questions.length) { toast('ไม่มีข้อสอบให้บันทึก'); return; }
    const setId = examSetDraft.setId || uid();
    const now = Date.now();
    if (examSetDraft.setId) state.questions = state.questions.filter((question) => getExamQuestionMeta(question)?.id !== examSetDraft.setId);
    const records = examSetDraft.questions.map((question) => {
      let options = [];
      const answer = Number(question.answer || 0);
      if (question.type === 'MCQ') options = question.options.slice(0, 5);
      if (question.type === 'TRUE_FALSE') options = ['FALSE', 'TRUE'];
      if (question.type === 'MATCHING') options = [JSON.stringify({ left: question.left, right: question.right, pairs: question.pairs })];
      if (question.type === 'SHORT_ANSWER') options = [...new Set([question.answerText, ...(question.acceptedAnswers || [])].filter(Boolean))];
      return {
        id: question.id || uid(), subjectId, topic: getExamQuestionTopic(setId, title, question.type),
        prompt: String(question.question).trim(), options, answer,
        explanation: String(question.explanation || '').trim(), createdAt: now
      };
    });
    state.questions.push(...records);
    const count = records.length;
    examSetDraft = null;
    quizGenCreateType = '';
    saveState(); render();
    toast('บันทึกชุดข้อสอบแล้ว · ' + count + ' ข้อ');
  }


  function clearExamTimer() {
    if (activeExamSession?.timerId) {
      clearInterval(activeExamSession.timerId);
      activeExamSession.timerId = null;
    }
  }

  function formatExamTime(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const remainder = safe % 60;
    return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(remainder).padStart(2, '0');
  }

  function formatExamElapsed(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const remainder = safe % 60;
    if (hours) return hours + ' ชม. ' + minutes + ' นาที ' + remainder + ' วินาที';
    if (minutes) return minutes + ' นาที ' + remainder + ' วินาที';
    return remainder + ' วินาที';
  }

  function updateExamCountdown() {
    const session = activeExamSession;
    if (!session || session.mode !== 'timed' || session.finished) return;
    const remaining = Math.max(0, Math.ceil((session.deadlineAt - Date.now()) / 1000));
    session.remainingSeconds = remaining;
    const display = $('#examCountdown');
    if (display) {
      display.textContent = formatExamTime(remaining);
      display.classList.toggle('is-urgent', remaining <= 60);
    }
    if (remaining <= 0) finishTimedExam('time-up');
  }

  function startExamTimer() {
    clearExamTimer();
    updateExamCountdown();
    const session = activeExamSession;
    if (session && session.mode === 'timed' && !session.finished) {
      session.timerId = window.setInterval(updateExamCountdown, 1000);
    }
  }

  function getPracticeElapsedMs(session = activeExamSession) {
    if (!session || session.mode !== 'practice') return 0;
    const savedElapsed = Math.max(0, Number(session.practiceElapsedMs) || 0);
    const startedAt = Math.max(0, Number(session.practiceStartedAt) || 0);
    return Math.floor(savedElapsed + (startedAt ? Math.max(0, Date.now() - startedAt) : 0));
  }

  function updatePracticeExamStopwatch() {
    const session = activeExamSession;
    if (!session || session.mode !== 'practice' || session.finished || session.reviewOnly) return;
    const elapsedMs = getPracticeElapsedMs(session);
    const display = $('#practiceElapsedClock');
    if (display) display.textContent = formatExamTime(Math.floor(elapsedMs / 1000));

    const now = Date.now();
    if (session.practiceLastCheckpointAt && now - session.practiceLastCheckpointAt >= 10000) {
      session.practiceLastCheckpointAt = now;
      // Save the accumulated time locally without pushing a Cloud Sync update every tick.
      persistExamDraft(session, { notifyCloud: false });
    }
  }

  function startPracticeExamStopwatch(session = activeExamSession) {
    if (!session || session.mode !== 'practice' || session.finished || session.reviewOnly) return;
    if (session.practiceTimerId) clearInterval(session.practiceTimerId);
    session.practiceElapsedMs = Math.max(0, Number(session.practiceElapsedMs) || 0);
    session.practiceStartedAt = Date.now();
    session.practiceLastCheckpointAt = Date.now();
    updatePracticeExamStopwatch();
    session.practiceTimerId = window.setInterval(updatePracticeExamStopwatch, 1000);
  }

  function pausePracticeExamStopwatch(session = activeExamSession) {
    if (!session || session.mode !== 'practice') return 0;
    session.practiceElapsedMs = getPracticeElapsedMs(session);
    session.practiceStartedAt = 0;
    if (session.practiceTimerId) clearInterval(session.practiceTimerId);
    session.practiceTimerId = null;
    session.practiceLastCheckpointAt = 0;
    const display = $('#practiceElapsedClock');
    if (display && activeExamSession === session) {
      display.textContent = formatExamTime(Math.floor(session.practiceElapsedMs / 1000));
    }
    return session.practiceElapsedMs;
  }

  function startExamSet(setId, mode = 'practice', durationMinutes = 30, options = {}) {
    quizGenView = 'library';
    viewingAttemptId = '';
    attemptReviewVisible = false;
    const set = getExamSets().find((item) => item.id === setId);
    if (!set || !set.questions.length) { toast('ไม่พบชุดข้อสอบนี้'); return; }
    if (activeExamSession && !activeExamSession.finished && !activeExamSession.reviewOnly) {
      pausePracticeExamStopwatch(activeExamSession);
      captureCurrentExamQuestionDraft();
      persistExamDraft(activeExamSession);
    }
    clearExamTimer();
    const isTimed = mode === 'timed';
    const minutes = Math.max(1, Math.min(180, Number(durationMinutes) || 30));
    const orderedQuestions = shuffleStudyItems(set.questions);
    const requestedQuestionIndex = options.startQuestionId
      ? orderedQuestions.findIndex((question) => String(question.id) === String(options.startQuestionId)) : 0;
    const startIndex = requestedQuestionIndex >= 0 ? requestedQuestionIndex : 0;
    activeExamSession = {
      draftId: createExamDraftId(),
      setId: set.id, title: set.title, subjectId: set.subjectId,
      questions: orderedQuestions, index: startIndex, questionNavPage: Math.floor(startIndex / 10), showAllQuestions: false,
      startedAt: Date.now(), finishedAt: null, elapsedSeconds: 0, reviewVisible: false,
      answers: Array(set.questions.length).fill(null),
      answerStatus: Array(set.questions.length).fill(false),
      results: Array(set.questions.length).fill(null), finished: false,
      mode: isTimed ? 'timed' : 'practice',
      durationMinutes: isTimed ? minutes : null,
      deadlineAt: isTimed ? Date.now() + minutes * 60000 : null,
      remainingSeconds: isTimed ? minutes * 60 : null,
      timerId: null,
      practiceElapsedMs: 0, practiceStartedAt: 0, practiceTimerId: null, practiceLastCheckpointAt: 0,
      annotationsByQuestion: {}, scratchpadStrokes: [], annotationTool: 'transform',
      annotationColor: '#c36b63', scratchpadOpen: false, scratchpadMaximized: false, scratchpadRect: null,
      examMenuOpen: false
    };
    activeStudySession = null;
    activeQuiz = null;
    render();
    persistExamDraft(activeExamSession);
    if (isTimed) startExamTimer();
    else startPracticeExamStopwatch();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function startSavedQuestionReview(questionId) {
    const question = state.questions.find((item) => String(item.id) === String(questionId));
    const meta = question ? getExamQuestionMeta(question) : null;
    if (!question || !meta) { toast('ไม่พบข้อสอบที่ต้องการทบทวน'); return; }
    const set = getExamSets().find((item) => String(item.id) === String(meta.id));
    const savedFlags = getQuestionBookmark(question.id);

    if (activeExamSession && !activeExamSession.finished && !activeExamSession.reviewOnly) {
      pausePracticeExamStopwatch(activeExamSession);
      captureCurrentExamQuestionDraft();
      persistExamDraft(activeExamSession);
    }
    clearExamTimer();
    activeExamSession = {
      setId: meta.id,
      title: set?.title || meta.title || 'ทบทวนรายข้อ',
      subjectId: question.subjectId || set?.subjectId || '',
      questions: [question],
      index: 0,
      questionNavPage: 0,
      showAllQuestions: false,
      startedAt: Date.now(),
      finishedAt: null,
      elapsedSeconds: 0,
      reviewVisible: false,
      answers: [null],
      answerStatus: [false],
      results: [null],
      finished: false,
      mode: 'review',
      durationMinutes: null,
      deadlineAt: null,
      remainingSeconds: null,
      timerId: null,
      reviewOnly: true,
      savedQuestionId: String(question.id),
      savedWasBookmarked: Boolean(savedFlags?.isBookmarked),
      savedWasMarkedForReview: Boolean(savedFlags?.markedForReview)
    };
    activeStudySession = null;
    activeQuiz = null;
    quizGenView = 'saved';
    viewingAttemptId = '';
    attemptReviewVisible = false;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function matchingDataForQuestion(question) {
    try {
      const data = JSON.parse(Array.isArray(question.options) ? question.options[0] : '');
      if (!data || !Array.isArray(data.left) || !Array.isArray(data.right) || !data.pairs) return null;
      return data;
    } catch (error) { return null; }
  }


  function examAnswerForm(question, namePrefix = '', selected = null) {
    const meta = getExamQuestionMeta(question);
    if (!meta) return '<p class="field-hint">ไม่พบประเภทของข้อสอบนี้</p>';
    const answerName = namePrefix ? namePrefix + '-answer' : 'examAnswer';
    const matchName = (leftId) => namePrefix ? namePrefix + '-match-' + leftId : 'match-' + leftId;
    if (meta.type === 'MCQ') {
      return '<div class="study-answer-options">' + question.options.map((option, index) =>
        '<label class="study-answer-option"><input type="radio" name="' + escapeHTML(answerName) + '" value="' + index + '"' +
        (selected !== null && selected !== undefined && Number(selected) === index ? ' checked' : '') + ' required><span>' +
        escapeHTML(option) + '</span></label>').join('') + '</div>';
    }
    if (meta.type === 'TRUE_FALSE') {
      return '<div class="study-answer-options"><label class="study-answer-option"><input type="radio" name="' + escapeHTML(answerName) + '" value="1"' +
        (selected !== null && selected !== undefined && Number(selected) === 1 ? ' checked' : '') + ' required><span>TRUE / ถูก</span></label>' +
        '<label class="study-answer-option"><input type="radio" name="' + escapeHTML(answerName) + '" value="0"' +
        (selected !== null && selected !== undefined && Number(selected) === 0 ? ' checked' : '') + ' required><span>FALSE / ผิด</span></label></div>';
    }
    if (meta.type === 'MATCHING') {
      const data = matchingDataForQuestion(question);
      if (!data) return '<p class="field-hint">ข้อมูลจับคู่ไม่สมบูรณ์</p>';
      const options = (selectedValue) => '<option value="">เลือกคำตอบ</option>' + data.right.map((right) =>
        '<option value="' + escapeHTML(right.id) + '"' + (selectedValue === right.id ? ' selected' : '') + '>' +
        escapeHTML(right.id + ': ' + right.text) + '</option>').join('');
      return '<div class="exam-matching-answer">' + data.left.map((left) => {
        const selectedValue = selected && typeof selected === 'object' ? String(selected[left.id] || '') : '';
        return '<label><span>' + escapeHTML(left.id + ': ' + left.text) + '</span><select name="' + escapeHTML(matchName(left.id)) + '" required>' +
          options(selectedValue) + '</select></label>';
      }).join('') + '</div>';
    }
    return '<label class="exam-short-answer">คำตอบของคุณ<textarea name="' + escapeHTML(answerName) + '" rows="3" required placeholder="พิมพ์คำตอบที่นี่">' +
      escapeHTML(selected === null || selected === undefined ? '' : String(selected)) + '</textarea></label>';
  }

  function formatExamSelectedAnswer(question, selected) {
    if (selected === null || selected === undefined || selected === '') return 'ไม่ได้ตอบ';
    const meta = getExamQuestionMeta(question);
    if (!meta) return String(selected);
    if (meta.type === 'MCQ') {
      const index = Number(selected);
      return Number.isInteger(index) && question.options[index] !== undefined
        ? question.options[index] : 'ไม่ได้ตอบ';
    }
    if (meta.type === 'TRUE_FALSE') return Number(selected) === 1 ? 'TRUE / ถูก' : 'FALSE / ผิด';
    if (meta.type === 'MATCHING') {
      const data = matchingDataForQuestion(question);
      if (!data || typeof selected !== 'object') return 'ไม่ได้ตอบครบทุกคู่';
      return data.left.map((left) => {
        const right = data.right.find((entry) => entry.id === selected[left.id]);
        return left.id + ': ' + left.text + ' → ' + (right ? right.id + ': ' + right.text : 'ไม่ได้เลือก');
      }).join(' · ');
    }
    return String(selected);
  }

  function renderExamFeedback(question, result) {
    const meta = getExamQuestionMeta(question);
    let correctText = '';
    if (meta.type === 'MCQ') correctText = question.options[question.answer] || '';
    else if (meta.type === 'TRUE_FALSE') correctText = question.answer === 1 ? 'TRUE / ถูก' : 'FALSE / ผิด';
    else if (meta.type === 'MATCHING') {
      const data = matchingDataForQuestion(question);
      correctText = data ? data.left.map((left) => {
        const right = data.right.find((entry) => entry.id === data.pairs[left.id]);
        return left.text + ' → ' + (right ? right.text : data.pairs[left.id]);
      }).join(' · ') : 'ตรวจสอบข้อมูลจับคู่';
    } else correctText = (question.options || []).join(' / ');
    const status = result.unanswered ? 'ยังไม่ได้ตอบ' : (result.correct ? '✓ ตอบถูกต้อง' : '✕ ยังไม่ถูกต้อง');
    const selectedText = result.showSelected
      ? '<p>คำตอบของคุณ: ' + escapeHTML(formatExamSelectedAnswer(question, result.selected)) + '</p>'
      : '';
    return '<div class="study-answer-feedback ' + (result.correct ? 'is-correct' : 'is-wrong') + '"><b>' +
      status + '</b>' + selectedText + '<p>เฉลย: ' + escapeHTML(correctText) +
      '</p>' + (question.explanation ? '<div class="explanation-box">' + escapeHTML(question.explanation) + '</div>' : '') + '</div>';
  }

  function saveExamSessionResult() {
    const session = activeExamSession;
    if (!session || session.finished || session.reviewOnly) return;
    session.results = session.questions.map((question, index) => session.results[index] || (() => {
      const graded = gradeStoredExamAnswer(question, session.answers[index]);
      return { question, correct: graded.correct, selected: graded.selected, answered: graded.answered };
    })());
    session.finishedAt = Date.now();
    if (session.mode === 'practice') {
      pausePracticeExamStopwatch(session);
      session.elapsedSeconds = Math.floor(Math.max(0, Number(session.practiceElapsedMs) || 0) / 1000);
    } else {
      const elapsed = Math.max(0, Math.floor((session.finishedAt - (session.startedAt || session.finishedAt)) / 1000));
      session.elapsedSeconds = Math.min(session.durationMinutes * 60, elapsed);
    }
    session.reviewVisible = false;
    const details = session.results.map((entry) => {
      const meta = getExamQuestionMeta(entry.question);
      return {
        questionId: entry.question.id,
        topic: meta?.title || session.title,
        correct: Boolean(entry.correct),
        answered: entry.answered !== false,
        selected: entry.selected === undefined ? null : JSON.parse(JSON.stringify(entry.selected)),
        questionSnapshot: JSON.parse(JSON.stringify(entry.question))
      };
    });
    const score = details.filter((detail) => detail.correct).length;
    const total = session.questions.length || details.length;
    const unansweredCount = details.filter((detail) => detail.answered === false).length;
    const wrongCount = Math.max(0, total - score - unansweredCount);
    const sessionMeta = {
      schemaVersion: 1,
      mode: session.mode,
      durationMinutes: session.durationMinutes || null,
      startedAt: session.startedAt || null,
      finishedAt: session.finishedAt,
      elapsedSeconds: session.elapsedSeconds,
      finishReason: session.finishReason || 'submitted',
      correctCount: score,
      wrongCount,
      unansweredCount
    };
    if (details.length) details[0].sessionMeta = sessionMeta;
    const stableAttemptId = EXAM_DRAFT_UUID_RE.test(String(session.draftId || ''))
      ? String(session.draftId) : (session.draftId = createExamDraftId());
    const existingAttempt = state.attempts.find((attempt) => String(attempt.id) === stableAttemptId);
    const result = existingAttempt || {
      id: stableAttemptId,
      title: session.title + (session.mode === 'timed' ? ' · สอบจับเวลา' : ' · โหมดฝึก'),
      subject: session.subjectId ? subjectName(session.subjectId) : 'ทุกวิชา',
      score, total, percent: total ? Math.round(score / total * 100) : 0,
      createdAt: session.finishedAt, details
    };
    if (!existingAttempt) state.attempts.push(result);
    session.finished = true;
    saveState();
    clearExamDraft(session.draftId);
    session.result = result;
    clearExamTimer();
  }



  // A timed draft can expire while its browser is closed. Reconcile those
  // deadlines when local or Cloud data is loaded, and use the draft UUID as an
  // idempotency key so the same attempt is never recorded twice.
  function autoSubmitExpiredExamDrafts() {
    const now = Date.now();
    const expired = readExamDraftRecords().filter((record) =>
      record.draft?.mode === 'timed' &&
      Number(record.draft.deadlineAt) > 0 &&
      Number(record.draft.deadlineAt) <= now
    );
    if (!expired.length) return 0;

    const originalSession = activeExamSession;
    let submittedCount = 0;

    expired.forEach((record) => {
      const existingAttempt = state.attempts.find((attempt) => String(attempt.id) === String(record.id));
      if (existingAttempt) {
        clearExamDraft(record.id);
        return;
      }

      const isActiveDraft = originalSession && !originalSession.reviewOnly &&
        String(originalSession.draftId || '') === String(record.id);
      const session = isActiveDraft ? originalSession : readSavedExamDraft(record.id);
      if (!session || session.mode !== 'timed' || Number(session.deadlineAt) > now) return;

      const previousSession = activeExamSession;
      activeExamSession = session;
      session.finishReason = 'time-up';
      saveExamSessionResult();

      submittedCount += 1;
      if (!isActiveDraft) activeExamSession = previousSession;
    });

    activeExamSession = originalSession;
    if (submittedCount > 0) {
      // Refresh the current workspace so expired drafts disappear from Dashboard
      // resume panels and QuizGen lists immediately after being submitted.
      render();
      toast('ระบบส่งข้อสอบจับเวลาที่หมดอายุแล้ว ' + submittedCount + ' ชุด และบันทึกผลสอบให้อัตโนมัติ');
    }
    return submittedCount;
  }

  function toggleExamFullscreen() {
    if (document.fullscreenElement) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        const result = exit.call(document);
        if (result?.catch) result.catch(() => toast('ออกจากโหมดเต็มจอไม่สำเร็จ'));
      }
      return;
    }
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!request) {
      toast('เบราว์เซอร์นี้ยังไม่รองรับโหมดเต็มจอ ใช้ปุ่ม F11 แทนได้');
      return;
    }
    const result = request.call(root);
    if (result?.catch) result.catch(() => toast('ไม่สามารถเปิดโหมดเต็มจอได้'));
  }

  function refreshFullscreenButtons() {
    const label = document.fullscreenElement ? 'ย่อหน้าจอ' : 'เต็มจอ';
    $$('[data-action="exam-fullscreen-toggle"]').forEach((button) => {
      button.textContent = (document.fullscreenElement ? '⤢ ' : '⛶ ') + label;
      button.setAttribute('aria-pressed', document.fullscreenElement ? 'true' : 'false');
    });
  }

  function renderExamSessionResult() {
    const session = activeExamSession;
    const result = session?.result;
    if (!session || !result) return '';
    const isTimed = session.mode === 'timed';
    const finishText = session.finishReason === 'time-up'
      ? 'หมดเวลา ระบบส่งคำตอบที่มีให้อัตโนมัติแล้ว'
      : 'ส่งข้อสอบเรียบร้อยแล้ว คะแนนและผลการทำถูกบันทึกไว้ใน Learning Analytics';
    const correctCount = session.results.filter((entry) => entry.correct).length;
    const unansweredCount = session.results.filter((entry) => entry.answered === false).length;
    const wrongCount = Math.max(0, session.results.length - correctCount - unansweredCount);
    const review = session.reviewVisible
      ? '<section class="panel exam-result-review"><div class="panel-heading"><div><h3>เฉลยและตรวจสอบคำตอบ</h3>' +
        '<p>ตรวจดูคำตอบของคุณ พร้อมเฉลยและคำอธิบายของแต่ละข้อ</p></div></div><div class="exam-review-list">' +
        session.results.map((entry, index) => {
          const meta = getExamQuestionMeta(entry.question);
          return '<article class="exam-review-item"><div class="exam-review-heading"><b>' + (index + 1) + '. ' +
            escapeHTML(entry.question.prompt) + '</b><span class="exam-type-pill type-' + String(meta?.type || '').toLowerCase() + '">' +
            escapeHTML(EXAM_TYPE_LABELS[meta?.type] || 'ข้อสอบ') + '</span></div>' +
            renderExamFeedback(entry.question, { correct: entry.correct, selected: entry.selected, unanswered: entry.answered === false, showSelected: true }) +
            '</article>';
        }).join('') + '</div></section>'
      : '';
    const reviewButton = '<button class="btn btn-outline" data-action="exam-session-review-toggle">' +
      (session.reviewVisible ? 'ซ่อนเฉลยและคำตอบ' : 'ดูเฉลยและตรวจสอบคำตอบ') + '</button>';
    return '<div class="page-heading exam-result-page-heading"><div><div class="eyebrow">EXAM RESULT</div><h1>ผลการทำข้อสอบ</h1><p class="muted">' +
      escapeHTML(session.title) + '</p></div>' + renderExamSessionActionMenu(session, { resultPage: true }) + '</div>' +
      '<section class="panel study-result-panel"><div class="study-result-ring"><strong>' +
      result.percent + '%</strong><span>คะแนน</span></div><div><h2>' + result.score + ' จาก ' + result.total + ' ข้อ</h2>' +
      '<p>' + (isTimed ? escapeHTML(finishText) : 'ระบบบันทึกผลไว้ในประวัติและ Learning Analytics แล้ว') + '</p></div></section>' +
      '<section class="exam-result-summary" aria-label="สรุปผลการทำข้อสอบ">' +
      '<div class="exam-result-stat is-time"><span>เวลาที่ใช้</span><b>' + formatExamElapsed(session.elapsedSeconds) + '</b></div>' +
      '<div class="exam-result-stat is-correct"><span>ตอบถูก</span><b>' + correctCount + ' ข้อ</b></div>' +
      '<div class="exam-result-stat is-wrong"><span>ตอบผิด</span><b>' + wrongCount + ' ข้อ</b></div>' +
      '<div class="exam-result-stat is-unanswered"><span>ไม่ตอบ</span><b>' + unansweredCount + ' ข้อ</b></div>' +
      '</section>' +
      '<div class="exam-result-actions">' + reviewButton +
      '<button class="btn btn-primary" data-action="exam-session-restart">ทำชุดนี้อีกครั้ง</button></div>' +
      review;
  }

  function renderSavedQuestionReviewSession() {
    const session = activeExamSession;
    const question = session?.questions?.[0];
    if (!session || !question) return '';
    const meta = getExamQuestionMeta(question);
    if (!meta) return '';
    const result = session.results?.[0] || null;
    const savedFlags = getQuestionBookmark(question.id);
    const savedLabels = [
      savedFlags?.isBookmarked ? '★ Bookmark' : '',
      savedFlags?.markedForReview ? '↻ ต้องทบทวน' : ''
    ].filter(Boolean).join(' · ');
    const answerForm = result ? '' :
      '<form id="examQuestionAnswerForm" class="study-answer-form exam-answer-section saved-question-review-form" data-question-index="0">' +
      examAnswerForm(question, '', session.answers?.[0]) +
      '<button class="btn btn-primary" type="submit">ตรวจคำตอบ</button></form>';
    const feedback = result ? renderExamFeedback(question, result) : '';
    const completion = result
      ? '<div class="saved-question-review-complete"><p>ตรวจคำตอบแล้ว' +
        (session.savedWasMarkedForReview ? ' · ถอนเครื่องหมาย “ต้องทบทวน” แล้ว' : '') +
        (savedFlags?.isBookmarked ? ' · Bookmark ยังคงอยู่ในรายการที่บันทึกไว้' : '') +
        ' · ไม่บันทึกเป็นประวัติการสอบ</p></div>'
      : '<p class="saved-question-review-note">โหมดนี้ใช้ทบทวนเฉพาะข้อนี้เท่านั้น เมื่อกดตรวจคำตอบ ระบบจะถอนเฉพาะเครื่องหมาย “ต้องทบทวน” ส่วน Bookmark จะยังคงอยู่หากบันทึกไว้ และไม่นับเป็นประวัติการสอบ</p>';

    return '<div class="page-heading exam-page-heading saved-question-review-heading"><div>' +
      '<div class="eyebrow">SINGLE QUESTION REVIEW · ' + escapeHTML(EXAM_TYPE_LABELS[meta.type] || 'ข้อสอบ') + '</div>' +
      '<h1>ทบทวนรายข้อ</h1><p class="muted">' + escapeHTML(session.title) + ' · ' +
      (savedLabels ? 'เปิดจาก ' + escapeHTML(savedLabels) : 'ทบทวนข้อที่เลือก') + '</p></div>' +
      '<div class="exam-header-actions"><button type="button" class="btn btn-outline btn-small" data-action="exam-session-exit">← กลับไปรายการที่บันทึกไว้</button></div></div>' +
      '<section class="panel exam-single-question exam-question-combined saved-question-review-card"><div class="exam-question-combined-top"><div class="exam-single-question-top"><span>ข้อ 1 / 1 · ทบทวนเฉพาะข้อนี้</span>' +
      '<span class="exam-type-pill type-' + String(meta.type).toLowerCase() + '">' + escapeHTML(EXAM_TYPE_LABELS[meta.type]) + '</span></div>' +
      '<h2>' + escapeHTML(question.prompt) + '</h2></div><div class="exam-question-divider"></div>' +
      answerForm + feedback + completion + '</section>';
  }

  function renderExamSessionActionMenu(session, { resultPage = false } = {}) {
    const returnLabel = resultPage ? 'กลับไปหน้าข้อสอบ' : 'ออกจากข้อสอบ';
    const currentTheme = window.MedStudyFlowAppearance?.getResolvedTheme?.() ||
      (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
    const themeLabel = nextTheme === 'dark' ? '☾ Dark Mode' : '☀ Light Mode';
    return '<div class="exam-session-actions"><button type="button" class="exam-session-menu-toggle" data-action="exam-session-menu-toggle" aria-label="เมนูข้อสอบ" aria-expanded="' +
      Boolean(session.examMenuOpen) + '" aria-haspopup="true" title="เมนูข้อสอบ">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7.4 9.5h9.2L12 15.3z" fill="currentColor"/></svg></button>' +
      (session.examMenuOpen ? '<div id="examSessionMenu" class="exam-session-menu" role="menu"><button type="button" role="menuitem" data-action="exam-theme-toggle" aria-pressed="' +
        (currentTheme === 'dark' ? 'true' : 'false') + '">' + themeLabel + '</button><button type="button" role="menuitem" data-action="exam-fullscreen-toggle">' +
        (document.fullscreenElement ? 'ย่อหน้าจอ' : 'เต็มจอ') + '</button><button type="button" role="menuitem" data-action="exam-session-exit">' +
        returnLabel + '</button></div>' : '') + '</div>';
  }

  function renderExamSession() {
    const session = activeExamSession;
    if (!session) return '';
    if (session.reviewOnly) return renderSavedQuestionReviewSession();
    if (session.finished) return renderExamSessionResult();
    const isTimed = session.mode === 'timed';
    const question = session.questions[session.index];
    if (!question) return '';
    const meta = getExamQuestionMeta(question);
    if (!meta) return '';
    const prefix = isTimed ? 'exam-' + question.id : '';
    const result = session.results[session.index];
    const feedback = !isTimed && result ? renderExamFeedback(question, result) : '';
    const answerForm = (!result || isTimed)
      ? '<form id="examQuestionAnswerForm" class="study-answer-form exam-answer-section" data-question-index="' + session.index +
        '" data-answer-prefix="' + escapeHTML(prefix) + '">' +
        examAnswerForm(question, prefix, session.answers[session.index]) +
        (!isTimed ? '<button class="btn btn-primary" type="submit">ตรวจคำตอบ</button>' : '') + '</form>'
      : '';
    const headerActions = (isTimed
      ? '<div class="exam-countdown" id="examCountdown" role="timer" aria-live="off">' + formatExamTime(session.remainingSeconds) + '</div>'
      : '<div class="exam-countdown" id="practiceElapsedClock" role="timer" aria-label="เวลาที่ใช้ไปในโหมดฝึก" aria-live="off">' +
        formatExamTime(Math.floor(getPracticeElapsedMs(session) / 1000)) + '</div>') + renderExamSessionActionMenu(session);
    const questionBookmark = getQuestionBookmark(question.id);
    const questionFlags = '<div class="exam-question-flags">' +
      '<button type="button" class="btn btn-outline btn-small question-bookmark-button ' + (questionBookmark?.isBookmarked ? 'is-active' : '') + '" data-action="question-bookmark-toggle" data-id="' + escapeHTML(question.id) + '" aria-pressed="' + Boolean(questionBookmark?.isBookmarked) + '">' +
      (questionBookmark?.isBookmarked ? '★ Bookmark แล้ว' : '☆ Bookmark ข้อนี้') + '</button>' +
      '<button type="button" class="btn btn-outline btn-small question-review-button ' + (questionBookmark?.markedForReview ? 'is-active' : '') + '" data-action="exam-question-review-toggle" data-id="' + escapeHTML(question.id) + '" aria-pressed="' + Boolean(questionBookmark?.markedForReview) + '">' +
      (questionBookmark?.markedForReview ? '↻ ทำเครื่องหมายแล้ว' : '↻ ทำเครื่องหมายทบทวน') + '</button></div>';
    const navigation = '<div class="exam-question-controls">' +
      '<button type="button" class="btn btn-outline" data-action="exam-question-prev"' + (session.index === 0 ? ' disabled' : '') + '>← ย้อนกลับ</button>' +
      (session.index < session.questions.length - 1
        ? '<button type="button" class="btn btn-primary" data-action="exam-question-next">ข้อถัดไป →</button>'
        : '<button type="button" class="btn btn-primary" data-action="exam-session-submit">' + (isTimed ? 'ส่งข้อสอบและดูคะแนน →' : 'จบการทำข้อสอบและดูคะแนน →') + '</button>') +
      '</div>';
    return '<div class="page-heading exam-page-heading"><div><div class="eyebrow">' + (isTimed ? 'TIMED EXAM' : 'PRACTICE EXAM') +
      ' · ' + escapeHTML(EXAM_TYPE_LABELS[meta.type]) + '</div><h1>' + escapeHTML(session.title) + '</h1></div>' +
      '<div class="exam-header-actions">' + headerActions + '</div></div>' +
      renderExamProgress(session) +
      '<section class="panel exam-single-question exam-question-combined"><div class="exam-question-combined-top"><div class="exam-single-question-top"><span>ข้อ ' + (session.index + 1) +
      ' / ' + session.questions.length + '</span><span class="exam-type-pill type-' + meta.type.toLowerCase() + '">' +
      escapeHTML(EXAM_TYPE_LABELS[meta.type]) + '</span></div><h2>' + escapeHTML(question.prompt) + '</h2>' + questionFlags + '</div>' +
      '<div class="exam-question-divider"></div>' + answerForm + feedback + '</section>' +
      (session.showAllQuestions ? '' : renderExamAnnotationToolbar(session)) + navigation;
  }


  function renderExamAnnotationToolbar(session) {
    const tool = ['transform', 'pen', 'highlighter', 'eraser'].includes(session.annotationTool) ? session.annotationTool : 'transform';
    const color = /^#[0-9a-f]{6}$/i.test(String(session.annotationColor || '')) ? session.annotationColor : '#c36b63';
    const toolButton = (name, label, icon) =>
      '<button type="button" class="exam-annotation-tool-button ' + (tool === name ? 'is-active' : '') +
      '" data-action="exam-annotation-tool" data-tool="' + name + '" aria-label="' + label + '" title="' + label + '" aria-pressed="' + (tool === name) + '">' +
      icon + '</button>';
    const scratchpadRect = session.scratchpadRect || {
      left: Math.max(12, Math.min(Math.round(window.innerWidth * .25), window.innerWidth - Math.max(280, Math.round(window.innerWidth * .5)) - 12)),
      top: Math.max(12, Math.min(Math.round(window.innerHeight * .24), window.innerHeight - Math.max(210, Math.round(window.innerHeight * .46)) - 12)),
      width: Math.max(280, Math.round(window.innerWidth * .5)),
      height: Math.max(210, Math.round(window.innerHeight * .46))
    };
    const scratchpadStyle = 'left:' + Math.round(Number(scratchpadRect.left) || 12) + 'px;top:' +
      Math.round(Number(scratchpadRect.top) || 12) + 'px;width:' + Math.max(280, Math.round(Number(scratchpadRect.width) || 320)) +
      'px;height:' + Math.max(210, Math.round(Number(scratchpadRect.height) || 260)) + 'px;';
    let scratchpad = session.scratchpadOpen
      ? '<aside id="examScratchpadPanel" class="exam-scratchpad-panel' + (session.scratchpadMaximized ? ' is-maximized' : '') +
        '" style="' + (session.scratchpadMaximized ? '' : scratchpadStyle) + '" aria-label="กระดาษทด">' +
        '<header class="exam-scratchpad-titlebar" data-scratchpad-drag-handle><span><b>กระดาษทด</b><small>พื้นที่เขียนอิสระ</small></span>' +
        '<div><button type="button" data-action="exam-space-maximize" aria-label="' + (session.scratchpadMaximized ? 'คืนขนาดกระดาษทด' : 'ขยายกระดาษทดเต็มจอ') +
        '" title="' + (session.scratchpadMaximized ? 'คืนขนาด' : 'เต็มหน้าจอ') + '">' + (session.scratchpadMaximized ? '⤢' : '⛶') + '</button>' +
        '<button type="button" data-action="exam-space-close" aria-label="ปิดกระดาษทด" title="ปิด">×</button></div></header>' +
        '<div class="exam-scratchpad-paper">' +
        (session.scratchpadMaximized ? '<div class="exam-scratchpad-toolbar-dock"></div>' : '') +
        '<div class="exam-scratchpad-canvas-wrap"><canvas id="examScratchpadCanvas" aria-label="พื้นที่วาดเขียนบนกระดาษทด"></canvas></div></div></aside>'
      : '';
    const toolbarMarkup = '<section class="exam-annotation-toolbar" role="toolbar" aria-label="เครื่องมือเขียนบนข้อสอบ">' +
      '<div class="exam-annotation-tool-group">' +
      toolButton('transform', 'Transform', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16M12 4 9 7m3-3 3 3M12 20l-3-3m3 3 3-3M4 12l3-3m-3 3 3 3M20 12l-3-3m3 3-3 3"/></svg>') +
      toolButton('pen', 'Pen', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Z"/><path d="m14.8 5.7 3.5 3.5M3 22h18"/></svg>') +
      toolButton('highlighter', 'Highlighter', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 15 8.8-9a2 2 0 0 1 2.8 0l3.4 3.4a2 2 0 0 1 0 2.8L10 21H4v-6Z"/><path d="m8 11 5 5M3 21h18"/></svg>') +
      toolButton('eraser', 'Eraser', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 4 13 13-4 4H9L3 15a2 2 0 0 1 0-2.8L7 4Z"/><path d="m9 6 9 9M14 21h7"/></svg>') +
      '</div><div class="exam-annotation-tool-divider"></div><div class="exam-annotation-tool-group">' +
      '<button type="button" class="exam-annotation-tool-button exam-annotation-color-button" data-action="exam-annotation-color-open" aria-label="เลือกสีปากกาและไฮไลท์" title="เลือกสี">' +
      '<span class="exam-annotation-color-swatch" style="background:' + color + '"></span></button>' +
      '<button type="button" class="exam-annotation-tool-button exam-annotation-space-button ' + (session.scratchpadOpen ? 'is-active' : '') +
      '" data-action="exam-add-space" aria-pressed="' + Boolean(session.scratchpadOpen) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3.5h16v17H4zM8 8h8M8 12h8M8 16h5"/></svg><span>Add Space</span></button>' +
      '</div><input id="examAnnotationColorPicker" class="exam-annotation-color-input" type="color" value="' + color + '" aria-label="เลือกสีปากกาและไฮไลท์"></section>';
    const annotationCanvasMarkup = '<div id="examAnnotationCanvasHost" class="exam-annotation-canvas-host' + (tool === 'transform' ? '' : ' is-drawing') + '" aria-hidden="true"><canvas id="examAnnotationCanvas"></canvas></div>';
    if (session.scratchpadMaximized && session.scratchpadOpen) {
      const toolbarDockPlaceholder = '<div class="exam-scratchpad-toolbar-dock"></div>';
      if (scratchpad.includes(toolbarDockPlaceholder)) {
        scratchpad = scratchpad.replace(toolbarDockPlaceholder,
          '<div class="exam-scratchpad-toolbar-dock">' + toolbarMarkup + '</div>');
      }
    }
    return (session.scratchpadMaximized && session.scratchpadOpen ? '' : toolbarMarkup) +
      annotationCanvasMarkup + scratchpad;
  }

  function drawExamAnnotationStrokes(canvas, strokes) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    if (rect.width <= 0 || rect.height <= 0) return;
    const ratio = Math.max(1, Number(window.devicePixelRatio) || 1);
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    (Array.isArray(strokes) ? strokes : []).forEach((stroke) => {
      const points = Array.isArray(stroke?.points) ? stroke.points.filter((point) =>
        Number.isFinite(Number(point?.x)) && Number.isFinite(Number(point?.y))) : [];
      if (!points.length) return;
      const tool = stroke.tool || 'pen';
      context.save();
      context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      context.globalAlpha = tool === 'highlighter' ? .24 : 1;
      context.strokeStyle = stroke.color || '#c36b63';
      context.fillStyle = stroke.color || '#c36b63';
      context.lineWidth = Number(stroke.size) || (tool === 'highlighter' ? 18 : tool === 'eraser' ? 26 : 2.6);
      context.lineCap = 'round';
      context.lineJoin = 'round';
      if (points.length === 1) {
        context.beginPath();
        context.arc(Number(points[0].x) * width, Number(points[0].y) * height, context.lineWidth / 2, 0, Math.PI * 2);
        context.fill();
      } else {
        context.beginPath();
        context.moveTo(Number(points[0].x) * width, Number(points[0].y) * height);
        points.slice(1).forEach((point) => context.lineTo(Number(point.x) * width, Number(point.y) * height));
        context.stroke();
      }
      context.restore();
    });
  }

  function initializeExamAnnotationTools() {
    const session = activeExamSession;
    if (!session || session.finished || session.reviewOnly) return;
    session.annotationsByQuestion = session.annotationsByQuestion && typeof session.annotationsByQuestion === 'object'
      ? session.annotationsByQuestion : {};
    session.scratchpadStrokes = Array.isArray(session.scratchpadStrokes) ? session.scratchpadStrokes : [];
    const tool = ['transform', 'pen', 'highlighter', 'eraser'].includes(session.annotationTool) ? session.annotationTool : 'transform';
    session.annotationTool = tool;
    document.body.classList.toggle('exam-annotation-drawing', tool !== 'transform');
    const canvasHost = $('#examAnnotationCanvasHost');
    if (canvasHost) canvasHost.classList.toggle('is-drawing', tool !== 'transform');

    const attachCanvas = (canvas, scratchpad = false) => {
      if (!canvas) return;
      const getStrokes = () => {
        const current = activeExamSession;
        if (!current) return [];
        if (scratchpad) {
          current.scratchpadStrokes = Array.isArray(current.scratchpadStrokes) ? current.scratchpadStrokes : [];
          return current.scratchpadStrokes;
        }
        const question = current.questions?.[current.index];
        if (!question) return [];
        const key = String(question.id);
        current.annotationsByQuestion = current.annotationsByQuestion && typeof current.annotationsByQuestion === 'object'
          ? current.annotationsByQuestion : {};
        current.annotationsByQuestion[key] = Array.isArray(current.annotationsByQuestion[key]) ? current.annotationsByQuestion[key] : [];
        return current.annotationsByQuestion[key];
      };
      const redraw = () => drawExamAnnotationStrokes(canvas, getStrokes());
      if (!canvas.dataset.msfDrawingReady) {
        canvas.dataset.msfDrawingReady = 'true';
        canvas.addEventListener('pointerdown', (event) => {
          const current = activeExamSession;
          const activeTool = current?.annotationTool || 'transform';
          if (!current || current.finished || activeTool === 'transform' || (event.pointerType === 'mouse' && event.button !== 0)) return;
          const rect = canvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          event.preventDefault();
          event.stopPropagation();
          const points = [{ x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
            y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) }];
          const stroke = {
            tool: activeTool,
            color: current.annotationColor || '#c36b63',
            size: activeTool === 'highlighter' ? 18 : activeTool === 'eraser' ? 26 : 2.6,
            points
          };
          getStrokes().push(stroke);
          canvas.__msfActiveStroke = stroke;
          try { canvas.setPointerCapture(event.pointerId); } catch (error) {}
          redraw();
        });
        canvas.addEventListener('pointermove', (event) => {
          const stroke = canvas.__msfActiveStroke;
          if (!stroke) return;
          const rect = canvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          event.preventDefault();
          event.stopPropagation();
          stroke.points.push({
            x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
            y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
          });
          redraw();
        });
        const finishStroke = (event) => {
          if (!canvas.__msfActiveStroke) return;
          if (event?.cancelable) event.preventDefault();
          canvas.__msfActiveStroke = null;
          persistExamDraft(activeExamSession);
          schedulePendingCloudRenderFlush(180);
        };
        canvas.addEventListener('pointerup', finishStroke);
        canvas.addEventListener('pointercancel', finishStroke);
      }
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(redraw);
        observer.observe(canvas.parentElement || canvas);
        examAnnotationResizeObservers.push(observer);
      }
      redraw();
    };

    attachCanvas($('#examAnnotationCanvas'), false);
    const scratchpadPanel = $('#examScratchpadPanel');
    const scratchpadCanvas = $('#examScratchpadCanvas');
    if (scratchpadPanel && scratchpadCanvas) {
      attachCanvas(scratchpadCanvas, true);
      if (typeof ResizeObserver !== 'undefined') {
        const panelObserver = new ResizeObserver(() => {
          const current = activeExamSession;
          if (!current || current.scratchpadMaximized) return;
          const rect = scratchpadPanel.getBoundingClientRect();
          const previous = current.scratchpadRect || {};
          current.scratchpadRect = { ...previous, left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        });
        panelObserver.observe(scratchpadPanel);
        examAnnotationResizeObservers.push(panelObserver);
      }
      if (!scratchpadPanel.dataset.resizeSaveReady) {
        scratchpadPanel.dataset.resizeSaveReady = 'true';
        scratchpadPanel.addEventListener('pointerup', () => {
          const current = activeExamSession;
          if (!current || current.scratchpadMaximized) return;
          const rect = scratchpadPanel.getBoundingClientRect();
          current.scratchpadRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
          persistExamDraft(current);
        });
      }
      const beginScratchpadDrag = (dragSurface, transformOnly = false) => {
        if (!dragSurface || dragSurface.dataset.dragReady) return;
        dragSurface.dataset.dragReady = 'true';
        dragSurface.addEventListener('pointerdown', (event) => {
          const current = activeExamSession;
          if (!current || current.scratchpadMaximized ||
              (transformOnly && current.annotationTool !== 'transform') ||
              event.target.closest('button, .exam-annotation-toolbar') ||
              (event.pointerType === 'mouse' && event.button !== 0)) return;
          event.preventDefault();
          const rect = scratchpadPanel.getBoundingClientRect();
          const originX = event.clientX;
          const originY = event.clientY;
          const startLeft = rect.left;
          const startTop = rect.top;
          dragSurface.__msfActivePointerId = event.pointerId;
          try { dragSurface.setPointerCapture(event.pointerId); } catch (error) {}
          const move = (moveEvent) => {
            const left = Math.max(0, Math.min(Math.max(0, window.innerWidth - rect.width), startLeft + moveEvent.clientX - originX));
            const top = Math.max(0, Math.min(Math.max(0, window.innerHeight - rect.height), startTop + moveEvent.clientY - originY));
            scratchpadPanel.style.left = left + 'px';
            scratchpadPanel.style.top = top + 'px';
            scratchpadPanel.style.right = 'auto';
            scratchpadPanel.style.bottom = 'auto';
          };
          const end = () => {
            dragSurface.__msfActivePointerId = undefined;
            dragSurface.removeEventListener('pointermove', move);
            dragSurface.removeEventListener('pointerup', end);
            dragSurface.removeEventListener('pointercancel', end);
            const finalRect = scratchpadPanel.getBoundingClientRect();
            const latest = activeExamSession;
            if (latest && !latest.scratchpadMaximized) {
              latest.scratchpadRect = { left: finalRect.left, top: finalRect.top, width: finalRect.width, height: finalRect.height };
              persistExamDraft(latest);
            }
            schedulePendingCloudRenderFlush(180);
          };
          dragSurface.addEventListener('pointermove', move);
          dragSurface.addEventListener('pointerup', end);
          dragSurface.addEventListener('pointercancel', end);
        });
      };

      // The titlebar labelled "กระดาษทด" remains the drag handle in every tool mode.
      beginScratchpadDrag(scratchpadPanel.querySelector('[data-scratchpad-drag-handle]'));
      // Only Transform makes the entire paper surface draggable; drawing modes keep the canvas interactive.
      beginScratchpadDrag(scratchpadPanel.querySelector('.exam-scratchpad-paper'), true);
    }
  }

  function gradeExamQuestion(question, formData, namePrefix = '') {
    const meta = getExamQuestionMeta(question);
    const answerName = namePrefix ? namePrefix + '-answer' : 'examAnswer';
    if (!meta) return { correct: false, selected: null, answered: false };
    if (meta.type === 'MCQ') {
      const raw = String(formData.get(answerName) || '');
      if (!raw) return { correct: false, selected: null, answered: false };
      const selected = Number(raw);
      const answered = Number.isInteger(selected) && selected >= 0 && selected < question.options.length;
      return { correct: answered && selected === Number(question.answer), selected, answered };
    }
    if (meta.type === 'TRUE_FALSE') {
      const raw = String(formData.get(answerName) || '');
      if (raw !== '0' && raw !== '1') return { correct: false, selected: null, answered: false };
      const selected = Number(raw);
      return { correct: selected === Number(question.answer), selected, answered: true };
    }
    if (meta.type === 'MATCHING') {
      const data = matchingDataForQuestion(question);
      if (!data) return { correct: false, selected: null, answered: false };
      const selected = {};
      data.left.forEach((left) => {
        const fieldName = namePrefix ? namePrefix + '-match-' + left.id : 'match-' + left.id;
        selected[left.id] = String(formData.get(fieldName) || '');
      });
      const answered = data.left.every((left) => Boolean(selected[left.id]));
      return {
        correct: answered && data.left.every((left) => selected[left.id] === data.pairs[left.id]),
        selected, answered
      };
    }
    const raw = String(formData.get(answerName) || '').trim();
    if (!raw) return { correct: false, selected: null, answered: false };
    const accepted = Array.isArray(question.options) ? question.options : [];
    return {
      correct: accepted.some((answer) => normalizeStudyAnswer(answer) === normalizeStudyAnswer(raw)),
      selected: raw, answered: true
    };
  }

  function gradeStoredExamAnswer(question, selected) {
    const meta = getExamQuestionMeta(question);
    if (!meta || selected === null || selected === undefined || selected === '') {
      return { correct: false, selected: selected ?? null, answered: false };
    }
    if (meta.type === 'MCQ') {
      const value = Number(selected);
      const answered = Number.isInteger(value) && value >= 0 && value < question.options.length;
      return { correct: answered && value === Number(question.answer), selected: answered ? value : null, answered };
    }
    if (meta.type === 'TRUE_FALSE') {
      if (selected !== 0 && selected !== 1 && selected !== '0' && selected !== '1') {
        return { correct: false, selected: null, answered: false };
      }
      const value = Number(selected);
      return { correct: value === Number(question.answer), selected: value, answered: true };
    }
    if (meta.type === 'MATCHING') {
      const data = matchingDataForQuestion(question);
      if (!data || typeof selected !== 'object' || Array.isArray(selected)) {
        return { correct: false, selected: selected ?? {}, answered: false };
      }
      const answer = {};
      data.left.forEach((left) => { answer[left.id] = String(selected[left.id] || ''); });
      const answered = data.left.every((left) => Boolean(answer[left.id]));
      return {
        correct: answered && data.left.every((left) => answer[left.id] === data.pairs[left.id]),
        selected: answer,
        answered
      };
    }
    const raw = String(selected).trim();
    if (!raw) return { correct: false, selected: null, answered: false };
    const accepted = Array.isArray(question.options) ? question.options : [];
    return {
      correct: accepted.some((answer) => normalizeStudyAnswer(answer) === normalizeStudyAnswer(raw)),
      selected: raw,
      answered: true
    };
  }

  function captureExamQuestionDraft(target) {
    const form = target?.closest?.('#examQuestionAnswerForm');
    const session = activeExamSession;
    if (!form || !session || session.finished) return;
    const index = Number(form.dataset.questionIndex);
    if (!Number.isInteger(index) || index < 0 || index >= session.questions.length) return;
    const question = session.questions[index];
    const prefix = form.dataset.answerPrefix || '';
    const graded = gradeExamQuestion(question, new FormData(form), prefix);
    session.answers[index] = graded.selected;
    session.answerStatus[index] = graded.answered;
    updateExamProgressUI(session);
    persistExamDraft(session);
  }

  function updateExamProgressUI(session) {
    if (!session) return;
    const answeredCount = session.answerStatus.filter(Boolean).length;
    const total = session.questions.length || 1;
    const percent = Math.round(answeredCount / total * 100);
    const count = $('#examAnsweredCount');
    const percentLabel = $('#examProgressPercent');
    const fill = $('#examProgressFill');
    if (count) count.textContent = answeredCount + ' / ' + session.questions.length + ' ข้อที่ตอบแล้ว';
    if (percentLabel) percentLabel.textContent = percent + '%';
    if (fill) fill.style.width = percent + '%';
    const progress = $('.exam-progress-track');
    if (progress) progress.setAttribute('aria-valuenow', String(percent));
    $$('.exam-question-jump').forEach((button) => {
      const index = Number(button.dataset.index);
      button.classList.toggle('is-answered', Boolean(session.answerStatus[index]));
      button.classList.toggle('is-started', session.answers[index] !== null && session.answers[index] !== undefined && session.answers[index] !== '');
      button.classList.toggle('is-reviewed', Boolean(session.results[index]));
    });
  }

  function renderExamProgress(session) {
    const total = session.questions.length;
    const answeredCount = session.answerStatus.filter(Boolean).length;
    const percent = total ? Math.round(answeredCount / total * 100) : 0;
    const pageSize = 10;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const requestedPage = Number(session.questionNavPage);
    const initialPage = Number.isInteger(requestedPage) ? requestedPage : Math.floor(session.index / pageSize);
    const page = Math.max(0, Math.min(pageCount - 1, initialPage));
    session.questionNavPage = page;
    const firstIndex = page * pageSize;
    const lastIndex = Math.min(total, firstIndex + pageSize);
    const renderJumpButton = (question, index, extraClass = '') => {
      const bookmark = getQuestionBookmark(question.id);
      const bookmarked = Boolean(bookmark?.isBookmarked);
      const classes = [
        'exam-question-jump',
        extraClass,
        bookmark?.markedForReview ? 'is-marked-for-review' : '',
        bookmarked ? 'is-bookmarked' : '',
        index === session.index ? 'is-current' : '',
        session.answerStatus[index] ? 'is-answered' : '',
        session.answers[index] !== null && session.answers[index] !== undefined && session.answers[index] !== '' ? 'is-started' : '',
        session.results[index] ? 'is-reviewed' : ''
      ].filter(Boolean).join(' ');
      return '<button type="button" class="' + classes + '" data-action="exam-question-jump" data-index="' + index +
        '" aria-label="ไปข้อที่ ' + (index + 1) + (bookmarked ? ' มี Bookmark' : '') + '"' +
        (index === session.index ? ' aria-current="page"' : '') + '><span class="exam-question-jump-number">' + (index + 1) +
        '</span>' + (bookmarked ? '<span class="exam-question-star" aria-hidden="true">★</span>' : '') + '</button>';
    };
    const buttons = session.questions.slice(firstIndex, lastIndex)
      .map((question, offset) => renderJumpButton(question, firstIndex + offset)).join('');
    const pickerButtons = session.showAllQuestions
      ? session.questions.map((question, index) => renderJumpButton(question, index, 'exam-question-picker-jump')).join('')
      : '';
    const picker = session.showAllQuestions
      ? '<div class="exam-question-picker-backdrop" data-exam-question-picker-backdrop>' +
        '<section class="exam-question-picker-modal" role="dialog" aria-modal="true" aria-labelledby="examQuestionPickerTitle">' +
        '<div class="exam-question-picker-head"><div><h2 id="examQuestionPickerTitle">เลือกหมายเลขข้อสอบ</h2><p>ทั้งหมด ' + total + ' ข้อ · เลือกข้อที่ต้องการไปได้ทันที</p></div>' +
        '<button type="button" class="exam-question-picker-close" data-action="exam-question-picker-close" aria-label="ปิดหน้าต่าง">×</button></div>' +
        '<div class="exam-question-picker-grid">' + pickerButtons + '</div>' +
        '<div class="exam-navigation-legend"><span><i class="legend-current"></i> ข้อปัจจุบัน</span>' +
        '<span><i class="legend-answered"></i> ตอบแล้ว</span><span><i class="legend-review"></i> ต้องทบทวน</span><span><i class="legend-empty"></i> ยังไม่ได้ตอบ</span></div>' +
        '</section></div>'
      : '';
    return '<section class="exam-navigation-panel"><div class="exam-progress-head">' +
      '<b id="examAnsweredCount">' + answeredCount + ' / ' + total + ' ข้อที่ตอบแล้ว</b></div>' +
      '<div class="exam-progress-track" role="progressbar" aria-label="ความคืบหน้าการตอบข้อสอบ" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + percent + '">' +
      '<span id="examProgressFill" style="width:' + percent + '%"></span></div>' +
      '<div class="exam-progress-percent"><b id="examProgressPercent">' + percent + '%</b></div>' +
      '<div class="exam-question-number-row">' +
      '<button type="button" class="exam-question-page-button" data-action="exam-question-page-prev" aria-label="ชุดก่อนหน้า"' + (page === 0 ? ' disabled' : '') + '>‹</button>' +
      '<div class="exam-question-grid">' + buttons + '</div>' +
      '<button type="button" class="exam-question-page-button" data-action="exam-question-page-next" aria-label="ชุดถัดไป"' + (page >= pageCount - 1 ? ' disabled' : '') + '>›</button>' +
      '<span class="exam-question-page-indicator" aria-live="polite">' + (page + 1) + ' / ' + pageCount + '</span>' +
      '<button type="button" class="exam-question-picker-button" data-action="exam-question-picker-open" aria-label="ดูข้อทั้งหมด" title="ดูข้อทั้งหมด"><span class="exam-question-picker-icon" aria-hidden="true"><i></i><i></i><i></i><i></i></span></button>' +
      '</div>' +
      '<div class="exam-navigation-legend"><span><i class="legend-current"></i> ข้อปัจจุบัน</span>' +
      '<span><i class="legend-answered"></i> ตอบแล้ว</span><span><i class="legend-review"></i> ต้องทบทวน</span><span><i class="legend-empty"></i> ยังไม่ได้ตอบ</span></div></section>' +
      picker;
  }

  function captureCurrentExamQuestionDraft() {
    const form = $('#examQuestionAnswerForm');
    if (form) captureExamQuestionDraft(form);
  }

  function finishPracticeExam() {
    const session = activeExamSession;
    if (!session || session.reviewOnly || session.mode === 'timed' || session.finished) return;
    captureCurrentExamQuestionDraft();
    session.results = session.questions.map((question, index) => {
      const existing = session.results[index];
      if (existing) return existing;
      const graded = gradeStoredExamAnswer(question, session.answers[index]);
      return { question, correct: graded.correct, selected: graded.selected, answered: graded.answered };
    });
    saveExamSessionResult();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function finishTimedExam(reason = 'submitted') {
    const session = activeExamSession;
    if (!session || session.mode !== 'timed' || session.finished) return;
    captureCurrentExamQuestionDraft();
    session.results = session.questions.map((question, index) => {
      const graded = gradeStoredExamAnswer(question, session.answers[index]);
      return { question, correct: graded.correct, selected: graded.selected, answered: graded.answered };
    });
    session.finishReason = reason;
    saveExamSessionResult();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (reason === 'time-up') toast('หมดเวลาแล้ว ระบบส่งข้อสอบและบันทึกคะแนนให้อัตโนมัติ');
  }

  function submitExamAnswer(formData) {
    const session = activeExamSession;
    if (!session || session.mode === 'timed' || session.finished) return;
    const index = session.index;
    const question = session.questions[index];
    if (!question || session.results[index]) return;
    const result = gradeExamQuestion(question, formData);
    if (!result.answered) { toast('กรุณาตอบคำถามก่อนตรวจคำตอบ'); return; }
    session.answers[index] = result.selected;
    session.answerStatus[index] = true;
    session.results[index] = { question, correct: result.correct, selected: result.selected, answered: true };
    if (session.reviewOnly) {
      const clearedReviewFlag = clearSavedReviewFlag(question.id);
      const bookmarkRemains = Boolean(getQuestionBookmark(question.id)?.isBookmarked);
      render();
      toast(clearedReviewFlag
        ? (bookmarkRemains ? 'ตรวจคำตอบแล้ว · ถอน “ต้องทบทวน” และเก็บ Bookmark ไว้แล้ว' : 'ตรวจคำตอบแล้ว · ถอน “ต้องทบทวน” ออกแล้ว')
        : 'ตรวจคำตอบเรียบร้อยแล้ว');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    persistExamDraft(session);
    render();
  }

  function handleStudyMatching(action, cardId) {
    const session = activeStudySession;
    if (!session || session.mode !== 'matching' || session.matchedIds.includes(cardId)) return;
    if (action === 'study-match-term') session.selectedTermId = cardId;
    if (action === 'study-match-definition') session.selectedDefinitionId = cardId;
    if (session.selectedTermId && session.selectedDefinitionId) {
      if (session.selectedTermId === session.selectedDefinitionId) {
        if (!session.matchedIds.includes(session.selectedTermId)) session.matchedIds.push(session.selectedTermId);
      } else {
        session.mistakes += 1;
        [session.selectedTermId, session.selectedDefinitionId].forEach((id) => {
          if (!session.failedIds.includes(id)) session.failedIds.push(id);
        });
      }
      session.selectedTermId = null;
      session.selectedDefinitionId = null;
      if (session.matchedIds.length === session.cards.length) saveStudySessionResult();
    }
    render();
  }

  function renderStudySessionResult() {
    const session = activeStudySession;
    if (!session) return '';
    const result = session.result || null;
    const isFlashcards = session.mode === 'flashcards';
    const score = result ? result.score : session.knownIds?.length || 0;
    const total = result ? result.total : (isFlashcards ? session.reviewedCount : session.cards.length);
    const percent = total ? Math.round(score / total * 100) : 0;
    const reviewSummary = isFlashcards
      ? 'ทบทวนแล้ว ' + total + ' ใบ · จำได้ดี ' + score + ' ใบ · อีก ' + Math.max(0, total - score) + ' ใบถูกจัดรอบทบทวนตามคะแนนที่เลือก'
      : 'ผลการฝึกถูกบันทึกในประวัติและ Learning Analytics แล้ว';
    return '<div class="page-heading"><div><div class="eyebrow">STUDY SESSION COMPLETE</div><h1>จบการทบทวนแล้ว</h1><p class="muted">' + escapeHTML(session.title) + '</p></div></div>' +
      '<section class="panel study-result-panel"><div class="study-result-ring"><strong>' + (isFlashcards ? score + ' / ' + total : percent + '%') + '</strong><span>' + (isFlashcards ? 'จำได้ดี' : 'คะแนน') + '</span></div><div><h2>' + (isFlashcards ? 'บันทึกรอบทบทวนแล้ว' : score + ' จาก ' + total + ' ข้อ') + '</h2><p>' + escapeHTML(reviewSummary) + '</p></div></section>' +
      '<div class="study-result-actions"><button class="btn btn-outline" data-action="study-session-restart">ทบทวนอีกครั้ง</button><button class="btn btn-primary" data-action="study-session-exit">กลับชุดการเรียน</button></div>';
  }

  function getQuizTopics(subjectId = '') {
    const topics = getLegacyQuestions().filter((question) => !subjectId || question.subjectId === subjectId).map((question) => String(question.topic || 'ไม่ระบุบท').trim() || 'ไม่ระบุบท');
    return [...new Set(topics)].sort((a, b) => a.localeCompare(b, 'th'));
  }
  function topicOptionsHtml(subjectId = '') {
    return '<option value="">ทุกบท / ทุกหัวข้อ</option>' + getQuizTopics(subjectId).map((topic) => `<option value="${escapeHTML(topic)}">${escapeHTML(topic)}</option>`).join('');
  }
  function getWrongQuestionPool() {
    const latestOutcome = new Map();
    [...state.attempts].sort((a,b) => Number(a.createdAt || 0)-Number(b.createdAt || 0)).forEach((attempt) => {
      if (!Array.isArray(attempt.details)) return;
      attempt.details.forEach((detail) => {
        const questionId = String(detail?.questionId || '');
        if (!questionId || typeof detail.correct !== 'boolean') return;
        latestOutcome.set(questionId, detail.correct);
      });
    });
    return [...latestOutcome.entries()].filter(([, correct]) => correct === false)
      .map(([questionId]) => getLegacyQuestions().find((question) => String(question.id) === questionId)).filter(Boolean);
  }
  function groupQuestionsByTopic(questions) {
    const groups = new Map();
    questions.forEach((question) => {
      const subjectId = question.subjectId || '';
      const topic = String(question.topic || 'ไม่ระบุบท').trim() || 'ไม่ระบุบท';
      const key = subjectId + '::' + topic;
      if (!groups.has(key)) groups.set(key, { subjectId, topic, questions: [] });
      groups.get(key).questions.push(question);
    });
    return [...groups.values()].sort((a,b) => subjectName(a.subjectId).localeCompare(subjectName(b.subjectId),'th') || a.topic.localeCompare(b.topic,'th'));
  }
  function renderQuestionGroups(groups, emptyMessage) {
    if (!groups.length) return `<div class="inline-empty">${emptyMessage}</div>`;
    return `<div class="topic-group-list">${groups.map((group) => `<article class="topic-group"><div class="topic-group-heading"><div><span class="topic-subject">${escapeHTML(subjectName(group.subjectId))}</span><b>${escapeHTML(group.topic)}</b></div><span class="count-pill">${group.questions.length} ข้อ</span></div><div class="question-bank">${group.questions.map((question) => `<article class="bank-row"><div class="bank-type">Q</div><div class="bank-content"><b>${escapeHTML(question.prompt)}</b><small>คำถามในบท ${escapeHTML(group.topic)}</small></div><button class="icon-button danger-hover" data-action="delete-question" data-id="${escapeHTML(question.id)}" title="ลบข้อสอบ" aria-label="ลบข้อสอบ">×</button></article>`).join('')}</div></article>`).join('')}</div>`;
  }

  const PDF_MAX_BYTES = 25 * 1024 * 1024;
  const PDF_MAX_PAGES = 60;
  const PDF_MAX_TEXT_CHARS = 60000;
  const PDFJS_VERSION = '3.11.174';

  function renderPdfImportPanel() {
    const subjectOptionsHtml = '<option value="">ไม่ระบุรายวิชา</option>' + state.subjects.map((subject) =>
      `<option value="${escapeHTML(subject.id)}" ${pdfImportContext.subjectId === subject.id ? 'selected' : ''}>${escapeHTML(subject.name)}</option>`
    ).join('');
    const statusText = pdfImportContext.text
      ? 'อ่านแล้ว: ' + pdfImportContext.filename + ' · ' + pdfImportContext.pagesRead + '/' + pdfImportContext.totalPages + ' หน้า · ' + pdfImportContext.text.length.toLocaleString('th-TH') + ' ตัวอักษร'
      : 'รองรับ PDF ที่มีข้อความเลือกได้ ขนาดไม่เกิน 25 MB และอ่านได้สูงสุด 60 หน้า';
    const previewText = pdfImportContext.text ? pdfImportContext.text.slice(0, 4000) : '';
    return `<section class="panel pdf-import-panel">
      <div class="panel-heading"><div><h3>สร้างข้อสอบจาก PDF</h3><p>อ่านเอกสารในเบราว์เซอร์ แล้วใช้ AI ช่วยร่างข้อสอบก่อนตรวจแก้และบันทึก</p></div><span class="panel-icon">PDF</span></div>
      <div class="pdf-privacy-note"><b>ความเป็นส่วนตัว:</b> ไฟล์ PDF จะถูกอ่านในเบราว์เซอร์และไม่ถูกอัปโหลดไปยัง MT StudyFlow หรือ Supabase อัตโนมัติ การนำข้อความไปให้ AI ต้องกดคัดลอก Prompt แล้ววางในเครื่องมือ AI ที่คุณเลือกเอง</div>
      <div class="pdf-step-grid">
        <div class="pdf-step">
          <span class="pdf-step-number">01</span><h4>เลือกเอกสารและอ่านข้อความ</h4>
          <label>ไฟล์เอกสาร PDF<input type="file" id="pdfSourceFile" accept=".pdf,application/pdf"></label>
          <div class="form-two">
            <label>รายวิชา <select id="pdfSubjectId">${subjectOptionsHtml}</select></label>
            <label>จำนวนข้อที่ต้องการ <select id="pdfQuestionCount"><option value="5">5 ข้อ</option><option value="10">10 ข้อ</option><option value="15">15 ข้อ</option><option value="20">20 ข้อ</option></select></label>
          </div>
          <label>บท / หัวข้อ <input id="pdfTopic" maxlength="80" value="${escapeHTML(pdfImportContext.topic)}" placeholder="เช่น RBC Morphology" /></label>
          <button type="button" class="btn btn-primary" data-action="pdf-extract" ${pdfExtracting ? 'disabled' : ''}>${pdfExtracting ? 'กำลังอ่าน PDF...' : 'อ่านข้อความจาก PDF'}</button>
          <p id="pdfImportStatus" class="pdf-status" aria-live="polite">${escapeHTML(statusText)}</p>
          <label>ตัวอย่างข้อความที่อ่านได้ <textarea id="pdfExtractedPreview" rows="5" readonly placeholder="ข้อความจาก PDF จะแสดงที่นี่">${escapeHTML(previewText)}</textarea></label>
          <button type="button" class="btn btn-outline" data-action="pdf-copy-prompt" ${pdfImportContext.text ? '' : 'disabled'}>คัดลอก Prompt สำหรับ AI</button>
          <textarea id="pdfPromptOutput" class="pdf-prompt-output" rows="5" readonly ${pdfPromptText ? "" : "hidden"}>${escapeHTML(pdfPromptText)}</textarea>
        </div>
        <div class="pdf-step">
          <span class="pdf-step-number">02</span><h4>ให้ AI ช่วยร่างข้อสอบ</h4>
          <ol class="pdf-instructions"><li>กดคัดลอก Prompt หลังอ่าน PDF เสร็จ</li><li>เปิด ChatGPT หรือ AI ที่คุณใช้งาน แล้ววาง Prompt</li><li>คัดลอกผลลัพธ์ JSON ที่ AI ส่งกลับมา</li><li>นำ JSON มาวางในช่องด้านล่างเพื่อตรวจสอบ</li></ol>
          <label>วางผลลัพธ์ JSON จาก AI <textarea id="pdfAiJson" rows="10" placeholder='{"questions":[{"topic":"บทที่ 1","prompt":"คำถาม...","options":["A","B","C","D"],"answer":0,"explanation":"เหตุผล..."}]}'></textarea></label>
          <button type="button" class="btn btn-primary" data-action="pdf-parse-json">ตรวจสอบ JSON และสร้างแบบร่าง</button>
          <p class="field-hint">answer ใช้เลข 0–3 (0 = A, 1 = B, 2 = C, 3 = D) หรือ A–D ก็ได้ ระบบจะตรวจรูปแบบก่อนแสดงแบบร่าง</p>
        </div>
      </div>
      ${renderPdfDraftReview()}
    </section>`;
  }

  function renderPdfDraftReview() {
    if (!pdfDraftQuestions.length) return '';
    const included = pdfDraftQuestions.filter((question) => question.include).length;
    return `<div class="pdf-review-area">
      <div class="panel-heading"><div><h3>03 ตรวจแก้ก่อนบันทึก</h3><p>ตรวจความถูกต้องของเนื้อหา ตัวเลือก และเฉลยทุกข้อก่อนนำเข้าคลัง</p></div><span class="count-pill">${included}/${pdfDraftQuestions.length} ข้อที่เลือก</span></div>
      <div class="pdf-draft-list">${pdfDraftQuestions.map((question, index) => `<article class="pdf-draft-card">
        <div class="pdf-draft-top"><label class="pdf-include"><input type="checkbox" data-pdf-index="${index}" data-pdf-field="include" ${question.include ? 'checked' : ''}> นำเข้าข้อนี้</label><span class="question-number">DRAFT ${index + 1}</span><button type="button" class="icon-button danger-hover" data-action="pdf-remove-draft" data-id="${index}" title="นำข้อนี้ออก">×</button></div>
        <label>บท / หัวข้อ <input data-pdf-index="${index}" data-pdf-field="topic" maxlength="80" value="${escapeHTML(question.topic)}"></label>
        <label>โจทย์ <textarea data-pdf-index="${index}" data-pdf-field="prompt" rows="2" maxlength="500">${escapeHTML(question.prompt)}</textarea></label>
        <div class="option-fields">${question.options.map((option, optionIndex) => `<label>ตัวเลือก ${String.fromCharCode(65 + optionIndex)} <input data-pdf-index="${index}" data-pdf-field="option${optionIndex}" maxlength="240" value="${escapeHTML(option)}"></label>`).join('')}</div>
        <div class="form-two">
          <label>เฉลยที่ถูกต้อง <select data-pdf-index="${index}" data-pdf-field="answer">${[0,1,2,3].map((value) => `<option value="${value}" ${question.answer === value ? 'selected' : ''}>${String.fromCharCode(65+value)}</option>`).join('')}</select></label>
          <label>คำอธิบายเฉลย <textarea data-pdf-index="${index}" data-pdf-field="explanation" rows="2" maxlength="600">${escapeHTML(question.explanation)}</textarea></label>
        </div>
      </article>`).join('')}</div>
      <div class="pdf-review-actions"><button type="button" class="btn btn-primary" data-action="pdf-save-drafts" ${included ? '' : 'disabled'}>บันทึกข้อที่เลือกเข้า QuizGen</button><button type="button" class="btn btn-outline" data-action="pdf-clear-drafts">ยกเลิกร่างทั้งหมด</button></div>
    </div>`;
  }

  async function extractPdfText() {
    const fileInput = $('#pdfSourceFile');
    const file = fileInput?.files?.[0];
    const status = $('#pdfImportStatus');
    const preview = $('#pdfExtractedPreview');
    const button = $('[data-action="pdf-extract"]', $('#pageContent'));
    if (!file) { toast('กรุณาเลือกไฟล์ PDF ก่อน'); return; }
    if (!(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      toast('รองรับเฉพาะไฟล์ PDF'); return;
    }
    if (file.size > PDF_MAX_BYTES) { toast('ไฟล์ใหญ่เกิน 25 MB กรุณาเลือกไฟล์ที่เล็กกว่า'); return; }
    if (!window.pdfjsLib?.getDocument) {
      if (status) status.textContent = 'โหลดตัวอ่าน PDF ไม่สำเร็จ กรุณารีเฟรชหน้าเว็บขณะออนไลน์แล้วลองอีกครั้ง';
      return;
    }

    pdfExtracting = true;
    if (button) { button.disabled = true; button.textContent = 'กำลังอ่าน PDF...'; }
    if (status) status.textContent = 'กำลังเปิดเอกสาร...';
    if (preview) preview.value = '';
    pdfImportContext = { text: '', filename: '', topic: '', subjectId: '', requestedCount: 5, pagesRead: 0, totalPages: 0 };
    pdfPromptText = '';

    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.js`;
      const data = new Uint8Array(await file.arrayBuffer());
      const loadingTask = window.pdfjsLib.getDocument({ data });
      const pdf = await loadingTask.promise;
      const pagesToRead = Math.min(pdf.numPages, PDF_MAX_PAGES);
      const pageTexts = [];
      let emptyPages = 0;
      let extracted = '';

      for (let pageNumber = 1; pageNumber <= pagesToRead; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const pageText = content.items.map((item) => {
          if (typeof item.str !== 'string') return '';
          return item.str + (item.hasEOL ? '\n' : ' ');
        }).join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        if (!pageText) emptyPages += 1;
        const pageBlock = `\n\n--- หน้า ${pageNumber} ---\n${pageText}`;
        const remaining = PDF_MAX_TEXT_CHARS - extracted.length;
        if (remaining <= 0) break;
        extracted += pageBlock.slice(0, remaining);
        pageTexts.push(pageNumber);
        if (extracted.length >= PDF_MAX_TEXT_CHARS) break;
        if (status && pageNumber % 5 === 0) status.textContent = `กำลังอ่านหน้า ${pageNumber}/${pagesToRead}...`;
      }
      await pdf.destroy();

      if (!extracted.trim() || extracted.replace(/[^\p{L}\p{N}]/gu, '').length < 80) {
        throw new Error('ไม่พบข้อความที่อ่านได้เพียงพอ ไฟล์นี้อาจเป็น PDF สแกนภาพซึ่งยังไม่รองรับ OCR');
      }

      pdfImportContext = {
        text: extracted,
        filename: file.name,
        topic: String($('#pdfTopic')?.value || '').trim(),
        subjectId: String($('#pdfSubjectId')?.value || ''),
        requestedCount: Number($('#pdfQuestionCount')?.value || 5),
        pagesRead: pageTexts.length,
        totalPages: pdf.numPages
      };
      if (preview) preview.value = extracted;
      const notes = [
        `อ่านได้ ${pageTexts.length}/${pdf.numPages} หน้า`,
        `${extracted.length.toLocaleString('th-TH')} ตัวอักษร`,
        emptyPages ? `มี ${emptyPages} หน้าที่ไม่พบข้อความ` : '',
        pdf.numPages > PDF_MAX_PAGES ? `จำกัดการอ่านไว้ ${PDF_MAX_PAGES} หน้าแรก` : '',
        extracted.length >= PDF_MAX_TEXT_CHARS ? 'ข้อความยาวเกินขีดจำกัด จึงตัดส่วนท้ายออก' : ''
      ].filter(Boolean);
      if (status) status.textContent = `อ่าน PDF สำเร็จ: ${file.name} · ${notes.join(' · ')}`;
      const promptOutput = $('#pdfPromptOutput');
      if (promptOutput) promptOutput.hidden = true;
      toast('อ่าน PDF สำเร็จแล้ว');
    } catch (error) {
      console.error('PDF text extraction failed:', error);
      if (status) status.textContent = error.message || 'อ่าน PDF ไม่สำเร็จ';
      if (preview) preview.value = '';
      toast('อ่าน PDF ไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด'));
    } finally {
      pdfExtracting = false;
      if (button) { button.disabled = false; button.textContent = 'อ่านข้อความจาก PDF'; }
    }
  }

  function buildPdfQuizPrompt() {
    if (!pdfImportContext.text) return '';
    const subject = state.subjects.find((item) => item.id === pdfImportContext.subjectId);
    const topic = pdfImportContext.topic || 'ระบุบท/หัวข้อจากเนื้อหา';
    return [
      'ช่วยสร้างข้อสอบเพื่อการเรียนจากข้อความในเอกสารที่ให้ไว้เท่านั้น',
      `ชื่อไฟล์: ${pdfImportContext.filename}`,
      `รายวิชา: ${subject?.name || 'ไม่ระบุ'}`,
      `บท/หัวข้อ: ${topic}`,
      `จำนวนข้อเป้าหมาย: ${pdfImportContext.requestedCount} ข้อ`,
      '',
      'ข้อกำหนด:',
      '1. สร้างข้อสอบปรนัย 4 ตัวเลือก ภาษาไทย โดยคงศัพท์เทคนิคภาษาอังกฤษที่จำเป็น',
      '2. ใช้เฉพาะข้อมูลที่มีอยู่ในข้อความต้นฉบับ ห้ามแต่งข้อเท็จจริงเพิ่ม หากเนื้อหาไม่พอให้สร้างน้อยกว่าจำนวนเป้าหมาย',
      '3. แต่ละข้อมีคำตอบที่ถูกต้องเพียงข้อเดียว ตัวเลือกต้องสมเหตุสมผลและไม่ซ้ำกัน',
      '4. เขียนโจทย์และตัวเลือกใหม่ด้วยถ้อยคำของตนเอง ไม่คัดลอกข้อความยาวจากเอกสาร',
      '5. ใส่คำอธิบายเฉลยสั้น ๆ ที่อ้างอิงแนวคิดจากเอกสาร',
      '6. กระจายคำถามให้ครอบคลุมเนื้อหาสำคัญ ไม่ถามซ้ำประเด็นเดิม',
      '7. ตอบกลับเป็น JSON เท่านั้น ห้ามใส่ Markdown หรือข้อความเกริ่นนำ',
      '',
      'รูปแบบ JSON ที่ต้องส่งกลับ:',
      '{"questions":[{"topic":"ชื่อบท/หัวข้อ","prompt":"โจทย์","options":["ตัวเลือก A","ตัวเลือก B","ตัวเลือก C","ตัวเลือก D"],"answer":0,"explanation":"คำอธิบายเฉลย"}]}',
      'answer ต้องเป็นเลข 0 ถึง 3 โดย 0=A, 1=B, 2=C, 3=D',
      '',
      'ข้อความจาก PDF:',
      pdfImportContext.text
    ].join('\n');
  }

  async function copyPdfPrompt() {
    const prompt = buildPdfQuizPrompt();
    if (!prompt) { toast('กรุณาอ่าน PDF ให้สำเร็จก่อน'); return; }
    pdfPromptText = prompt;
    const output = $('#pdfPromptOutput');
    if (output) { output.value = prompt; output.hidden = false; }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(prompt);
      } else if (output) {
        output.focus();
        output.select();
        if (!document.execCommand('copy')) throw new Error('เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ');
      } else {
        throw new Error('ไม่พบช่อง Prompt สำหรับคัดลอก');
      }
      toast('คัดลอก Prompt แล้ว นำไปวางใน AI ได้เลย');
    } catch (error) {
      toast('แสดง Prompt ไว้แล้ว กรุณาเลือกข้อความและคัดลอกด้วยตนเอง');
    }
  }

  function parsePdfAiQuestions() {
    const input = String($('#pdfAiJson')?.value || '').trim();
    if (!input) { toast('กรุณาวาง JSON จาก AI ก่อน'); return; }
    if (input.length > 100000) { toast('JSON ยาวเกิน 100,000 ตัวอักษร กรุณาแบ่งนำเข้าทีละชุด'); return; }
    let parsed;
    try {
      const cleaned = input.replace(/^\uFEFF/, '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
      parsed = JSON.parse(cleaned);
    } catch (error) {
      throw new Error('รูปแบบ JSON ไม่ถูกต้อง กรุณาคัดลอกเฉพาะ JSON ที่ AI ส่งกลับมา');
    }
    const questions = Array.isArray(parsed) ? parsed : parsed?.questions;
    if (!Array.isArray(questions) || !questions.length) throw new Error('ไม่พบรายการ questions ใน JSON');
    if (questions.length > 30) throw new Error('นำเข้าได้สูงสุด 30 ข้อต่อครั้ง กรุณาแบ่ง JSON เป็นชุดเล็กลง');

    const normalized = questions.map((item, index) => {
      const prompt = String(item?.prompt || item?.question || '').trim();
      const options = Array.isArray(item?.options) ? item.options.map((option) => String(option ?? '').trim()) : [];
      const rawAnswer = item?.answer ?? item?.answerIndex ?? item?.correctAnswer;
      let answer = Number.isInteger(rawAnswer) ? rawAnswer : (typeof rawAnswer === 'string' && /^[A-D]$/i.test(rawAnswer.trim()) ? rawAnswer.trim().toUpperCase().charCodeAt(0) - 65 : Number(rawAnswer));
      const topic = String(item?.topic || pdfImportContext.topic || 'PDF Import').trim();
      const explanation = String(item?.explanation || '').trim();
      if (!prompt) throw new Error(`ข้อที่ ${index + 1}: ไม่มีข้อความโจทย์`);
      if (options.length !== 4 || options.some((option) => !option)) throw new Error(`ข้อที่ ${index + 1}: ต้องมีตัวเลือกครบ 4 ตัวเลือก`);
      if (!Number.isInteger(answer) || answer < 0 || answer > 3) throw new Error(`ข้อที่ ${index + 1}: เฉลยต้องเป็น 0–3 หรือ A–D`);
      return { topic, prompt, options, answer, explanation, include: true };
    });
    pdfDraftQuestions = normalized;
    render();
    toast(`ตรวจ JSON แล้ว พบ ${normalized.length} ข้อ กรุณาตรวจแก้ก่อนบันทึก`);
  }

  function savePdfDraftQuestions() {
    const selected = pdfDraftQuestions.filter((question) => question.include);
    if (!selected.length) { toast('กรุณาเลือกอย่างน้อย 1 ข้อ'); return; }
    const invalid = selected.find((question) =>
      !question.prompt.trim() || !question.topic.trim() || question.options.length !== 4 ||
      question.options.some((option) => !String(option).trim()) ||
      !Number.isInteger(question.answer) || question.answer < 0 || question.answer > 3
    );
    if (invalid) { toast('มีข้อที่ข้อมูลไม่ครบ กรุณาตรวจโจทย์ บท ตัวเลือก และเฉลย'); return; }
    const subjectId = String($('#pdfSubjectId')?.value || pdfImportContext.subjectId || '');
    const now = Date.now();
    state.questions.push(...selected.map((question) => ({
      id: uid(),
      subjectId,
      topic: question.topic.trim(),
      prompt: question.prompt.trim(),
      options: question.options.map((option) => String(option).trim()),
      answer: question.answer,
      explanation: question.explanation.trim(),
      createdAt: now
    })));
    saveState();
    const savedCount = selected.length;
    pdfDraftQuestions = [];
    render();
    toast(`เพิ่ม ${savedCount} ข้อเข้า QuizGen แล้ว`);
  }

  function renderLegacyQuizGen() {
    if (activeQuiz) return renderActiveQuiz();
    const latest = [...state.attempts].sort((a,b) => b.createdAt-a.createdAt).slice(0,5);
    const wrongQuestions = getWrongQuestionPool();
    const wrongGroups = groupQuestionsByTopic(wrongQuestions);
    const legacyQuestions = getLegacyQuestions();
    const questionGroups = groupQuestionsByTopic(legacyQuestions);
    const wrongTopicSummary = wrongGroups.length
      ? `<div class="wrong-topic-list">${wrongGroups.map((group) => `<div class="wrong-topic-row"><span>${escapeHTML(subjectName(group.subjectId))} · ${escapeHTML(group.topic)}</span><b>${group.questions.length} ข้อ</b></div>`).join('')}</div>`
      : '<div class="inline-empty">ยังไม่มีข้อที่ต้องกลับมาทบทวน เมื่อทำข้อสอบแล้วตอบผิด ระบบจะรวบรวมไว้ที่นี่</div>';
    return `<div class="page-heading"><div><div class="eyebrow">ACTIVE RECALL & PRACTICE</div><h1>QuizGen</h1><p class="muted">แยกชุดข้อสอบตามรายวิชาและบท พร้อมนำข้อที่ตอบผิดกลับมาฝึกซ้ำ</p></div><div class="heading-stat"><strong>${legacyQuestions.length}</strong><span>ข้อในคลัง</span></div></div>
      ${renderPdfImportPanel()}
      <div class="section-grid quiz-layout">
        <section class="panel"><div class="panel-heading"><div><h3>เพิ่มข้อสอบลงคลัง</h3><p>สร้างคำถามปรนัย 4 ตัวเลือกด้วยตนเอง</p></div><span class="panel-icon">＋</span></div>
          <form id="questionForm" class="stack-form">
            <label>รายวิชา <select name="subjectId">${subjectOptions()}</select></label>
            <label>บท / หัวข้อ <input name="topic" required maxlength="80" placeholder="เช่น RBC Morphology หรือ Chapter 1" /></label>
            <label>คำถาม <textarea name="prompt" rows="3" required maxlength="500" placeholder="พิมพ์โจทย์ของคุณ..."></textarea></label>
            <div class="option-fields"><label>ตัวเลือก A <input name="option0" required maxlength="240" /></label><label>ตัวเลือก B <input name="option1" required maxlength="240" /></label><label>ตัวเลือก C <input name="option2" required maxlength="240" /></label><label>ตัวเลือก D <input name="option3" required maxlength="240" /></label></div>
            <label>คำตอบที่ถูกต้อง <select name="answer"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label>
            <label>คำอธิบายเฉลย <textarea name="explanation" rows="2" maxlength="500" placeholder="อธิบายเหตุผลของคำตอบ (แนะนำให้ใส่)"></textarea></label>
            <button class="btn btn-primary" type="submit">＋ บันทึกข้อสอบ</button>
          </form></section>
        <section class="panel"><div class="panel-heading"><div><h3>เริ่มทำแบบทดสอบ</h3><p>เลือกทำทั้งวิชา หรือเจาะจงทีละบท</p></div><span class="panel-icon">${sidebarSymbol('quizgen')}</span></div>
          <form id="startQuizForm" class="stack-form">
            <label>รายวิชา <select name="subjectId" id="quizSubjectFilter"><option value="">ทุกวิชา</option>${state.subjects.map((subject) => `<option value="${escapeHTML(subject.id)}">${escapeHTML(subject.name)}</option>`).join('')}</select></label>
            <label>บท / หัวข้อ <select name="topic" id="quizTopicFilter">${topicOptionsHtml()}</select></label>
            <label>จำนวนข้อ <select name="count"><option value="5">5 ข้อ</option><option value="10">10 ข้อ</option><option value="20">20 ข้อ</option></select></label>
            <div class="quiz-ready"><div class="ready-icon">✦</div><div><b>${legacyQuestions.length} ข้อพร้อมฝึก</b><small>${questionGroups.length} ชุดตามบท · ${legacyQuestions.filter((question) => question.subjectId).length} ข้อมีการระบุรายวิชา</small></div></div>
            <button class="btn btn-primary" type="submit" ${legacyQuestions.length ? '' : 'disabled'}>เริ่มทำแบบทดสอบ →</button>
            ${!legacyQuestions.length ? '<p class="field-hint">เพิ่มข้อสอบอย่างน้อย 1 ข้อ จึงจะเริ่มทำแบบทดสอบได้</p>' : ''}
          </form></section>
      </div>
      <section class="panel review-queue-panel"><div class="panel-heading"><div><h3>ทบทวนข้อที่เคยตอบผิด</h3><p>ระบบติดตามผลล่าสุดของแต่ละข้อ และนำข้อที่ยังตอบผิดกลับมาให้ฝึกซ้ำ</p></div><span class="review-count">${wrongQuestions.length} ข้อ</span></div>
        ${wrongQuestions.length ? `<form id="startReviewForm" class="review-start-form"><label>จำนวนข้อที่จะทบทวน <select name="count"><option value="5">5 ข้อ</option><option value="10">10 ข้อ</option><option value="20">20 ข้อ</option><option value="all">ทุกข้อ (${wrongQuestions.length})</option></select></label><button class="btn btn-primary" type="submit">เริ่มทบทวนข้อที่ตอบผิด ↻</button></form>` : ''}
        ${wrongTopicSummary}
      </section>
      <section class="panel bank-panel"><div class="panel-heading"><div><h3>คลังข้อสอบแยกตามบท</h3><p>จัดกลุ่มตามรายวิชาและบท/หัวข้อ · รวม ${legacyQuestions.length} ข้อ</p></div></div>${renderQuestionGroups(questionGroups, 'คลังข้อสอบยังว่างอยู่ เพิ่มคำถามแรกจากแบบฟอร์มด้านบน')}</section>
      <section class="panel recent-panel"><div class="panel-heading"><div><h3>ประวัติการทำแบบทดสอบ</h3><p>คะแนนย้อนหลังของคุณ</p></div></div>
        ${latest.length ? `<div class="attempt-list">${latest.map((attempt) => `<div class="attempt-row"><div class="attempt-badge">${sidebarSymbol('quizgen')}</div><div class="attempt-info"><b>${escapeHTML(attempt.title || 'แบบทดสอบ')}</b><small>${escapeHTML(attempt.subject || 'ทุกวิชา')} · ${new Date(attempt.createdAt).toLocaleString('th-TH')}</small></div><strong class="score-text">${attempt.score}/${attempt.total} (${attempt.percent}%)</strong></div>`).join('')}</div>` : '<div class="inline-empty">เมื่อทำแบบทดสอบแล้ว คะแนนและประวัติจะปรากฏที่นี่</div>'}
      </section>${renderPdfDraftReview()}`;
  }

  function renderActiveQuiz() {
    return `<div class="page-heading"><div><div class="eyebrow">QUIZ SESSION</div><h1>กำลังทำแบบทดสอบ</h1><p class="muted">อ่านคำถามให้ครบและเลือกคำตอบที่เหมาะสมที่สุด</p></div><button class="btn btn-outline" data-action="cancel-quiz">← ออกจากแบบทดสอบ</button></div><form id="submitQuizForm"><div class="quiz-question-list">${activeQuiz.questions.map((q, index) => `<article class="panel quiz-question"><div class="question-top"><span class="question-number">QUESTION ${index + 1}</span><span class="topic-chip">${escapeHTML(q.topic)}</span></div><h3>${escapeHTML(q.prompt)}</h3><div class="answer-options">${q.options.map((option, optionIndex) => `<label class="answer-option"><input type="radio" name="answer-${index}" value="${optionIndex}" required><span class="answer-letter">${String.fromCharCode(65 + optionIndex)}</span><span>${escapeHTML(option)}</span></label>`).join('')}</div></article>`).join('')}</div><div class="submit-quiz-bar"><span>${activeQuiz.questions.length} ข้อ · เลือกคำตอบให้ครบก่อนส่ง</span><button class="btn btn-primary" type="submit">ส่งคำตอบและตรวจคะแนน</button></div></form>`;
  }

  function renderExamHistory() {
    const orderedAttempts = [...state.attempts].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    const tabs = renderQuizGenTabs('history');
    if (viewingAttemptId) {
      const attempt = orderedAttempts.find((item) => String(item.id) === String(viewingAttemptId));
      if (!attempt) {
        viewingAttemptId = '';
        attemptReviewVisible = false;
      } else {
        const details = Array.isArray(attempt.details) ? attempt.details : [];
        const sessionMeta = details.find((item) => item?.sessionMeta)?.sessionMeta || null;
        const reviewEntries = details.filter((item) => item && item.questionSnapshot && typeof item.correct === 'boolean');
        const correctCount = Number.isFinite(Number(sessionMeta?.correctCount))
          ? Number(sessionMeta.correctCount)
          : details.filter((item) => item?.correct === true).length;
        const wrongCount = sessionMeta ? Number(sessionMeta.wrongCount) || 0 : details.filter((item) => item?.correct === false).length;
        const unansweredCount = sessionMeta ? Number(sessionMeta.unansweredCount) || 0 : null;
        const modeLabel = sessionMeta?.mode === 'timed' ? 'สอบจับเวลา'
          : sessionMeta?.mode === 'practice' ? 'โหมดฝึก' : 'ไม่ระบุโหมด';
        const durationLabel = sessionMeta && Number.isFinite(Number(sessionMeta.elapsedSeconds))
          ? formatExamElapsed(sessionMeta.elapsedSeconds) : 'ไม่มีข้อมูลเวลา';
        const dateLabel = Number(attempt.createdAt)
          ? new Date(Number(attempt.createdAt)).toLocaleString('th-TH') : 'ไม่ระบุวันที่';
        const reviewMarkup = attemptReviewVisible && reviewEntries.length
          ? '<section class="panel exam-result-review"><div class="panel-heading"><div><h3>เฉลยและตรวจสอบคำตอบ</h3><p>ข้อมูลโจทย์และคำตอบที่บันทึกไว้ในครั้งที่ทำข้อสอบ</p></div></div><div class="exam-review-list">' +
            reviewEntries.map((entry, index) => {
              const question = entry.questionSnapshot;
              const meta = getExamQuestionMeta(question);
              return '<article class="exam-review-item"><div class="exam-review-heading"><b>' + (index + 1) + '. ' +
                escapeHTML(question.prompt || 'โจทย์') + '</b><span class="exam-type-pill type-' +
                String(meta?.type || '').toLowerCase() + '">' + escapeHTML(EXAM_TYPE_LABELS[meta?.type] || 'ข้อสอบ') +
                '</span></div>' + renderExamFeedback(question, {
                  correct: Boolean(entry.correct), selected: entry.selected,
                  unanswered: entry.answered === false, showSelected: true
                }) + '</article>';
            }).join('') + '</div></section>'
          : '';
        const reviewAction = reviewEntries.length
          ? '<button class="btn btn-outline" data-action="exam-history-review-toggle">' +
            (attemptReviewVisible ? 'ซ่อนเฉลยและคำตอบ' : 'ดูเฉลยและตรวจสอบคำตอบ') + '</button>'
          : '';
        return '<main class="quizgen-library quizgen-history-view">' + tabs +
          '<div class="page-heading"><div><div class="eyebrow">EXAM HISTORY</div><h1>รายละเอียดผลสอบ</h1><p class="muted">' +
          escapeHTML(attempt.title || 'แบบทดสอบ') + '</p></div><button class="btn btn-outline" data-action="exam-history-back">← กลับไปประวัติ</button></div>' +
          '<section class="panel study-result-panel"><div class="study-result-ring"><strong>' + Number(attempt.percent || 0) +
          '%</strong><span>คะแนน</span></div><div><h2>' + Number(attempt.score || 0) + ' จาก ' + Number(attempt.total || 0) +
          ' ข้อ</h2><p>' + escapeHTML(attempt.subject || 'ทุกวิชา') + ' · ' + escapeHTML(dateLabel) +
          '</p></div></section>' +
          '<section class="exam-result-summary" aria-label="สรุปผลการทำข้อสอบย้อนหลัง">' +
          '<div class="exam-result-stat is-time"><span>โหมด / เวลาที่ใช้</span><b>' + escapeHTML(modeLabel) + '<br>' + escapeHTML(durationLabel) + '</b></div>' +
          '<div class="exam-result-stat is-correct"><span>ตอบถูก</span><b>' + correctCount + ' ข้อ</b></div>' +
          '<div class="exam-result-stat is-wrong"><span>ตอบผิด</span><b>' + (sessionMeta ? wrongCount + ' ข้อ' : 'ไม่ระบุ') + '</b></div>' +
          '<div class="exam-result-stat is-unanswered"><span>ไม่ตอบ</span><b>' + (unansweredCount === null ? 'ไม่ระบุ' : unansweredCount + ' ข้อ') + '</b></div>' +
          '</section><div class="exam-result-actions">' + reviewAction +
          '<button class="btn btn-outline" data-action="exam-history-back">กลับไปประวัติ</button></div>' +
          (reviewEntries.length ? reviewMarkup : '<section class="panel"><div class="inline-empty">ผลสอบนี้มาจากประวัติรุ่นก่อน จึงมีเฉพาะคะแนนและข้อมูลถูก/ผิดเดิม ไม่มีสำเนาโจทย์หรือคำตอบที่เลือกให้เปิดดูเฉลยย้อนหลัง</div></section>') +
          '</main>';
      }
    }
    return '<main class="quizgen-library quizgen-history-view">' + tabs +
      '<div class="page-heading"><div><div class="eyebrow">EXAM HISTORY</div><h1>ประวัติการสอบ</h1><p class="muted">ดูคะแนนย้อนหลัง พร้อมเปิดตรวจโจทย์ คำตอบ และเฉลยของการสอบที่บันทึกแบบละเอียด</p></div><div class="heading-stat"><strong>' +
      orderedAttempts.length + '</strong><span>ครั้งที่ทำ</span></div></div>' +
      (orderedAttempts.length
        ? '<section class="exam-history-list">' + orderedAttempts.map((attempt) => {
            const dateLabel = Number(attempt.createdAt)
              ? new Date(Number(attempt.createdAt)).toLocaleString('th-TH') : 'ไม่ระบุวันที่';
            return '<button type="button" class="exam-history-row" data-action="exam-history-open" data-id="' +
              escapeHTML(attempt.id) + '"><span class="exam-history-icon">' + sidebarSymbol('quizgen') + '</span><span class="exam-history-copy"><b>' +
              escapeHTML(attempt.title || 'แบบทดสอบ') + '</b><small>' + escapeHTML(attempt.subject || 'ทุกวิชา') +
              ' · ' + escapeHTML(dateLabel) + '</small></span><strong class="score-text">' +
              Number(attempt.score || 0) + '/' + Number(attempt.total || 0) + ' · ' + Number(attempt.percent || 0) +
              '%</strong><span class="exam-history-arrow">→</span></button>';
          }).join('') + '</section>'
        : '<section class="panel"><div class="inline-empty">ยังไม่มีประวัติการสอบ เมื่อทำข้อสอบใน QuizGen แล้ว ผลสอบจะปรากฏในหน้านี้</div><button class="btn btn-primary" data-action="quizgen-view" data-view="library">ไปที่คลังการเรียน</button></section>') +
      '</main>';
  }

  function renderSettings() {
    const savedAppearance = window.MedStudyFlowAppearance?.getPreference?.() || 'system';
    const currentAppearance = window.MedStudyFlowAppearance?.getResolvedTheme?.() || 'light';
    return `<div class="page-heading"><div><div class="eyebrow">PREFERENCES & DATA</div><h1>ตั้งค่าและสำรองข้อมูล</h1><p class="muted">จัดการข้อมูลส่วนตัว รูปแบบการแสดงผล และการสำรองข้อมูล</p></div></div><div class="settings-grid">
      <section class="panel appearance-panel">
        <div class="panel-heading">
          <div><h3>Appearance</h3><p>กำหนดธีมของ MT StudyFlow ให้เหมาะกับสภาพแสง</p></div>
          <span class="panel-icon">☼</span>
        </div>
        <div class="appearance-settings-row">
          <div class="appearance-copy"><strong>รูปแบบธีม</strong><small id="appearanceCurrentMode" aria-live="polite">กำลังใช้ ${currentAppearance === 'dark' ? 'Dark Mode' : 'Light Mode'}</small></div>
          <label class="appearance-select-label" for="appearancePreference">เลือกการแสดงผล
            <select id="appearancePreference" name="appearancePreference" aria-describedby="appearanceHelp">
              <option value="light" ${savedAppearance === 'light' ? 'selected' : ''}>Light Mode</option>
              <option value="dark" ${savedAppearance === 'dark' ? 'selected' : ''}>Dark Mode</option>
              <option value="system" ${savedAppearance === 'system' ? 'selected' : ''}>System Preference</option>
            </select>
          </label>
        </div>
        <p class="appearance-help" id="appearanceHelp">System Preference จะปรับ Light / Dark ตามการตั้งค่ารูปลักษณ์ของอุปกรณ์โดยอัตโนมัติ ส่วน Light และ Dark จะจดจำค่าที่เลือกไว้ในอุปกรณ์นี้</p>
      </section>
      <section class="panel"><div class="panel-heading"><div><h3>สำรองและกู้คืนข้อมูล</h3><p>ดาวน์โหลดข้อมูลทั้งหมดเป็นไฟล์ JSON</p></div><span class="panel-icon">⇧</span></div><div class="data-summary"><div><b>${state.subjects.length}</b><small>รายวิชา</small></div><div><b>${state.tasks.length}</b><small>งาน</small></div><div><b>${state.questions.length}</b><small>บัตร / ข้อสอบ</small></div><div><b>${state.attempts.length}</b><small>ผล Quiz</small></div><div><b>${getResumeExamDraft() ? 1 : 0}</b><small>ร่างข้อสอบ</small></div></div><button class="btn btn-primary" id="exportData">↓ Export ข้อมูลทั้งหมด</button><div class="setting-divider"></div><b>นำเข้าข้อมูลจากไฟล์สำรอง</b><p class="muted small-text">การนำเข้าจะรวมข้อมูลจากไฟล์เข้ากับข้อมูลปัจจุบัน โดยรายการที่มี ID ซ้ำจะใช้ข้อมูลจากไฟล์</p><label class="file-drop">＋ เลือกไฟล์สำรอง JSON<input type="file" id="importFile" accept="application/json,.json" hidden></label></section>
      <section class="panel"><div class="panel-heading"><div><h3>การจัดเก็บข้อมูล</h3><p>สถานะพื้นที่ทำงานส่วนตัวนี้</p></div><span class="status-pill"><i></i> Local</span></div><div class="info-list"><div><span>ตำแหน่งจัดเก็บ</span><b>อุปกรณ์นี้ + Cloud เมื่อเข้าสู่ระบบ</b></div><div><span>บัญชีผู้ใช้</span><b>ดูบัญชีที่ปุ่ม Cloud Sync</b></div><div><span>Cloud Sync</span><b>ซิงก์รายวิชา งาน ชุดการเรียน ผลสอบ และร่างข้อสอบที่ยังไม่ส่ง</b></div><div><span>PDF-to-Quiz</span><b>อ่าน PDF และตรวจแก้ก่อนนำเข้า</b></div></div><div class="warning-box">ควร Export ข้อมูลเป็นระยะ ข้อมูลที่เก็บในเบราว์เซอร์อาจสูญหายได้เมื่อมีการล้างข้อมูลเว็บไซต์หรือเปลี่ยนอุปกรณ์</div></section>
      <section class="panel danger-zone"><div class="panel-heading"><div><h3>จัดการข้อมูลทั้งหมด</h3><p>การลบข้อมูลไม่สามารถย้อนกลับได้</p></div><span class="panel-icon danger-icon">!</span></div><p class="muted">ใช้เมื่อต้องการเริ่มต้นพื้นที่ทำงานใหม่ทั้งหมด ควรสำรองข้อมูลก่อนดำเนินการ</p><button class="btn btn-danger" data-action="clear-data">ล้างข้อมูลทั้งหมด</button></section>
    </div>`;
  }

  document.addEventListener('focusout', () => schedulePendingCloudRenderFlush(320));

  // Global navigation and event delegation.
  $$('.nav-item[data-page]').forEach((button) => button.addEventListener('click', () => goTo(button.dataset.page)));
  const mobileMenuButton = $('#mobileMenu');
  const sidebar = $('#sidebar');
  mobileMenuButton.setAttribute('aria-controls', 'sidebar');
  mobileMenuButton.setAttribute('aria-expanded', 'false');
  mobileMenuButton.addEventListener('click', () => {
    const isOpen = sidebar.classList.toggle('open');
    mobileMenuButton.setAttribute('aria-expanded', String(isOpen));
  });
  document.addEventListener('wheel', handleExamDraftFeedWheel, { passive: false });
  document.addEventListener('touchstart', (event) => {
    const stage = event.target?.closest?.('.exam-draft-feed-stage');
    if (!stage || !event.touches?.length || event.touches.length !== 1) {
      examDraftFeedTouchActive = false;
      examDraftFeedTouchStartY = null;
      return;
    }
    examDraftFeedTouchActive = true;
    examDraftFeedTouchStartY = event.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchmove', (event) => {
    if (!examDraftFeedTouchActive || examDraftFeedTouchStartY === null || !event.touches?.length) return;
    const delta = examDraftFeedTouchStartY - event.touches[0].clientY;
    if (Math.abs(delta) < 12) return;
    const cards = getExamDraftFeedCards();
    const currentIndex = cards.findIndex((card) => card.dataset.draftId === String(examDraftActiveId || ''));
    const direction = delta > 0 ? 1 : -1;
    const canMove = currentIndex + direction >= 0 && currentIndex + direction < cards.length;
    if (canMove) event.preventDefault();
  }, { passive: false });
  document.addEventListener('touchend', (event) => {
    if (!examDraftFeedTouchActive || examDraftFeedTouchStartY === null || !event.changedTouches?.length) return;
    const delta = examDraftFeedTouchStartY - event.changedTouches[0].clientY;
    examDraftFeedTouchActive = false;
    examDraftFeedTouchStartY = null;
    if (Math.abs(delta) >= 44) moveExamDraftFeed(delta > 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('touchcancel', () => {
    examDraftFeedTouchActive = false;
    examDraftFeedTouchStartY = null;
  }, { passive: true });
  document.addEventListener('click', (event) => {
    if (!sidebar.classList.contains('open')) return;
    if (event.target.closest('#sidebar, #mobileMenu')) return;
    sidebar.classList.remove('open');
    mobileMenuButton.setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !sidebar.classList.contains('open')) return;
    sidebar.classList.remove('open');
    mobileMenuButton.setAttribute('aria-expanded', 'false');
    mobileMenuButton.focus();
  });
  document.addEventListener('fullscreenchange', refreshFullscreenButtons);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (activeExamSession?.mode === 'timed') updateExamCountdown();
      scanDueReminders();
    }
  });
  window.addEventListener('pagehide', () => {
    if (activeExamSession && !activeExamSession.finished) {
      pausePracticeExamStopwatch(activeExamSession);
      captureCurrentExamQuestionDraft();
      persistExamDraft(activeExamSession);
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && currentPage === 'quizgen' &&
        activeExamSession?.mode === 'practice' && !activeExamSession.finished) {
      startPracticeExamStopwatch(activeExamSession);
    }
  });
  $('#pageContent').addEventListener('click', (event) => {
    if (event.target.matches('[data-quizgen-modal-backdrop]')) { quizGenCreateType = ''; render(); return; }
    if (event.target.matches('[data-exam-launch-backdrop]')) { quizGenExamLaunchId = ''; render(); return; }
    if (event.target.matches('[data-exam-question-picker-backdrop]')) {
      if (activeExamSession && !activeExamSession.finished) {
        captureCurrentExamQuestionDraft();
        activeExamSession.showAllQuestions = false;
        render();
      }
      return;
    }
    const goButton = event.target.closest('[data-go]');
    if (goButton) { goTo(goButton.dataset.go); return; }
    if (activeExamSession?.examMenuOpen && !event.target.closest('.exam-session-actions')) {
      activeExamSession.examMenuOpen = false;
      $('#examSessionMenu')?.remove();
      $('[data-action="exam-session-menu-toggle"]')?.setAttribute('aria-expanded', 'false');
    }
    if (activeStudySession?.testMode && activeStudySession.testMenuOpen && !event.target.closest('.study-test-session-actions')) {
      activeStudySession.testMenuOpen = false;
      $('#studyTestSessionMenu')?.remove();
      $('[data-action="study-test-menu-toggle"]')?.setAttribute('aria-expanded', 'false');
    }
    const actionButton = event.target.closest('[data-action]');
    if (!actionButton) return;
    const { action, id } = actionButton.dataset;

    if (action === 'exam-annotation-tool') {
      const session = activeExamSession;
      const nextTool = actionButton.dataset.tool || 'transform';
      if (session && !session.finished && ['transform', 'pen', 'highlighter', 'eraser'].includes(nextTool)) {
        session.annotationTool = nextTool;
        persistExamDraft(session);
        render();
      }
    } else if (action === 'exam-annotation-color-open') {
      $('#examAnnotationColorPicker')?.click();
    } else if (action === 'exam-add-space') {
      const session = activeExamSession;
      if (session && !session.finished && !session.reviewOnly) {
        if (!session.scratchpadRect) {
          const width = Math.max(280, Math.round(window.innerWidth * .5));
          const height = Math.max(210, Math.round(window.innerHeight * .46));
          session.scratchpadRect = {
            left: Math.max(12, Math.min(Math.round(window.innerWidth * .25), window.innerWidth - width - 12)),
            top: Math.max(12, Math.min(Math.round(window.innerHeight * .24), window.innerHeight - height - 12)),
            width, height
          };
        }
        session.scratchpadOpen = !session.scratchpadOpen;
        persistExamDraft(session);
        render();
      }
    } else if (action === 'exam-space-maximize') {
      const session = activeExamSession;
      if (session?.scratchpadOpen && !session.finished) {
        session.scratchpadMaximized = !session.scratchpadMaximized;
        document.body.classList.toggle('exam-scratchpad-maximized', session.scratchpadMaximized);
        const panel = $('#examScratchpadPanel');
        panel?.classList.toggle('is-maximized', session.scratchpadMaximized);
        persistExamDraft(session);
        render();
      }
    } else if (action === 'exam-space-close') {
      if (activeExamSession) {
        activeExamSession.scratchpadOpen = false;
        activeExamSession.scratchpadMaximized = false;
        document.body.classList.remove('exam-scratchpad-maximized');
        persistExamDraft(activeExamSession);
        render();
      }
    } else if (action === 'analytics-range') {
      const days = Number(actionButton.dataset.days);
      analyticsRangeDays = [30, 90, 365, 0].includes(days) ? days : 90;
      render();
    } else if (action === 'planner-view') {
      plannerView = actionButton.dataset.view === 'calendar' ? 'calendar' : 'list';
      render();
    } else if (action === 'calendar-month-prev') {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
      calendarSelectedDate = dateKey(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
      render();
    } else if (action === 'calendar-month-next') {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
      calendarSelectedDate = dateKey(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
      render();
    } else if (action === 'calendar-today') {
      calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      calendarSelectedDate = todayISO();
      render();
    } else if (action === 'calendar-select-day') {
      calendarSelectedDate = actionButton.dataset.date || todayISO();
      render();
    } else if (action === 'enable-due-reminders') {
      enableDueReminders();
    } else if (action === 'flashcard-recommendation-filter') {
      flashcardRecommendationFilter = ['all', 'due', 'exam', 'lapses'].includes(actionButton.dataset.filter)
        ? actionButton.dataset.filter : 'all';
      render();
    } else if (action === 'flashcard-recommendation-start') {
      startStudyMode(actionButton.dataset.setId || '', 'flashcards', {
        includeAll: true,
        startCardId: id,
        cardIds: id ? [id] : []
      });
    } else if (action === 'quizgen-view') {
      quizGenView = ['history', 'review', 'saved'].includes(actionButton.dataset.view) ? actionButton.dataset.view : 'library';
      if (quizGenView === 'saved') savedQuestionFilter = 'all';
      viewingAttemptId = '';
      attemptReviewVisible = false;
      render();
    } else if (action === 'quizgen-open-history') {
      quizGenView = 'history';
      viewingAttemptId = '';
      attemptReviewVisible = false;
      goTo('quizgen');
    } else if (action === 'exam-history-open') {
      viewingAttemptId = id;
      attemptReviewVisible = false;
      render();
    } else if (action === 'exam-history-back') {
      viewingAttemptId = '';
      attemptReviewVisible = false;
      render();
    } else if (action === 'exam-history-review-toggle') {
      attemptReviewVisible = !attemptReviewVisible;
      render();
      if (attemptReviewVisible) window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'exam-draft-toggle') {
      const draftId = String(actionButton.dataset.draftId || '');
      if (draftId === String(examDraftActiveId || '')) {
        setExamDraftCardExpanded(draftId, examDraftCenterCollapsed);
      }
    } else if (action === 'exam-session-resume') {
      resumeSavedExam(actionButton.dataset.draftId || '');
    } else if (action === 'question-bookmark-toggle') {
      const current = getQuestionBookmark(id);
      updateQuestionBookmark(id, 'isBookmarked', !current?.isBookmarked);
    } else if (action === 'exam-question-review-toggle') {
      const current = getQuestionBookmark(id);
      updateQuestionBookmark(id, 'markedForReview', !current?.markedForReview);
    } else if (action === 'saved-question-filter') {
      savedQuestionFilter = ['all', 'bookmarked', 'review', 'flashcards', 'exams'].includes(actionButton.dataset.filter) ? actionButton.dataset.filter : 'all';
      render();
    } else if (action === 'saved-question-open') {
      const kind = actionButton.dataset.kind;
      const setId = actionButton.dataset.setId || '';
      if (kind === 'flashcards') startStudyMode(setId, 'flashcards', {
        includeAll: true, startCardId: id, cardIds: [id], savedQuestionReview: true
      });
      else if (kind === 'exams') startSavedQuestionReview(id);
    } else if (action === 'saved-question-unbookmark') {
      updateQuestionBookmark(id, 'isBookmarked', false);
    } else if (action === 'saved-question-unreview') {
      updateQuestionBookmark(id, 'markedForReview', false);
    } else if (action === 'exam-draft-discard') {
      const draftId = String(actionButton.dataset.draftId || '');
      const savedDraft = readSavedExamDraft(draftId);
      if (savedDraft && confirm('ต้องการลบร่างข้อสอบ "' + (savedDraft.title || 'ข้อสอบที่ทำค้างไว้') + '" หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้')) {
        const cleared = clearExamDraft(draftId);
        if (!cleared) {
          toast('ไม่พบร่างข้อสอบที่ต้องการลบ · กรุณารีเฟรชหน้าแล้วลองอีกครั้ง');
          render();
          return;
        }
        if (String(activeExamSession?.draftId || '') === String(draftId)) {
          clearExamTimer();
          activeExamSession = null;
        }
        toast('ลบร่างข้อสอบแล้ว');
        render();
      }
    } else if (action === 'quizgen-create-toggle') {
      quizGenCreateMenuOpen = !quizGenCreateMenuOpen; render();
    } else if (action === 'quizgen-create-flashcards') {
      quizGenCreateType = 'flashcards'; quizGenCreateMenuOpen = false; render();
    } else if (action === 'quizgen-create-exam') {
      quizGenCreateType = 'exam'; quizGenCreateMenuOpen = false; render();
    } else if (action === 'quizgen-create-close') {
      quizGenCreateType = ''; render();
    } else if (action === 'quizgen-filter') {
      quizGenFilter = actionButton.dataset.filter || 'all'; render();
    } else if (action === 'exam-session-menu-toggle') {
      if (activeExamSession && !activeExamSession.reviewOnly) {
        activeExamSession.examMenuOpen = !activeExamSession.examMenuOpen;
        render();
      }
    } else if (action === 'exam-fullscreen-toggle') {
      toggleExamFullscreen();
      if (activeExamSession) {
        activeExamSession.examMenuOpen = false;
        render();
      }
    } else if (action === 'exam-theme-toggle') {
      const appearance = window.MedStudyFlowAppearance;
      const currentTheme = appearance?.getResolvedTheme?.() ||
        (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
      if (appearance?.setPreference) appearance.setPreference(nextTheme);
      else document.documentElement.classList.toggle('dark', nextTheme === 'dark');
      if (activeExamSession) {
        activeExamSession.examMenuOpen = true;
        render();
      }
    } else if (action === 'quizgen-card-menu') {
      const kind = actionButton.dataset.kind || '';
      quizGenCardMenu = quizGenCardMenu?.id === id && quizGenCardMenu?.kind === kind ? null : { id, kind };
      render();
    } else if (action === 'quizgen-card-edit') {
      quizGenCardMenu = null;
      if (actionButton.dataset.kind === 'flashcards') {
        const set = getStudySets().find((item) => item.id === id);
        if (set) {
          studySetDraft = { setId: set.id, title: set.title, subjectId: set.subjectId, delimiter: 'auto', rawText: '',
            cards: set.cards.map((card) => ({ id: card.id, term: card.prompt, definition: card.explanation, createdAt: card.createdAt })) };
          quizGenCreateType = 'flashcards'; render(); window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else if (actionButton.dataset.kind === 'exams') {
        const set = getExamSets().find((item) => item.id === id);
        if (set) {
          const rawText = serializeExamSetForEdit(set);
          const questions = parseExamImport(rawText).map((question, index) => ({ ...question, id: set.questions[index]?.id || '' }));
          examSetDraft = { setId: set.id, title: set.title, subjectId: set.subjectId, rawText, questions, rawTextChanged: false };
          quizGenCreateType = 'exam'; render(); window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    } else if (action === 'quizgen-card-delete') {
      quizGenCardMenu = null;
      const kind = actionButton.dataset.kind || '';
      const label = kind === 'flashcards' ? 'ชุด Flashcards และบัตรทั้งหมด' : 'ชุดข้อสอบและทุกข้อ';
      if (confirm('ต้องการลบ' + label + 'ในชุดนี้หรือไม่?')) {
        state.questions = state.questions.filter((question) => kind === 'flashcards'
          ? getStudySetMeta(question)?.id !== id
          : getExamQuestionMeta(question)?.id !== id);
        saveState(); render(); toast(kind === 'flashcards' ? 'ลบชุด Flashcards แล้ว' : 'ลบชุดข้อสอบแล้ว');
      } else render();
    } else if (action === 'exam-set-continue') {
      quizGenCardMenu = null; quizGenExamLaunchId = id; quizGenExamDuration = 30; quizGenExamDurationCustom = false; quizGenExamCustomMinutes = 90; render();
    } else if (action === 'exam-launch-close') {
      quizGenExamLaunchId = ''; render();
    } else if (action === 'exam-launch-practice') {
      quizGenExamLaunchId = ''; startExamSet(id, 'practice');
    } else if (action === 'exam-launch-timed') {
      const selectedDuration = $('#quizgenExamDuration')?.value || String(quizGenExamDuration || 30);
      if (selectedDuration === 'custom') {
        const customValue = String($('#quizgenExamCustomMinutes')?.value ?? '').trim();
        const customMinutes = Number(customValue);
        if (!customValue || !Number.isInteger(customMinutes) || customMinutes < 1 || customMinutes > 180) {
          toast('กรุณากำหนดเวลาเป็นจำนวนเต็ม 1–180 นาที');
          $('#quizgenExamCustomMinutes')?.focus();
          return;
        }
        quizGenExamDurationCustom = true;
        quizGenExamCustomMinutes = customMinutes;
        quizGenExamDuration = customMinutes;
      } else {
        quizGenExamDurationCustom = false;
        quizGenExamDuration = Math.max(1, Math.min(180, Number(selectedDuration) || 30));
      }
      quizGenExamLaunchId = ''; startExamSet(id, 'timed', quizGenExamDuration);
    } else if (action === 'study-set-manual') {
      const title = String($('#studySetTitle')?.value || '').trim();
      const subjectId = String($('#studySetSubject')?.value || '');
      if (!title) { toast('กรุณาตั้งชื่อชุดการเรียนก่อนเริ่มกรอก'); return; }
      studySetDraft = { setId: '', title, subjectId, delimiter: 'auto', rawText: '', skipped: 0, cards: [{ id: '', term: '', definition: '' }] };
      quizGenCreateType = 'flashcards'; render();
      return;
    } else if (action === 'study-set-save') {
      saveStudySetDraft();
    } else if (action === 'study-set-add-row') {
      if (studySetDraft) { studySetDraft.cards.push({ id: '', term: '', definition: '' }); render(); }
    } else if (action === 'study-set-remove-row') {
      const index = Number(id);
      if (studySetDraft && Number.isInteger(index) && index >= 0 && index < studySetDraft.cards.length) {
        studySetDraft.cards.splice(index, 1); render();
      }
    } else if (action === 'study-set-cancel') {
      studySetDraft = null; quizGenCreateType = ''; render();
    } else if (action === 'study-set-edit') {
      const set = getStudySets().find((item) => item.id === id);
      if (set) {
        studySetDraft = {
          setId: set.id, title: set.title, subjectId: set.subjectId, delimiter: 'auto', rawText: '',
          cards: set.cards.map((card) => ({ id: card.id, term: card.prompt, definition: card.explanation, createdAt: card.createdAt }))
        };
        quizGenCreateType = 'flashcards'; render(); window.scrollTo({top:0,behavior:'smooth'});
      }
    } else if (action === 'study-set-delete') {
      if (confirm('ต้องการลบชุดการเรียนและบัตรทั้งหมดในชุดนี้หรือไม่?')) {
        state.questions = state.questions.filter((question) => getStudySetMeta(question)?.id !== id);
        saveState(); render(); toast('ลบชุดการเรียนแล้ว');
      }
    } else if (action === 'study-set-start') {
      startStudyMode(id, actionButton.dataset.mode || 'flashcards');
    } else if (action === 'study-set-start-all') {
      startStudyMode(id, 'flashcards', { includeAll: true });
    } else if (action === 'study-card-flip') {
      if (activeStudySession?.mode === 'flashcards') {
        stopStudyAutoPlay(activeStudySession);
        activeStudySession.flipped = !activeStudySession.flipped;
        render();
      }
    } else if (action === 'study-card-prev') {
      if (activeStudySession?.mode === 'flashcards' && !activeStudySession.testMode && activeStudySession.index > 0) {
        stopStudyAutoPlay(activeStudySession);
        activeStudySession.index -= 1;
        activeStudySession.generalIndex = activeStudySession.index;
        activeStudySession.flipped = false; render();
      }
    } else if (action === 'study-card-next') {
      if (activeStudySession?.mode === 'flashcards' && !activeStudySession.testMode && activeStudySession.index < activeStudySession.cards.length - 1) {
        stopStudyAutoPlay(activeStudySession);
        activeStudySession.index += 1;
        activeStudySession.generalIndex = activeStudySession.index;
        activeStudySession.flipped = false; render();
      }
    } else if (action === 'study-auto-play-toggle') {
      toggleStudyAutoPlay(activeStudySession);
    } else if (action === 'study-card-shuffle') {
      shuffleStudySessionCards(activeStudySession);
    } else if (action === 'study-card-reset') {
      if (activeStudySession?.mode === 'flashcards' && !activeStudySession.testMode) {
        stopStudyAutoPlay(activeStudySession);
        activeStudySession.index = 0;
        activeStudySession.generalIndex = 0;
        activeStudySession.flipped = false;
        render();
      }
    } else if (action === 'study-test-mode-enter') {
      if (activeStudySession?.mode === 'flashcards' && !activeStudySession.testMode) {
        stopStudyAutoPlay(activeStudySession);
        activeStudySession.generalIndex = Math.max(0, Math.min(
          Number.isInteger(activeStudySession.generalIndex) ? activeStudySession.generalIndex : activeStudySession.index,
          activeStudySession.cards.length - 1
        ));
        activeStudySession.testIndex = Math.max(0, Math.min(
          Number.isInteger(activeStudySession.testIndex) ? activeStudySession.testIndex : 0,
          activeStudySession.cards.length - 1
        ));
        activeStudySession.testMode = true;
        activeStudySession.index = activeStudySession.testIndex;
        activeStudySession.testMenuOpen = false;
        activeStudySession.flipped = false;
        render();
      }
    } else if (action === 'study-test-menu-toggle') {
      if (activeStudySession?.mode === 'flashcards' && activeStudySession.testMode) {
        activeStudySession.testMenuOpen = !activeStudySession.testMenuOpen;
        render();
      }
    } else if (action === 'study-test-theme-toggle') {
      const appearance = window.MedStudyFlowAppearance;
      const currentTheme = appearance?.getResolvedTheme?.() ||
        (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
      if (appearance?.setPreference) appearance.setPreference(nextTheme);
      else document.documentElement.classList.toggle('dark', nextTheme === 'dark');
      if (activeStudySession?.testMode) {
        activeStudySession.testMenuOpen = true;
        render();
      }
    } else if (action === 'study-test-fullscreen-toggle') {
      toggleExamFullscreen();
      if (activeStudySession?.testMode) {
        activeStudySession.testMenuOpen = false;
        render();
      }
    } else if (action === 'study-test-return-general') {
      if (activeStudySession?.mode === 'flashcards' && activeStudySession.testMode) {
        if (document.fullscreenElement) toggleExamFullscreen();
        activeStudySession.testIndex = Math.max(0, Math.min(
          activeStudySession.index,
          activeStudySession.cards.length - 1
        ));
        activeStudySession.testMode = false;
        activeStudySession.index = Math.max(0, Math.min(
          Number.isInteger(activeStudySession.generalIndex) ? activeStudySession.generalIndex : 0,
          activeStudySession.cards.length - 1
        ));
        activeStudySession.testMenuOpen = false;
        activeStudySession.flipped = false;
        render();
      }
    } else if (action === 'study-card-rate') {
      const session = activeStudySession;
      const rating = actionButton.dataset.rating || '';
      if (session?.mode === 'flashcards' && session.testMode && session.flipped && SpacedRepetition.RATINGS.includes(rating)) {
        const card = session.cards[session.index];
        if (card) {
          const scheduled = SpacedRepetition.rate(card.options, rating, Date.now());
          card.options = scheduled.options;
          const storedCard = state.questions.find((question) => String(question.id) === String(card.id));
          if (storedCard && storedCard !== card) storedCard.options = scheduled.options;
          session.reviewedCount += 1;
          if ((rating === 'good' || rating === 'easy') && !session.knownIds.includes(card.id)) session.knownIds.push(card.id);
          session.lastRating = rating;
          session.lastDueAt = scheduled.state.dueAt;
          const clearedReviewFlag = session.savedQuestionReview
            ? clearSavedReviewFlag(card.id, false)
            : false;
          saveState();
          if (session.index >= session.cards.length - 1) session.finished = true;
          else session.index += 1;
          session.testIndex = session.index;
          session.flipped = false;
          render();
          if (clearedReviewFlag) toast(getQuestionBookmark(card.id)?.isBookmarked
            ? 'ทบทวนบัตรแล้ว · ถอน “ต้องทบทวน” และเก็บ Bookmark ไว้แล้ว'
            : 'ทบทวนบัตรแล้ว · ถอน “ต้องทบทวน” ออกแล้ว');
        }
      }
    } else if (action === 'study-session-next') {
      if (activeStudySession && activeStudySession.mode !== 'flashcards') {
        if (activeStudySession.index >= activeStudySession.items.length - 1) {
          activeStudySession.finished = true; saveStudySessionResult();
        } else activeStudySession.index += 1;
        render();
      }
    } else if (action === 'study-session-exit') {
      stopStudyAutoPlay(activeStudySession);
      activeStudySession = null; render();
    } else if (action === 'study-session-restart') {
      if (activeStudySession) startStudyMode(activeStudySession.setId, 'flashcards', {
        includeAll: Boolean(activeStudySession.includeAll),
        cardIds: activeStudySession.cardIds || undefined,
        startCardId: activeStudySession.cardIds?.[0] || undefined,
        testMode: Boolean(activeStudySession.testMode)
      });
    } else if (action === 'exam-set-remove-draft') {
      const index = Number(id);
      if (examSetDraft && Number.isInteger(index) && index >= 0 && index < examSetDraft.questions.length) {
        examSetDraft.questions.splice(index, 1); render();
      }
    } else if (action === 'exam-set-cancel') {
      examSetDraft = null; quizGenCreateType = ''; render();
    } else if (action === 'exam-set-save') {
      saveExamSetDraft();
    } else if (action === 'exam-set-start') {
      startExamSet(id, 'practice');
    } else if (action === 'exam-set-start-timed') {
      const setCard = actionButton.closest('.exam-set-card');
      const duration = Number(setCard?.querySelector('[data-exam-time]')?.value || 30);
      startExamSet(id, 'timed', duration);
    } else if (action === 'exam-set-delete') {
      if (confirm('ต้องการลบชุดข้อสอบและทุกข้อในชุดนี้หรือไม่?')) {
        state.questions = state.questions.filter((question) => getExamQuestionMeta(question)?.id !== id);
        saveState(); render(); toast('ลบชุดข้อสอบแล้ว');
      }
    } else if (action === 'exam-session-exit') {
      if (activeExamSession) activeExamSession.examMenuOpen = false;
      if (activeExamSession?.reviewOnly) {
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        clearExamTimer();
        activeExamSession = null;
        quizGenView = 'saved';
        viewingAttemptId = '';
        attemptReviewVisible = false;
        goTo('quizgen');
      } else {
        const isFinished = Boolean(activeExamSession?.finished);
        const shouldExit = isFinished || confirm('ต้องการออกจากหน้าข้อสอบหรือไม่? ระบบจะบันทึกความคืบหน้าไว้ในเบราว์เซอร์นี้ และสามารถกลับมาทำต่อได้ภายหลัง');
        if (shouldExit) {
          if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
          if (isFinished) {
            clearExamTimer();
            activeExamSession = null;
            quizGenView = 'library';
            viewingAttemptId = '';
            goTo('quizgen');
          } else {
            goTo('dashboard');
            toast('บันทึกข้อสอบที่ทำค้างไว้แล้ว · กลับมาทำต่อได้จากภาพรวม');
          }
        }
      }
    } else if (action === 'exam-question-picker-open' || action === 'exam-question-picker-close') {
      const session = activeExamSession;
      if (session && !session.finished) {
        captureCurrentExamQuestionDraft();
        session.showAllQuestions = action === 'exam-question-picker-open';
        persistExamDraft(session);
        render();
      }
    } else if (action === 'exam-question-page-prev' || action === 'exam-question-page-next') {
      const session = activeExamSession;
      if (session && !session.finished) {
        captureCurrentExamQuestionDraft();
        const pageCount = Math.max(1, Math.ceil(session.questions.length / 10));
        const currentPage = Number.isInteger(Number(session.questionNavPage)) ? Number(session.questionNavPage) : Math.floor(session.index / 10);
        const targetPage = action === 'exam-question-page-prev' ? currentPage - 1 : currentPage + 1;
        if (targetPage >= 0 && targetPage < pageCount) {
          session.questionNavPage = targetPage;
          persistExamDraft(session);
          render();
          if (session.mode === 'timed') updateExamCountdown();
        }
      }
    } else if (action === 'exam-question-prev' || action === 'exam-question-next' || action === 'exam-question-jump') {
      const session = activeExamSession;
      if (session && !session.finished) {
        captureCurrentExamQuestionDraft();
        const targetIndex = action === 'exam-question-prev' ? session.index - 1
          : action === 'exam-question-next' ? session.index + 1 : Number(actionButton.dataset.index);
        if (Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < session.questions.length) {
          session.index = targetIndex;
          session.questionNavPage = Math.floor(targetIndex / 10);
          session.showAllQuestions = false;
          persistExamDraft(session);
          render();
          if (session.mode === 'timed') updateExamCountdown();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    } else if (action === 'exam-session-submit') {
      const session = activeExamSession;
      if (session && !session.finished) {
        captureCurrentExamQuestionDraft();
        const unanswered = session.answerStatus.filter((answered) => !answered).length;
        const confirmText = unanswered
          ? 'ยังมี ' + unanswered + ' ข้อที่ยังไม่ได้ตอบครบ ต้องการส่งข้อสอบหรือไม่?'
          : 'ยืนยันส่งข้อสอบและดูคะแนนหรือไม่?';
        if (confirm(confirmText)) {
          if (session.mode === 'timed') finishTimedExam('submitted');
          else finishPracticeExam();
        }
      }
    } else if (action === 'exam-session-next') {
      if (activeExamSession) {
        captureCurrentExamQuestionDraft();
        activeExamSession.index = Math.min(activeExamSession.index + 1, activeExamSession.questions.length - 1);
        activeExamSession.questionNavPage = Math.floor(activeExamSession.index / 10);
        activeExamSession.showAllQuestions = false;
        persistExamDraft(activeExamSession);
        render();
      }
    } else if (action === 'exam-session-review-toggle') {
      if (activeExamSession?.finished) {
        activeExamSession.reviewVisible = !activeExamSession.reviewVisible;
        render();
        if (activeExamSession.reviewVisible) window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (action === 'exam-session-restart') {
      if (activeExamSession) startExamSet(activeExamSession.setId, activeExamSession.mode, activeExamSession.durationMinutes || 30);
    } else if (action === 'study-match-term' || action === 'study-match-definition') {
      handleStudyMatching(action, id);
    } else if (action === 'pdf-extract') {
      extractPdfText();
    } else if (action === 'pdf-copy-prompt') {
      copyPdfPrompt();
    } else if (action === 'pdf-parse-json') {
      try { parsePdfAiQuestions(); }
      catch (error) { toast(error.message || 'ตรวจสอบ JSON ไม่สำเร็จ'); }
    } else if (action === 'pdf-save-drafts') {
      savePdfDraftQuestions();
    } else if (action === 'pdf-remove-draft') {
      const index = Number(id);
      if (Number.isInteger(index) && index >= 0 && index < pdfDraftQuestions.length) {
        pdfDraftQuestions.splice(index, 1);
        render();
      }
    } else if (action === 'pdf-clear-drafts') {
      if (confirm('ยกเลิกร่างข้อสอบทั้งหมดที่ยังไม่ได้บันทึกหรือไม่?')) {
        pdfDraftQuestions = [];
        render();
      }
    } else if (action === 'edit-subject') {
      editingSubjectId = id;
      render();
      $('#subjectForm input[name="name"]')?.focus();
    } else if (action === 'cancel-edit-subject') {
      editingSubjectId = null;
      render();
    } else if (action === 'toggle-task') {
      const task = state.tasks.find((item) => item.id === id);
      if (task) { task.done = !task.done; saveState(); render(); }
    } else if (action === 'delete-task') {
      if (confirm('ต้องการลบรายการนี้หรือไม่?')) { state.tasks = state.tasks.filter((item) => item.id !== id); saveState(); render(); toast('ลบรายการแล้ว'); }
    } else if (action === 'mcv-import-selected') {
      importSelectedMyCourseVilleEvents();
    } else if (action === 'mcv-select-visible') {
      selectVisibleMyCourseVilleEvents(true);
    } else if (action === 'mcv-deselect-visible') {
      selectVisibleMyCourseVilleEvents(false);
    } else if (action === 'mcv-clear-preview') {
      myCourseVilleImport = null;
      render();
    } else if (action === 'mcv-calendar-status') {
      runMyCourseVilleConnectionAction('status');
    } else if (action === 'mcv-calendar-sync-now') {
      runMyCourseVilleConnectionAction('sync');
    } else if (action === 'mcv-calendar-preview-saved') {
      previewMyCourseVilleFeed();
    } else if (action === 'mcv-calendar-save-selection') {
      saveMyCourseVilleAutoSelection();
    } else if (action === 'mcv-calendar-clear-preview') {
      myCourseVilleConnectionPreview = null;
      myCourseVillePendingFeedUrl = '';
      render();
    } else if (action === 'mcv-calendar-disconnect') {
      if (confirm('ยกเลิกการเชื่อมต่อ MyCourseVille หรือไม่? งานที่เคยนำเข้าไว้เดิมจะไม่ถูกลบ')) {
        runMyCourseVilleConnectionAction('disconnect');
      }
    } else if (action === 'delete-subject') {
      if (confirm('ต้องการลบรายวิชานี้หรือไม่? งานและข้อสอบเดิมจะยังอยู่ แต่จะไม่ผูกกับรายวิชา')) {
        state.subjects = state.subjects.filter((item) => item.id !== id);
        if (editingSubjectId === id) editingSubjectId = null;
        state.tasks.forEach((task) => { if (task.subjectId === id) task.subjectId = ''; });
        state.questions.forEach((q) => { if (q.subjectId === id) q.subjectId = ''; });
        saveState(); render(); toast('ลบรายวิชาแล้ว');
      }
    } else if (action === 'delete-question') {
      if (confirm('ต้องการลบข้อสอบนี้หรือไม่?')) { state.questions = state.questions.filter((item) => item.id !== id); saveState(); render(); toast('ลบข้อสอบแล้ว'); }
    } else if (action === 'calc-tab') {
      calculatorTab = actionButton.dataset.tab; render();
    } else if (action === 'cancel-quiz') {
      if (confirm('ต้องการออกจากแบบทดสอบหรือไม่? คำตอบที่เลือกจะไม่ถูกบันทึก')) { activeQuiz = null; render(); }
    } else if (action === 'clear-data') {
      if (confirm('ยืนยันล้างรายวิชา งาน ข้อสอบ และประวัติทั้งหมดหรือไม่? แนะนำให้ Export ก่อน')) {
        clearExamTimer(); clearAllExamDrafts(); stopStudyAutoPlay(activeStudySession); state = structuredClone(defaultState); activeStudySession = null; studySetDraft = null; activeExamSession = null; examSetDraft = null; viewingAttemptId = ''; attemptReviewVisible = false; saveState(); goTo('dashboard'); toast('ล้างข้อมูลแล้ว');
      }
    }
  });

  $('#pageContent').addEventListener('submit', (event) => {
    const form = event.target;
    event.preventDefault();
    const data = new FormData(form);
    if (form.id === 'studyPlanSettingsForm') {
      const availableDays = data.getAll('availableDays').map(Number);
      if (!availableDays.length) {
        toast('เลือกวันที่สะดวกอย่างน้อย 1 วันก่อนสร้างแผน');
        return;
      }
      const openGenerated = state.tasks.filter((task) => task.kind === PLAN_TASK_KIND && !task.done);
      if (openGenerated.length && !confirm('สร้างแผนใหม่โดยแทนที่รายการแผนที่ยังไม่เสร็จ ' +
          openGenerated.length + ' รายการหรือไม่? งานต้นฉบับและรายการแผนที่ทำเสร็จแล้วจะคงอยู่')) return;
      const dailyMinutes = Number(data.get('dailyMinutes') || studyPlannerSettings.dailyMinutes);
      const normalized = StudyPlanner.normalizeSettings({ availableDays, dailyMinutes });
      if (!saveStudyPlannerSettings(normalized)) return;
      const plan = generateIntelligentStudyPlan(normalized.availableDays, normalized.dailyMinutes);
      createPlanTasks(plan);
    } else if (form.id === 'studySetImportForm') {
      const title = String(data.get('title') || '').trim();
      const subjectId = String(data.get('subjectId') || '');
      const rawText = String(data.get('rawText') || '');
      const delimiter = String(data.get('delimiter') || 'auto');
      if (!title) { toast('กรุณาตั้งชื่อชุด Flashcards'); return; }
      const parsed = parseStudySetImport(rawText, delimiter);
      if (!parsed.cards.length) { toast('ยังไม่พบข้อมูลคู่คำถาม–คำตอบ ตรวจสอบตัวคั่นและข้อมูลที่วาง'); return; }
      studySetDraft = {
        setId: studySetDraft?.setId || '', title, subjectId, rawText, delimiter,
        cards: studySetDraft?.setId ? studySetDraft.cards : parsed.cards, skipped: parsed.skipped
      };
      render();
      toast('แปลงข้อมูลแล้ว ' + studySetDraft.cards.length + ' บัตร · ตรวจแก้ก่อนบันทึก');
    } else if (form.id === 'examSetImportForm') {
      const title = String(data.get('title') || '').trim();
      const subjectId = String(data.get('subjectId') || '');
      const rawText = String(data.get('rawText') || '');
      if (!title) { toast('กรุณาตั้งชื่อชุดข้อสอบ'); return; }
      try {
        const previousIds = Array.isArray(examSetDraft?.questions) ? examSetDraft.questions.map((question) => question.id || '') : [];
        const questions = parseExamImport(rawText).map((question, index) => ({ ...question, id: previousIds[index] || '' }));
        examSetDraft = { setId: examSetDraft?.setId || '', title, subjectId, rawText, questions };
        render();
        toast('ตรวจพบข้อสอบ ' + questions.length + ' ข้อ · ตรวจตัวอย่างก่อนบันทึก');
      } catch (error) {
        toast(error.message || 'รูปแบบข้อสอบไม่ถูกต้อง');
      }
    } else if (form.id === 'examQuestionAnswerForm') {
      if (activeExamSession?.mode !== 'timed') submitExamAnswer(data);
    } else if (form.id === 'studyModeAnswerForm' || form.id === 'studyShortAnswerForm') {
      const session = activeStudySession;
      if (!session || session.mode === 'flashcards' || session.mode === 'matching') return;
      const item = session.items[session.index];
      const rawAnswer = String(data.get('studyAnswer') || '');
      if (!item || !rawAnswer.trim()) { toast('กรุณาเลือกหรือพิมพ์คำตอบ'); return; }
      if (session.mode === 'multiple_choice') {
        const selected = Number(rawAnswer);
        item.correct = Number.isInteger(selected) && selected === item.correctIndex;
        item.selected = selected;
      } else if (session.mode === 'true_false') {
        item.correct = rawAnswer === item.correctValue;
        item.selected = rawAnswer;
      } else {
        item.correct = normalizeStudyAnswer(rawAnswer) === normalizeStudyAnswer(item.answer);
        item.selected = rawAnswer;
      }
      item.answered = true;
      render();
    } else if (form.id === 'subjectForm') {
      const name = String(data.get('name') || '').trim();
      const code = String(data.get('code') || '').trim();
      const description = String(data.get('description') || '').trim();
      if (!name) return;
      const duplicate = state.subjects.find((subject) =>
        subject.id !== editingSubjectId && subject.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
      );
      if (duplicate) { toast('มีรายวิชาชื่อนี้อยู่แล้ว กรุณาตรวจสอบชื่อวิชา'); return; }

      if (editingSubjectId) {
        const subject = state.subjects.find((item) => item.id === editingSubjectId);
        if (!subject) {
          editingSubjectId = null;
          render();
          toast('ไม่พบรายวิชาที่ต้องการแก้ไข');
          return;
        }
        subject.name = name;
        subject.code = code;
        subject.description = description;
        editingSubjectId = null;
        saveState(); render(); toast('แก้ไขรายวิชาแล้ว');
      } else {
        state.subjects.push({ id: uid(), name, code, description, createdAt: Date.now() });
        saveState(); render(); toast('เพิ่มรายวิชาแล้ว');
      }
    } else if (form.id === 'taskForm') {
      const title = String(data.get('title') || '').trim();
      if (!title) return;
      state.tasks.push({ id: uid(), title, subjectId: String(data.get('subjectId') || ''), due: String(data.get('due') || ''), kind: String(data.get('kind') || 'อื่น ๆ'), notes: String(data.get('notes') || '').trim(), done: false, createdAt: Date.now() });
      saveState(); render(); toast('บันทึกรายการแล้ว');
    } else if (form.id === 'questionForm') {
      const options = [0, 1, 2, 3].map((index) => String(data.get(`option${index}`) || '').trim());
      if (options.some((option) => !option)) { toast('กรุณากรอกตัวเลือกให้ครบ'); return; }
      state.questions.push({ id: uid(), subjectId: String(data.get('subjectId') || ''), topic: String(data.get('topic') || '').trim(), prompt: String(data.get('prompt') || '').trim(), options, answer: Number(data.get('answer')), explanation: String(data.get('explanation') || '').trim(), createdAt: Date.now() });
      saveState(); render(); toast('เพิ่มข้อสอบลงคลังแล้ว');
    } else if (form.id === 'startQuizForm') {
      const subjectId = String(data.get('subjectId') || '');
      const topic = String(data.get('topic') || '');
      const count = Number(data.get('count') || 5);
      const pool = getLegacyQuestions().filter((question) =>
        (!subjectId || question.subjectId === subjectId) &&
        (!topic || String(question.topic || 'ไม่ระบุบท').trim() === topic)
      );
      if (!pool.length) { toast('ไม่พบข้อสอบในรายวิชาและบทที่เลือก'); return; }
      const selected = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
      const title = [subjectId ? subjectName(subjectId) : 'แบบทดสอบรวม', topic || 'ทุกบท'].join(' · ');
      activeQuiz = { questions: selected, subjectId, topic, title };
      render(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (form.id === 'startReviewForm') {
      const reviewPool = getWrongQuestionPool();
      if (!reviewPool.length) { toast('ไม่มีข้อที่ต้องทบทวนแล้ว'); render(); return; }
      const countValue = String(data.get('count') || '5');
      const count = countValue === 'all' ? reviewPool.length : Number(countValue);
      const selected = [...reviewPool].sort(() => Math.random() - 0.5).slice(0, count);
      activeQuiz = { questions: selected, subjectId: '', title: 'ทบทวนข้อที่ตอบผิด' };
      render(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (form.id === 'submitQuizForm') {
      if (!activeQuiz) return;
      const answers = activeQuiz.questions.map((question, index) => Number(data.get(`answer-${index}`)));
      if (answers.some((answer) => !Number.isInteger(answer))) { toast('กรุณาตอบคำถามให้ครบทุกข้อ'); return; }
      const score = activeQuiz.questions.reduce((sum, question, index) => sum + (question.answer === answers[index] ? 1 : 0), 0);
      const attempt = { id: uid(), title: activeQuiz.title, subject: activeQuiz.subjectId ? subjectName(activeQuiz.subjectId) : 'ทุกวิชา', score, total: activeQuiz.questions.length, percent: Math.round((score / activeQuiz.questions.length) * 100), createdAt: Date.now(), details: activeQuiz.questions.map((question, index) => ({ questionId: question.id, topic: question.topic, correct: question.answer === answers[index] })) };
      state.attempts.push(attempt); saveState();
      const quizToReview = activeQuiz.questions.map((question, index) => ({ ...question, selected: answers[index], correct: question.answer === answers[index] }));
      activeQuiz = { result: attempt, review: quizToReview };
      render(); window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  $('#pageContent').addEventListener('input', (event) => {
    if (event.target.id === 'myCourseVilleEventSearch') {
      myCourseVilleSearch = event.target.value;
      const cursor = event.target.selectionStart;
      refreshMyCourseVilleSearchResults();
      const searchInput = $('#myCourseVilleEventSearch');
      if (searchInput) { searchInput.focus(); searchInput.setSelectionRange(cursor, cursor); }
      return;
    }
    if (event.target.id === 'mcvAutoEventSearch') {
      myCourseVilleSearch = event.target.value;
      const cursor = event.target.selectionStart;
      refreshMyCourseVilleAutoEventPreview();
      const searchInput = $('#mcvAutoEventSearch');
      if (searchInput) { searchInput.focus(); searchInput.setSelectionRange(cursor, cursor); }
      return;
    }
    captureExamQuestionDraft(event.target);
    if (studySetDraft && event.target.id === 'studySetTitle') studySetDraft.title = event.target.value;
    if (event.target.id === 'quizgenExamDuration') {
      quizGenExamDurationCustom = event.target.value === 'custom';
      if (!quizGenExamDurationCustom) quizGenExamDuration = Number(event.target.value || 30);
      render();
      return;
    }
    if (event.target.id === 'quizgenExamCustomMinutes') quizGenExamCustomMinutes = event.target.value;
    if (event.target.id === 'quizgenSearch') {
      quizGenSearch = event.target.value;
      const needle = quizGenSearch.trim().toLocaleLowerCase();
      $$('.quizgen-set-card').forEach((card) => { card.hidden = Boolean(needle) && !String(card.dataset.search || '').includes(needle); });
      $$('.quizgen-library-section').forEach((section) => { section.hidden = Boolean(needle) && !section.querySelector('.quizgen-set-card:not([hidden])'); });
      const noResults = $('.quizgen-search-empty');
      const anyVisible = Boolean($('.quizgen-set-card:not([hidden])'));
      if (noResults) noResults.hidden = anyVisible;
    }
    if (examSetDraft && event.target.name === 'title') examSetDraft.title = event.target.value;
    if (examSetDraft && event.target.closest('#examSetImportForm') && event.target.name === 'rawText') {
      examSetDraft.rawText = event.target.value;
      examSetDraft.rawTextChanged = true;
    }
    const studyField = event.target.dataset.studyDraftField;
    const studyIndex = Number(event.target.dataset.studyIndex);
    if (studyField && studySetDraft && Number.isInteger(studyIndex) && studySetDraft.cards[studyIndex]) {
      studySetDraft.cards[studyIndex][studyField] = event.target.value;
      return;
    }
    const field = event.target.dataset.pdfField;
    const index = Number(event.target.dataset.pdfIndex);
    if (!field || !Number.isInteger(index) || !pdfDraftQuestions[index]) return;
    if (field === 'prompt' || field === 'topic' || field === 'explanation') {
      pdfDraftQuestions[index][field] = event.target.value;
    } else if (/^option[0-3]$/.test(field)) {
      pdfDraftQuestions[index].options[Number(field.slice(-1))] = event.target.value;
    }
  });

  $('#pageContent').addEventListener('change', (event) => {
    captureExamQuestionDraft(event.target);
    if (event.target.id === 'myCourseVilleIcsFile') {
      readMyCourseVilleCalendarFile(event.target.files?.[0]);
      return;
    }
    if (event.target.id === 'myCourseVilleEventFilter') {
      myCourseVilleFilter = ['upcoming', 'past', 'all'].includes(event.target.value) ? event.target.value : 'upcoming';
      render();
      return;
    }
    if (event.target.matches('[data-mcv-event-select]')) {
      const item = myCourseVilleImport?.events[Number(event.target.dataset.mcvEventSelect)];
      if (item) {
        if (event.target.checked) myCourseVilleImport.selectedKeys.add(item.uidKey);
        else myCourseVilleImport.selectedKeys.delete(item.uidKey);
        updateMyCourseVilleImportSummary();
      }
      return;
    }
    if (event.target.matches('[data-mcv-auto-event]')) {
      const item = myCourseVilleConnectionPreview?.events[Number(event.target.dataset.mcvAutoEvent)];
      if (item && item.status !== 'CANCELLED') {
        if (event.target.checked) myCourseVilleConnectionPreview.selectedKeys.add(item.uidKey);
        else myCourseVilleConnectionPreview.selectedKeys.delete(item.uidKey);
        refreshMyCourseVilleAutoEventPreview();
      }
      return;
    }
    if (event.target.id === 'mcvAutoEventFilter') {
      myCourseVilleFilter = ['upcoming', 'past', 'all'].includes(event.target.value) ? event.target.value : 'upcoming';
      refreshMyCourseVilleAutoEventPreview();
      return;
    }
    if (event.target.id === 'mcvAutoIncludeNewEvents') {
      if (myCourseVilleConnectionPreview) myCourseVilleConnectionPreview.autoIncludeNewEvents = event.target.checked;
      return;
    }
    if (event.target.matches('[data-mcv-event-subject]')) {
      const item = myCourseVilleImport?.events[Number(event.target.dataset.mcvEventSubject)];
      if (item) myCourseVilleImport.subjectByKey[item.uidKey] = event.target.value;
      return;
    }
    if (studySetDraft && event.target.id === 'studySetSubject') studySetDraft.subjectId = event.target.value;
    if (examSetDraft && event.target.closest('#examSetImportForm') && event.target.name === 'subjectId') examSetDraft.subjectId = event.target.value;
    const field = event.target.dataset.pdfField;
    const index = Number(event.target.dataset.pdfIndex);
    if (field && Number.isInteger(index) && pdfDraftQuestions[index]) {
      if (field === 'include') pdfDraftQuestions[index].include = event.target.checked;
      if (field === 'answer') pdfDraftQuestions[index].answer = Number(event.target.value);
    }
    if (event.target.id === 'quizSubjectFilter') {
      const topicFilter = $('#quizTopicFilter');
      if (topicFilter) topicFilter.innerHTML = topicOptionsHtml(event.target.value);
    }
    if (event.target.id === 'taskFilter') {
      const selected = event.target.value;
      render();
      const filter = $('#taskFilter');
      if (filter) filter.value = selected;
    }
    if (event.target.matches('[data-study-plan-date]')) {
      const task = state.tasks.find((item) => String(item.id) === String(event.target.dataset.id));
      const nextDate = String(event.target.value || '');
      if (!task || task.kind !== PLAN_TASK_KIND) return;
      if (!StudyPlanner.isValidDateKey(nextDate)) {
        toast('กรุณาเลือกวันที่ให้ถูกต้อง');
        render();
        return;
      }
      task.due = nextDate;
      saveState();
      render();
      toast('ย้ายวันในแผนแล้ว · วันครบกำหนดงานต้นฉบับไม่เปลี่ยน');
    }
    if (event.target.id === 'examAnnotationColorPicker') {
      if (activeExamSession && !activeExamSession.reviewOnly && /^#[0-9a-f]{6}$/i.test(String(event.target.value || ''))) {
        activeExamSession.annotationColor = event.target.value;
        persistExamDraft(activeExamSession);
        render();
      }
      return;
    }
    if (event.target.id === 'importFile') importBackup(event.target.files?.[0]);
  });

  // Calculator submissions are delegated separately so results stay in the current view.
  $('#pageContent').addEventListener('submit', (event) => {
    const form = event.target;
    if (form.id === 'mcvCalendarConnectForm') {
      event.preventDefault();
      const feedUrl = String($('#mcvCalendarUrl')?.value || '').trim();
      if (!window.MedStudyFlowCloud?.isSignedIn?.()) { toast('กรุณาเข้าสู่ระบบ MT StudyFlow Cloud ก่อน'); return; }
      if (!feedUrl && !myCourseVilleConnectionStatus?.connected) { toast('กรุณากรอก Calendar URL'); return; }
      previewMyCourseVilleFeed(feedUrl);
      return;
    }
    const data = new FormData(form);
    let html = '';
    if (form.id === 'calcDilution') {
      const c1 = Number(data.get('c1')); const c2 = Number(data.get('c2')); const v2 = Number(data.get('v2'));
      if ([c1, c2, v2].some((n) => !Number.isFinite(n) || n <= 0)) { event.preventDefault(); toast('ค่าทุกช่องต้องเป็นตัวเลขมากกว่า 0'); return; }
      const result = (c2 * v2) / c1;
      html = resultBlock('ปริมาตรสารตั้งต้น (V₁)', `${formatNumber(result)} mL`, `V₁ = (C₂ × V₂) / C₁ = (${c2} × ${v2}) / ${c1}`, `ปริมาตรตัวทำละลายที่ต้องเติมโดยประมาณ = ${(v2 - result) >= 0 ? formatNumber(v2 - result) : 'ตรวจสอบค่าที่กรอก'} mL`);
    } else if (form.id === 'calcMolarity') {
      const moles = Number(data.get('moles')); const volume = Number(data.get('volume'));
      if (![moles, volume].every((n) => Number.isFinite(n) && n > 0)) { event.preventDefault(); toast('ค่าทุกช่องต้องมากกว่า 0'); return; }
      html = resultBlock('ความเข้มข้นโมลาร์ (M)', `${formatNumber(moles / volume)} mol/L`, `M = n / V = ${moles} / ${volume}`, 'ตรวจสอบว่าปริมาตรถูกแปลงเป็นลิตรแล้ว');
    } else if (form.id === 'calcCfu') {
      const colonies = Number(data.get('colonies')); const factor = Number(data.get('factor')); const volume = Number(data.get('volume'));
      if (![colonies, factor, volume].every((n) => Number.isFinite(n) && n > 0)) { event.preventDefault(); toast('ค่าทุกช่องต้องมากกว่า 0'); return; }
      html = resultBlock('จำนวนเชื้อ', `${formatNumber((colonies * factor) / volume)} CFU/mL`, `CFU/mL = colonies × dilution factor / volume = ${colonies} × ${factor} / ${volume}`, 'ตรวจสอบว่า dilution factor ที่กรอกเป็นค่าผกผันของ dilution ที่ใช้จริง และเลือกจำนวนโคโลนีตามเกณฑ์ของการทดลอง');
    } else if (form.id === 'calcHb') {
      const absorbance = Number(data.get('absorbance'));
      const factor = Number(data.get('factor'));
      if (!Number.isFinite(absorbance) || absorbance < 0 || !Number.isFinite(factor) || factor <= 0) {
        event.preventDefault(); toast('Absorbance ต้องไม่น้อยกว่า 0 และ Factor ต้องมากกว่า 0'); return;
      }
      const hb = absorbance * factor;
      html = resultBlock('Hemoglobin (Hb)', `${formatNumber(hb)} g/dL`, `Hb = Abs × Factor = ${absorbance} × ${factor}`, 'ใช้ Factor ที่ตรงกับวิธีตรวจและ Protocol ของการทดลองเท่านั้น');
    } else if (form.id === 'calcWbcDiff') {
      const totalWbc = Number(data.get('totalWbc'));
      const percentage = Number(data.get('percentage'));
      const unit = String(data.get('unit') || '');
      if (!Number.isFinite(totalWbc) || totalWbc <= 0 || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
        event.preventDefault(); toast('Total WBC ต้องมากกว่า 0 และเปอร์เซ็นต์ต้องอยู่ระหว่าง 0–100'); return;
      }
      const absoluteCount = totalWbc * percentage / 100;
      html = resultBlock('Absolute WBC Count', `${formatNumber(absoluteCount)} ${unit}`, `Absolute count = Total WBC × (% / 100) = ${totalWbc} × (${percentage} / 100)`, 'ผลลัพธ์ใช้หน่วยเดียวกับ Total WBC ที่กรอก ควรตรวจสอบหน่วยและรูปแบบการรายงานของห้องปฏิบัติการ');
    } else if (form.id === 'calcPhago') {
      const phagocytes = Number(data.get('phagocytes'));
      const totalWbc = Number(data.get('totalWbc'));
      if (!Number.isInteger(phagocytes) || !Number.isInteger(totalWbc) || totalWbc <= 0 || phagocytes < 0 || phagocytes > totalWbc) {
        event.preventDefault(); toast('กรอกจำนวนเซลล์เป็นจำนวนเต็ม และ Phagocytic WBC ต้องไม่เกิน WBC ทั้งหมด'); return;
      }
      const activity = phagocytes / totalWbc * 100;
      html = resultBlock('Phagocytic Activity', `${formatNumber(activity)}%`, `Phagocytic activity = (Phagocytic WBC / Total WBC) × 100 = (${phagocytes} / ${totalWbc}) × 100`, 'ใช้จำนวนเซลล์และเกณฑ์การนับตาม Protocol ของการทดลอง');
    } else if (form.id === 'calcSerial') {
      const raw = String(data.get('steps') || '').split(',').map((part) => Number(part.trim()));
      if (!raw.length || raw.some((n) => !Number.isFinite(n) || n <= 0)) { event.preventDefault(); toast('กรอกตัวเลขมากกว่า 0 คั่นด้วยจุลภาค'); return; }
      const total = raw.reduce((product, n) => product * n, 1);
      html = resultBlock('Dilution factor รวม', `1:${formatNumber(total)}`, `DF รวม = ${raw.map((n) => `1/${n}`).join(' × ')} = 1/${formatNumber(total)}`, `จำนวนขั้นที่กรอก: ${raw.length} ขั้น`);
    } else {
      return;
    }
    event.preventDefault();
    const result = $('#calcResult', form);
    if (result) { result.innerHTML = html; result.hidden = false; }
  });

  function formatNumber(value) {
    if (!Number.isFinite(value)) return 'ไม่สามารถคำนวณได้';
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 7 }).format(value);
  }
  function resultBlock(label, value, calculation, note) {
    return `<div class="result-top"><div><small>ผลการคำนวณ</small><b>${label}</b></div><strong>${value}</strong></div><div class="result-detail"><b>วิธีคำนวณ</b><span>${escapeHTML(calculation)}</span><small>${escapeHTML(note)}</small></div>`;
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result));
        if (!imported || typeof imported !== 'object') throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
        if (imported.studyPlannerSettings && typeof imported.studyPlannerSettings === 'object') {
          saveStudyPlannerSettings(imported.studyPlannerSettings);
        }
        ['subjects', 'tasks', 'questions', 'attempts', 'bookmarks'].forEach((key) => {
          if (Array.isArray(imported[key])) {
            const map = new Map(state[key].map((item) => [item.id, item]));
            imported[key].forEach((item) => { if (item && typeof item.id === 'string') map.set(item.id, item); });
            state[key] = [...map.values()];
          }
        });
        const importedDrafts = Array.isArray(imported.exam_drafts) ? imported.exam_drafts :
          (imported.examDraft && typeof imported.examDraft === 'object' ? [{ draft: imported.examDraft }] : []);
        if (importedDrafts.length) {
          const records = readExamDraftRecords();
          importedDrafts.forEach((entry) => {
            const sourceDraft = entry?.draft && typeof entry.draft === 'object' ? entry.draft : entry;
            if (!isValidExamDraftPayload(sourceDraft)) return;
            const id = EXAM_DRAFT_UUID_RE.test(String(entry?.id || sourceDraft.draftId || ''))
              ? String(entry?.id || sourceDraft.draftId) : createExamDraftId();
            const existingIndex = records.findIndex((record) => record.id === id);
            const draft = { ...sourceDraft, draftId: id };
            const createdAt = Number(entry?.createdAt || sourceDraft.startedAt) || Date.now();
            const record = { id, createdAt, updatedAt: Number(entry?.updatedAt || sourceDraft.savedAt) || createdAt,
              version: Math.max(1, Number(entry?.version) || 1), draft };
            if (existingIndex >= 0) records[existingIndex] = record;
            else records.push(record);
          });
          writeExamDraftRecords(records);
          notifyExamDraftCloudChange();
        }
        saveState(); render(); toast('นำเข้าข้อมูลสำเร็จ');
      } catch (error) {
        toast(`นำเข้าไม่สำเร็จ: ${error.message}`);
      }
    };
    reader.onerror = () => toast('ไม่สามารถอ่านไฟล์ได้');
    reader.readAsText(file);
  }
  $('#pageContent').addEventListener('click', (event) => {
    if (event.target.id === 'exportData') {
      const payload = { app: 'MedStudyFlow', version: 2, exportedAt: new Date().toISOString(), ...state,
        exam_drafts: getExamDraftSyncRecords(), examDraft: readRawExamDraftForSync(), studyPlannerSettings };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `medstudyflow-backup-${todayISO()}.json`; anchor.click(); URL.revokeObjectURL(url);
      toast('Export ข้อมูลแล้ว');
    }
    if (event.target.closest('[data-action="quiz-review-back"]')) { activeQuiz = null; goTo('quizgen'); }
  });

  // Replace quiz page with score and answer explanations after submission.
  const originalLegacyQuizRenderer = renderLegacyQuizGen;
  const standardLegacyQuizRenderer = originalLegacyQuizRenderer;
  renderLegacyQuizGen = function renderLegacyQuizGenWithResult() {
    if (activeQuiz?.result) {
      const result = activeQuiz.result;
      const review = activeQuiz.review;
      const weak = {};
      review.forEach((q) => { if (!q.correct) weak[q.topic] = (weak[q.topic] || 0) + 1; });
      return `<div class="page-heading"><div><div class="eyebrow">QUIZ RESULT</div><h1>ผลการทำแบบทดสอบ</h1><p class="muted">ทบทวนคำตอบและดูหัวข้อที่ควรกลับไปอ่าน</p></div><button class="btn btn-outline" data-action="quiz-review-back">กลับไป QuizGen</button></div><section class="panel score-panel"><div class="score-ring" style="--score:${result.percent}"><div><strong>${result.percent}%</strong><small>คะแนนของคุณ</small></div></div><div class="score-summary"><span class="eyebrow">YOUR RESULT</span><h2>${result.score} จาก ${result.total} ข้อ</h2><p>${result.percent >= 80 ? 'ทำได้ดีมาก รักษาความสม่ำเสมอในการทบทวนต่อไป' : result.percent >= 60 ? 'ทำได้ดี ลองทบทวนข้อที่ผิดเพื่อเพิ่มความแม่นยำ' : 'ลองกลับไปอ่านเนื้อหาและฝึกทำข้อสอบอีกครั้ง'}</p></div></section>${Object.keys(weak).length ? `<section class="panel"><div class="panel-heading"><div><h3>หัวข้อที่ควรทบทวน</h3><p>อ้างอิงจากข้อที่ตอบผิดในการทำครั้งนี้</p></div></div><div class="weak-topic-list">${Object.entries(weak).map(([topic, count]) => `<div class="weak-topic"><b>${escapeHTML(topic)}</b><span>${count} ข้อที่ตอบผิด</span></div>`).join('')}</div></section>` : '<div class="notice-banner success-banner"><span>✓</span><p><b>ยอดเยี่ยม!</b><br>คุณตอบถูกทุกข้อในการทำครั้งนี้</p></div>'}<section class="panel"><div class="panel-heading"><div><h3>เฉลยและคำอธิบาย</h3><p>ตรวจสอบคำตอบของแต่ละข้อ</p></div></div><div class="review-list">${review.map((q, index) => `<article class="review-item"><div class="review-heading"><b>${index + 1}. ${escapeHTML(q.prompt)}</b><span class="${q.correct ? 'correct-label' : 'wrong-label'}">${q.correct ? '✓ ถูกต้อง' : '✕ ไม่ถูกต้อง'}</span></div><p>คำตอบที่ถูก: <b>${String.fromCharCode(65 + q.answer)}. ${escapeHTML(q.options[q.answer])}</b></p>${!q.correct ? `<p>คำตอบของคุณ: ${String.fromCharCode(65 + q.selected)}. ${escapeHTML(q.options[q.selected])}</p>` : ''}${q.explanation ? `<div class="explanation-box">${escapeHTML(q.explanation)}</div>` : ''}</article>`).join('')}</div></section>`;
    }
    return standardLegacyQuizRenderer();
  };


  function renderQuizGen() {
    if (activeExamSession) return renderExamSession();
    if (activeStudySession) return renderStudySession();
    if (activeQuiz) return renderLegacyQuizGen();
    if (quizGenView === 'history' || viewingAttemptId) return renderExamHistory();
    if (quizGenView === 'review') return renderSpacedReviewDashboard();
    if (quizGenView === 'saved') return renderSavedQuestions();
    return renderNewQuizGen();
  }

  // Bridge lets cloud.js safely load remote data and observe local changes.
  window.MedStudyFlowBridge = {
    onLocalStateChanged: null,
    reconcileLegacyExamDrafts(remoteState, userId) {
      if (!EXAM_DRAFT_UUID_RE.test(String(userId || ''))) return;
      const records = readExamDraftRecords();
      const pending = records.filter((record) => record.legacyIdPending);
      if (!pending.length) return;
      const legacyCloud = (Array.isArray(remoteState?.exam_drafts) ? remoteState.exam_drafts : [])
        .find((record) => String(record.id) === String(userId));
      const localLegacy = pending.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))[0];
      let changed = false;
      if (legacyCloud && localLegacy) {
        const localStarted = Number(localLegacy.draft?.startedAt) || 0;
        const cloudStarted = Number(legacyCloud.draft?.startedAt) || 0;
        const sameSet = String(localLegacy.draft?.setId || '') === String(legacyCloud.draft?.setId || '');
        // The original schema used the account UUID as its sole draft ID. Reuse
        // that ID only when the local and remote payloads identify the same exam run.
        if (sameSet && localStarted && localStarted === cloudStarted &&
            !records.some((record) => record.id === String(userId) && record !== localLegacy)) {
          localLegacy.id = String(userId);
          localLegacy.draft.draftId = String(userId);
          legacyCloud.draft = { ...legacyCloud.draft, draftId: String(userId) };
          localLegacy.version = Math.max(1, Number(legacyCloud.version) || 1);
        }
      }
      records.forEach((record) => {
        if (record.legacyIdPending) {
          record.legacyIdPending = false;
          changed = true;
        }
      });
      if (changed) {
        try { writeExamDraftRecords(records); }
        catch (error) { console.warn('Could not finalize the legacy exam draft migration:', error); }
      }
    },
    getState() {
      const snapshot = structuredClone(state);
      snapshot.exam_drafts = getExamDraftSyncRecords();
      return snapshot;
    },
    replaceState(nextState, options = {}) {
      const preserveFlashcardSession = Boolean(options.preserveStudySession && activeStudySession?.mode === 'flashcards');
      const previousStudySession = preserveFlashcardSession ? activeStudySession : null;
      const preserveQuizGenCreateFlow = currentPage === 'quizgen' &&
        (quizGenCreateMenuOpen || Boolean(quizGenCreateType));
      const preserveQuizGenUi = Boolean(options.preserveStudySession && currentPage === 'quizgen') ||
        preserveQuizGenCreateFlow;
      if (preserveQuizGenCreateFlow && quizGenCreateType === 'flashcards') {
        const form = $('#studySetImportForm');
        if (form) {
          const data = new FormData(form);
          const draft = studySetDraft || { setId: '', cards: [], skipped: 0 };
          studySetDraft = {
            ...draft,
            setId: draft.setId || '',
            title: String(data.get('title') ?? draft.title ?? ''),
            subjectId: String(data.get('subjectId') ?? draft.subjectId ?? ''),
            rawText: String(data.get('rawText') ?? draft.rawText ?? ''),
            delimiter: String(data.get('delimiter') ?? draft.delimiter ?? 'auto'),
            cards: Array.isArray(draft.cards) ? draft.cards : [],
            skipped: Number(draft.skipped) || 0
          };
        }
      } else if (preserveQuizGenCreateFlow && quizGenCreateType === 'exam') {
        const form = $('#examSetImportForm');
        if (form) {
          const data = new FormData(form);
          const previousDraft = examSetDraft;
          const rawText = String(data.get('rawText') ?? previousDraft?.rawText ?? '');
          const hadDraft = Boolean(previousDraft);
          examSetDraft = {
            ...(previousDraft || {}),
            setId: previousDraft?.setId || '',
            title: String(data.get('title') ?? previousDraft?.title ?? ''),
            subjectId: String(data.get('subjectId') ?? previousDraft?.subjectId ?? ''),
            rawText,
            questions: Array.isArray(previousDraft?.questions) ? previousDraft.questions : [],
            rawTextChanged: Boolean(previousDraft?.rawTextChanged || (!hadDraft && rawText.trim()) ||
              (hadDraft && rawText !== String(previousDraft?.rawText || '')))
          };
        }
      }
      const clean = nextState && typeof nextState === 'object' ? nextState : {};
      const nextAppState = {
        subjects: Array.isArray(clean.subjects) ? clean.subjects : [],
        tasks: Array.isArray(clean.tasks) ? clean.tasks : [],
        questions: Array.isArray(clean.questions) ? clean.questions : [],
        attempts: Array.isArray(clean.attempts) ? clean.attempts : [],
        bookmarks: Array.isArray(clean.bookmarks) ? clean.bookmarks : []
      };
      const appDataChanged = stableExamDraftValue(state) !== stableExamDraftValue(nextAppState);
      state = nextAppState;
      const examDraftsChanged = Array.isArray(clean.exam_drafts)
        ? Boolean(applyExamDraftFromCloud(clean.exam_drafts)) : false;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
      catch (error) { console.error('Could not cache cloud data locally:', error); }
      if (!options.preserveStudySession) activeQuiz = null;
      if (previousStudySession) {
        const questionsById = new Map(state.questions.map((question) => [String(question.id), question]));
        const reboundCards = previousStudySession.cards.map((card) => questionsById.get(String(card.id)));
        if (reboundCards.every(Boolean)) {
          previousStudySession.cards = reboundCards;
          activeStudySession = previousStudySession;
        } else {
          activeStudySession = null;
        }
      } else if (!options.preserveStudySession) {
        activeStudySession = null;
      }
      if (!preserveQuizGenUi) {
        studySetDraft = null;
        examSetDraft = null;
        quizGenCreateType = '';
        quizGenCreateMenuOpen = false;
        quizGenFilter = 'all';
        quizGenSearch = '';
        quizGenCardMenu = null;
        quizGenExamLaunchId = '';
      }
      if (appDataChanged || examDraftsChanged) {
        render({ preserveUi: Boolean(options.preserveStudySession) });
      }
      autoSubmitExpiredExamDrafts();
      if (activeExamSession?.mode === 'timed' && !activeExamSession.finished && !activeExamSession.timerId && currentPage === 'quizgen') startExamTimer();
    }
  };

  $('#todayLabel').textContent = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  render();
  autoSubmitExpiredExamDrafts();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', async () => {
      try {
        serviceWorkerRegistration = await navigator.serviceWorker.register('./sw.js');
        scanDueReminders();
      } catch (error) {
        console.warn('PWA offline support unavailable:', error);
      }
    });
  }
  scanDueReminders();
  window.setInterval(scanDueReminders, 60000);
})();
