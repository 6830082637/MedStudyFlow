/* Deterministic Intelligent Study Planner core for MedStudyFlow. */
(function attachStudyPlanner(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedStudyFlowStudyPlanner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createStudyPlanner() {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const PLAN_TASK_KIND = 'แผนอ่านหนังสือ';
  const DEFAULT_SETTINGS = Object.freeze({
    dailyMinutes: 90,
    availableDays: Object.freeze([1, 2, 3, 4, 5]),
    horizonDays: 7
  });
  const TASK_MINUTES = Object.freeze({
    'งานที่ได้รับมอบหมาย': 60,
    'สอบ / Quiz': 90,
    'อ่านหนังสือ': 45,
    'อื่น ๆ': 30
  });

  function normalizeSettings(settings = {}) {
    const rawMinutes = Number(settings.dailyMinutes);
    const safeMinutes = Number.isFinite(rawMinutes) ? Math.round(rawMinutes / 15) * 15 : DEFAULT_SETTINGS.dailyMinutes;
    const availableDays = Array.isArray(settings.availableDays)
      ? [...new Set(settings.availableDays.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b)
      : [...DEFAULT_SETTINGS.availableDays];
    return {
      dailyMinutes: Math.max(15, Math.min(360, safeMinutes)),
      availableDays,
      horizonDays: 7
    };
  }

  function parseDateKey(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    date.setHours(0, 0, 0, 0);
    return date;
  }

  function isValidDateKey(value) {
    return Boolean(parseDateKey(value));
  }

  function toDateKey(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function addDays(date, count) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    result.setDate(result.getDate() + count);
    return result;
  }

  function dayDifference(left, right) {
    return Math.round((Date.UTC(left.getFullYear(), left.getMonth(), left.getDate()) -
      Date.UTC(right.getFullYear(), right.getMonth(), right.getDate())) / DAY_MS);
  }

  function estimateTaskMinutes(task) {
    const supplied = Number(task?.estimatedMinutes);
    if (Number.isFinite(supplied) && supplied > 0) return Math.max(15, Math.min(360, Math.round(supplied / 15) * 15));
    return TASK_MINUTES[String(task?.kind || 'อื่น ๆ')] || 30;
  }

  function buildStudyPlan({
    tasks = [],
    weakTopics = [],
    flashcardSets = [],
    settings = {},
    now = Date.now(),
    startDate = '',
    horizonDays = 7
  } = {}) {
    const normalized = normalizeSettings(settings);
    const horizon = Math.max(1, Math.min(14, Math.floor(Number(horizonDays) || normalized.horizonDays)));
    const start = parseDateKey(startDate) || (() => {
      const date = new Date(now);
      date.setHours(0, 0, 0, 0);
      return date;
    })();
    const end = addDays(start, horizon - 1);
    const available = new Set(normalized.availableDays);
    const daySlots = Array.from({ length: horizon }, (_, offset) => {
      const date = addDays(start, offset);
      return {
        date: toDateKey(date),
        weekday: date.getDay(),
        remaining: available.has(date.getDay()) ? normalized.dailyMinutes : 0
      };
    });

    const candidates = [];
    const excludedGenerated = (task) => String(task?.kind || '') === PLAN_TASK_KIND;
    (tasks || []).forEach((task) => {
      if (!task || task.done || excludedGenerated(task)) return;
      const dueDate = task.due ? parseDateKey(task.due) : null;
      if (task.due && !dueDate) return;
      if (dueDate && dueDate > end) return;
      const daysLeft = dueDate ? dayDifference(dueDate, start) : null;
      let priority = 35;
      let reason = 'งานที่ยังไม่กำหนดวันส่ง';
      if (daysLeft !== null && daysLeft < 0) {
        priority = 120 + Math.min(30, Math.abs(daysLeft));
        reason = 'งานเลยกำหนด ' + Math.abs(daysLeft) + ' วัน';
      } else if (daysLeft === 0) {
        priority = 115;
        reason = 'งานครบกำหนดวันนี้';
      } else if (daysLeft !== null && daysLeft <= 3) {
        priority = 100 - daysLeft * 3;
        reason = 'ใกล้กำหนดส่งในอีก ' + daysLeft + ' วัน';
      } else if (daysLeft !== null) {
        priority = 80 - daysLeft;
        reason = 'มีกำหนดส่งภายใน 7 วัน';
      }
      const minutes = estimateTaskMinutes(task);
      candidates.push({
        sourceType: 'task',
        sourceId: String(task.id || ''),
        sourceTitle: String(task.title || 'งานที่ยังไม่เสร็จ'),
        title: 'ทำงาน: ' + String(task.title || 'งานที่ยังไม่เสร็จ'),
        subjectId: String(task.subjectId || ''),
        deadline: dueDate ? toDateKey(dueDate) : '',
        minutes,
        remainingMinutes: minutes,
        priority,
        reason,
        sortDate: dueDate ? dueDate.getTime() : Number.MAX_SAFE_INTEGER
      });
    });

    const weakSeen = new Set();
    (weakTopics || []).forEach((item) => {
      const total = Math.max(0, Number(item?.total ?? item?.answered) || 0);
      const accuracy = Number(item?.accuracy);
      const topic = String(item?.topic || '').trim();
      const subject = String(item?.subject || '').trim();
      const key = String(item?.subjectId || '') + '|' + topic.toLocaleLowerCase();
      if (!topic || total < 3 || !Number.isFinite(accuracy) || accuracy >= 70 || weakSeen.has(key)) return;
      weakSeen.add(key);
      candidates.push({
        sourceType: 'weak-topic',
        sourceId: key,
        sourceTitle: topic,
        title: 'ทบทวนหัวข้อ: ' + topic,
        subjectId: String(item.subjectId || ''),
        deadline: '',
        minutes: 45,
        remainingMinutes: 45,
        priority: 75 + Math.min(10, Math.round((70 - accuracy) / 5)),
        reason: 'ผลสอบมีความแม่นยำ ' + Math.round(accuracy) + '% จาก ' + total + ' คำตอบ',
        sortDate: Number.MAX_SAFE_INTEGER - 1
      });
    });

    const setSeen = new Set();
    (flashcardSets || []).forEach((set) => {
      const dueCards = Array.isArray(set?.dueCards) ? set.dueCards : [];
      const dueCount = Math.max(dueCards.length, Number(set?.dueCount) || 0);
      const setId = String(set?.id || '');
      if (!setId || !dueCount || setSeen.has(setId)) return;
      setSeen.add(setId);
      const minutes = Math.min(60, Math.max(15, Math.ceil(dueCount / 5) * 15));
      candidates.push({
        sourceType: 'flashcards',
        sourceId: setId,
        sourceTitle: String(set.title || 'ชุด Flashcards'),
        title: 'ทบทวน Flashcards: ' + String(set.title || 'ชุดการเรียน'),
        subjectId: String(set.subjectId || ''),
        deadline: '',
        minutes,
        remainingMinutes: minutes,
        priority: 65 + Math.min(10, Math.floor(dueCount / 5)),
        reason: dueCount + ' บัตรใหม่หรือถึงกำหนดภายใน 7 วัน',
        sortDate: Number.MAX_SAFE_INTEGER
      });
    });

    candidates.sort((a, b) => b.priority - a.priority || a.sortDate - b.sortDate ||
      a.title.localeCompare(b.title, 'th'));

    const sessions = [];
    const unscheduled = [];
    candidates.forEach((candidate) => {
      let remaining = candidate.remainingMinutes;
      const parts = [];
      for (const slot of daySlots) {
        if (remaining <= 0) break;
        if (slot.remaining <= 0) continue;
        const minutes = Math.min(remaining, slot.remaining);
        slot.remaining -= minutes;
        remaining -= minutes;
        parts.push({
          title: candidate.title,
          subjectId: candidate.subjectId,
          scheduledDate: slot.date,
          minutes,
          reason: candidate.reason,
          deadline: candidate.deadline,
          isLate: Boolean(candidate.deadline && slot.date > candidate.deadline),
          sourceType: candidate.sourceType,
          sourceId: candidate.sourceId,
          sourceTitle: candidate.sourceTitle,
          priority: candidate.priority,
          partNumber: parts.length + 1
        });
      }
      const partCount = parts.length;
      parts.forEach((part) => {
        sessions.push({
          ...part,
          partCount,
          title: partCount > 1
            ? part.title + ' (ช่วง ' + part.partNumber + '/' + partCount + ')'
            : part.title
        });
      });
      if (remaining > 0) {
        unscheduled.push({
          sourceType: candidate.sourceType,
          sourceId: candidate.sourceId,
          title: candidate.title,
          reason: candidate.reason,
          remainingMinutes: remaining,
          requestedMinutes: candidate.minutes,
          deadline: candidate.deadline
        });
      }
    });

    const scheduledByDay = new Map();
    sessions.forEach((session) => scheduledByDay.set(
      session.scheduledDate,
      (scheduledByDay.get(session.scheduledDate) || 0) + session.minutes
    ));
    const totalMinutes = sessions.reduce((sum, session) => sum + session.minutes, 0);
    const capacityMinutes = daySlots.reduce((sum, slot) => sum + (available.has(slot.weekday) ? normalized.dailyMinutes : 0), 0);
    return {
      startDate: toDateKey(start),
      endDate: toDateKey(end),
      horizonDays: horizon,
      dailyMinutes: normalized.dailyMinutes,
      availableDays: [...normalized.availableDays],
      sessions,
      unscheduled,
      totalMinutes,
      capacityMinutes,
      scheduledCount: sessions.length,
      candidateCount: candidates.length,
      days: daySlots.map((slot) => ({
        date: slot.date,
        weekday: slot.weekday,
        scheduledMinutes: scheduledByDay.get(slot.date) || 0,
        capacityMinutes: available.has(slot.weekday) ? normalized.dailyMinutes : 0
      }))
    };
  }

  return Object.freeze({
    DAY_MS,
    PLAN_TASK_KIND,
    DEFAULT_SETTINGS,
    normalizeSettings,
    parseDateKey,
    isValidDateKey,
    estimateTaskMinutes,
    buildStudyPlan
  });
});
