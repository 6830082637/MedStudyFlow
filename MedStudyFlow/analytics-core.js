/* Advanced Learning Analytics aggregation for MedStudyFlow. */
(function attachAnalytics(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedStudyFlowAnalytics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createAnalytics() {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const WEEK_MS = 7 * DAY_MS;
  const META_KEY = '__msfSpacedRepetitionV1';

  function asTimestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const parsed = Date.parse(value || '');
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function decode(value) {
    try { return decodeURIComponent(value); }
    catch { return value; }
  }

  function topicFromMarker(value) {
    const topic = String(value || '');
    if (topic.startsWith('__MSF_SET__|')) {
      const parts = topic.split('|');
      return parts.length >= 3 ? decode(parts.slice(2).join('|')) : '';
    }
    if (topic.startsWith('__MSF_EXAM__|')) {
      const parts = topic.slice('__MSF_EXAM__|'.length).split('|');
      return parts.length >= 3 ? decode(parts[2]) : '';
    }
    return topic;
  }

  function getQuestionTopic(question, detail) {
    const detailTopic = topicFromMarker(detail?.topic);
    if (detailTopic && !detailTopic.startsWith('__MSF_')) return detailTopic;
    const snapshot = detail?.questionSnapshot;
    const snapshotTopic = topicFromMarker(snapshot?.topic);
    if (snapshotTopic && !snapshotTopic.startsWith('__MSF_')) return snapshotTopic;
    const currentTopic = topicFromMarker(question?.topic);
    if (currentTopic && !currentTopic.startsWith('__MSF_')) return currentTopic;
    return 'ไม่ระบุบท';
  }

  function getPercent(attempt) {
    const score = Number(attempt?.score);
    const total = Number(attempt?.total);
    const stored = Number(attempt?.percent);
    if (Number.isFinite(score) && Number.isFinite(total) && total > 0) {
      return Math.max(0, Math.min(100, score / total * 100));
    }
    return Number.isFinite(stored) ? Math.max(0, Math.min(100, stored)) : null;
  }

  function getSessionMeta(attempt) {
    if (!Array.isArray(attempt?.details)) return null;
    return attempt.details.find((detail) => detail && detail.sessionMeta)?.sessionMeta || null;
  }

  function getMode(attempt) {
    const meta = getSessionMeta(attempt);
    if (meta?.mode === 'timed') return 'สอบจับเวลา';
    if (meta?.mode === 'practice') return 'โหมดฝึก';
    const title = String(attempt?.title || '');
    if (title.includes('สอบจับเวลา')) return 'สอบจับเวลา';
    if (title.includes('โหมดฝึก')) return 'โหมดฝึก';
    if (title.includes('Multiple Choice')) return 'Multiple Choice';
    if (title.includes('ถูก / ผิด')) return 'ถูก / ผิด';
    if (title.includes('จับคู่')) return 'จับคู่';
    if (title.includes('เติมคำสั้น ๆ')) return 'เติมคำสั้น ๆ';
    if (title.includes('Flashcards')) return 'Flashcards (เดิม)';
    return 'คลังข้อสอบเดิม / อื่น ๆ';
  }

  function getWeekStart(timestamp) {
    const date = new Date(timestamp);
    date.setHours(0, 0, 0, 0);
    const daysSinceMonday = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - daysSinceMonday);
    return date.getTime();
  }

  function addAccuracy(target, correct, total) {
    target.correct += correct;
    target.total += total;
  }

  function withAccuracy(item) {
    return { ...item, accuracy: item.total ? Math.round(item.correct / item.total * 100) : null };
  }

  const EXAM_TYPE_NAMES = Object.freeze({
    MCQ: 'ปรนัย',
    TRUE_FALSE: 'ถูก / ผิด',
    MATCHING: 'จับคู่',
    SHORT_ANSWER: 'เติมคำสั้น ๆ'
  });

  function getExamQuestionType(question, detail) {
    const snapshot = detail?.questionSnapshot && typeof detail.questionSnapshot === 'object'
      ? detail.questionSnapshot : null;
    const candidates = [snapshot, question, detail].filter(Boolean);
    for (const candidate of candidates) {
      const explicitType = String(candidate.examType || candidate.questionType || candidate.type || '').toUpperCase();
      if (Object.prototype.hasOwnProperty.call(EXAM_TYPE_NAMES, explicitType)) return EXAM_TYPE_NAMES[explicitType];
      const marker = String(candidate.topic || '');
      if (marker.startsWith('__MSF_EXAM__|')) {
        const parts = marker.split('|');
        const type = decode(parts[3] || '').toUpperCase();
        if (Object.prototype.hasOwnProperty.call(EXAM_TYPE_NAMES, type)) return EXAM_TYPE_NAMES[type];
      }
    }
    return 'ไม่ระบุประเภท';
  }

  function createExamBreakdownItem(labels) {
    return {
      ...labels,
      correct: 0,
      wrong: 0,
      unanswered: 0,
      answered: 0,
      shown: 0,
      attemptIds: new Set()
    };
  }

  function recordExamOutcome(item, detail, attemptId) {
    item.attemptIds.add(attemptId);
    item.shown += 1;
    if (detail.answered === false) {
      item.unanswered += 1;
      return;
    }
    item.answered += 1;
    if (detail.correct === true) item.correct += 1;
    else item.wrong += 1;
  }

  function finalizeExamBreakdown(map) {
    return [...map.values()].map((item) => ({
      ...item,
      attempts: item.attemptIds.size,
      accuracy: item.answered ? Math.round(item.correct / item.answered * 100) : null,
      errorRate: item.answered ? Math.round(item.wrong / item.answered * 100) : null,
      sampleCount: item.answered
    })).map(({ attemptIds, ...item }) => item)
      .sort((a, b) => {
        const accuracyA = a.accuracy === null ? 101 : a.accuracy;
        const accuracyB = b.accuracy === null ? 101 : b.accuracy;
        return accuracyA - accuracyB || b.answered - a.answered || b.attempts - a.attempts;
      });
  }

  function buildExamAnalytics({ attempts = [], questions = [] } = {}) {
    const questionById = new Map((questions || []).map((question) => [String(question.id), question]));
    const subjectMap = new Map();
    const topicMap = new Map();
    const typeMap = new Map();
    const modeMap = new Map();
    const questionMap = new Map();
    const detailedAttemptIds = new Set();
    let answeredCount = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let elapsedSeconds = 0;
    let elapsedSessions = 0;

    (attempts || []).forEach((attempt, attemptIndex) => {
      const attemptId = String(attempt?.id || 'attempt-' + attemptIndex);
      const details = Array.isArray(attempt?.details)
        ? attempt.details.filter((detail) => detail && typeof detail.correct === 'boolean')
        : [];
      if (details.length) detailedAttemptIds.add(attemptId);

      const sessionMeta = getSessionMeta(attempt);
      const subject = String(attempt?.subject || 'ไม่ระบุรายวิชา').trim() || 'ไม่ระบุรายวิชา';
      const mode = getMode(attempt);
      if (!modeMap.has(mode)) {
        modeMap.set(mode, {
          name: mode, attempts: 0, scoreSum: 0, scoreCount: 0,
          correct: 0, wrong: 0, unanswered: 0, answered: 0,
          elapsedSeconds: 0, elapsedSessions: 0
        });
      }
      const modeItem = modeMap.get(mode);
      modeItem.attempts += 1;
      const scorePercent = getPercent(attempt);
      if (scorePercent !== null) {
        modeItem.scoreSum += scorePercent;
        modeItem.scoreCount += 1;
      }
      const duration = Number(sessionMeta?.elapsedSeconds);
      if (Number.isFinite(duration) && duration > 0) {
        elapsedSeconds += duration;
        elapsedSessions += 1;
        modeItem.elapsedSeconds += duration;
        modeItem.elapsedSessions += 1;
      }

      for (const detail of details) {
        const questionId = String(detail.questionId || '');
        const currentQuestion = questionById.get(questionId);
        const snapshot = detail.questionSnapshot && typeof detail.questionSnapshot === 'object'
          ? detail.questionSnapshot : null;
        const question = snapshot || currentQuestion || {};
        const topic = getQuestionTopic(question, detail);
        const type = getExamQuestionType(question, detail);
        const answered = detail.answered !== false;
        const correct = answered && detail.correct === true;
        const outcome = { ...detail, answered, correct };

        if (!subjectMap.has(subject)) subjectMap.set(subject, createExamBreakdownItem({ name: subject }));
        if (!topicMap.has(subject + '::' + topic)) {
          topicMap.set(subject + '::' + topic, createExamBreakdownItem({ subject, topic }));
        }
        if (!typeMap.has(type)) typeMap.set(type, createExamBreakdownItem({ name: type }));
        recordExamOutcome(subjectMap.get(subject), outcome, attemptId);
        recordExamOutcome(topicMap.get(subject + '::' + topic), outcome, attemptId);
        recordExamOutcome(typeMap.get(type), outcome, attemptId);

        if (answered) {
          answeredCount += 1;
          if (correct) {
            correctCount += 1;
            modeItem.correct += 1;
          } else {
            wrongCount += 1;
            modeItem.wrong += 1;
          }
          modeItem.answered += 1;
        } else {
          unansweredCount += 1;
          modeItem.unanswered += 1;
        }

        const prompt = String(question.prompt || detail.prompt || '').trim();
        if (!prompt) continue;
        const questionKey = [subject, topic, type, questionId || prompt].join('::');
        if (!questionMap.has(questionKey)) {
          questionMap.set(questionKey, createExamBreakdownItem({
            questionId: questionId || null,
            prompt,
            subject,
            topic,
            type
          }));
        }
        recordExamOutcome(questionMap.get(questionKey), outcome, attemptId);
      }
    });

    const modes = [...modeMap.values()].map((item) => ({
      ...item,
      averageScore: item.scoreCount ? Math.round(item.scoreSum / item.scoreCount) : null,
      accuracy: item.answered ? Math.round(item.correct / item.answered * 100) : null,
      averageElapsedMinutes: item.elapsedSessions
        ? Math.round(item.elapsedSeconds / item.elapsedSessions / 60 * 10) / 10
        : null
    })).sort((a, b) => b.attempts - a.attempts || a.name.localeCompare(b.name, 'th'));
    const frequentMisses = finalizeExamBreakdown(questionMap)
      .filter((item) => item.answered >= 2 && item.wrong >= 2)
      .sort((a, b) => b.wrong - a.wrong || (a.accuracy ?? 101) - (b.accuracy ?? 101) || b.answered - a.answered)
      .slice(0, 10);

    return {
      attempts: (attempts || []).length,
      detailedAttempts: detailedAttemptIds.size,
      summaryOnlyAttempts: Math.max(0, (attempts || []).length - detailedAttemptIds.size),
      shownCount: answeredCount + unansweredCount,
      answeredCount,
      correctCount,
      wrongCount,
      unansweredCount,
      accuracy: answeredCount ? Math.round(correctCount / answeredCount * 100) : null,
      averageElapsedMinutes: elapsedSessions
        ? Math.round(elapsedSeconds / elapsedSessions / 60 * 10) / 10
        : null,
      elapsedSessions,
      subjects: finalizeExamBreakdown(subjectMap),
      topics: finalizeExamBreakdown(topicMap),
      types: finalizeExamBreakdown(typeMap),
      modes,
      frequentMisses
    };
  }

  function normalizeRecommendationText(value) {
    return String(value || '').normalize('NFKC').toLocaleLowerCase()
      .replace(/[^\\p{L}\\p{N}]+/gu, ' ').trim();
  }

  function buildFlashcardRecommendations({
    attempts = [],
    questions = [],
    subjects = [],
    now = Date.now(),
    scheduler = null,
    limit = 50
  } = {}) {
    const exam = buildExamAnalytics({ attempts, questions });
    const subjectNames = new Map((subjects || []).map((subject) => [
      String(subject.id), String(subject.name || '').trim()
    ]));
    const subjectCompatible = (cardSubject, examSubject) => {
      const left = normalizeRecommendationText(cardSubject);
      const right = normalizeRecommendationText(examSubject);
      return !left || !right || left === right;
    };
    const weakTopics = exam.topics.filter((item) => item.answered >= 3 &&
      item.accuracy !== null && item.accuracy < 70);
    const frequentMisses = exam.frequentMisses;
    const nextWeekAt = now + 7 * DAY_MS;
    const recommendationsById = new Map();

    (questions || []).forEach((card) => {
      const marker = String(card?.topic || '');
      if (!marker.startsWith('__MSF_SET__|')) return;
      const parts = marker.split('|');
      if (parts.length < 3) return;
      const setId = decode(parts[1] || '');
      const setTitle = decode(parts.slice(2).join('|'));
      const cardId = String(card.id || '');
      if (!cardId || recommendationsById.has(cardId)) return;

      const subjectId = String(card.subjectId || '');
      const cardSubject = subjectNames.get(subjectId) || '';
      const reviewState = scheduler?.getState
        ? scheduler.getState(card.options, now)
        : { isNew: true, dueAt: now, reviewCount: 0, lapses: 0, repetitions: 0, intervalDays: 0 };
      const dueAt = Number(reviewState.dueAt) || now;
      const isDueNow = dueAt <= now;
      const isDueSoon = !isDueNow && dueAt <= nextWeekAt;
      const matchedWeakTopics = weakTopics.filter((item) =>
        normalizeRecommendationText(item.topic) === normalizeRecommendationText(setTitle) &&
        subjectCompatible(cardSubject, item.subject)
      );
      const normalizedPrompt = normalizeRecommendationText(card.prompt);
      const matchedMisses = normalizedPrompt
        ? frequentMisses.filter((item) =>
            normalizeRecommendationText(item.prompt) === normalizedPrompt &&
            subjectCompatible(cardSubject, item.subject)
          )
        : [];
      const lapses = Math.max(0, Number(reviewState.lapses) || 0);
      const signals = {
        dueNow: isDueNow,
        dueSoon: isDueSoon,
        lapses: lapses > 0,
        weakTopic: matchedWeakTopics.length > 0,
        frequentMiss: matchedMisses.length > 0,
        isNew: Boolean(reviewState.isNew)
      };
      if (!Object.values(signals).some(Boolean)) return;

      const reasons = [];
      let priorityScore = 0;
      if (isDueNow) {
        priorityScore += 40 + (dueAt < now ? Math.min(20, Math.ceil((now - dueAt) / DAY_MS)) : 0);
        reasons.push(reviewState.isNew ? 'บัตรใหม่ที่ยังไม่เคยทบทวน' : 'ถึงรอบทบทวนแล้ว');
      } else if (isDueSoon) {
        priorityScore += 18;
        reasons.push('ถึงรอบทบทวนภายใน 7 วัน');
      }
      if (lapses > 0) {
        priorityScore += Math.min(55, 25 + lapses * 10);
        reasons.push('เคยกด Again ' + lapses + ' ครั้ง');
      }
      matchedWeakTopics.forEach((item) => {
        priorityScore += 70;
        reasons.push('ผลสอบหัวข้อ ' + item.topic + ' มีความแม่นยำ ' + item.accuracy +
          '% จาก ' + item.answered + ' คำตอบ' + (item.subject ? ' · ' + item.subject : ''));
      });
      matchedMisses.forEach((item) => {
        priorityScore += 90;
        reasons.push('โจทย์ที่ตรงกับบัตรนี้ตอบผิด ' + item.wrong + ' จาก ' + item.answered + ' ครั้ง');
      });

      recommendationsById.set(cardId, {
        cardId,
        setId,
        setTitle,
        subject: cardSubject,
        prompt: String(card.prompt || ''),
        dueAt,
        isNew: Boolean(reviewState.isNew),
        lapses,
        reviewCount: Math.max(0, Number(reviewState.reviewCount) || 0),
        repetitions: Math.max(0, Number(reviewState.repetitions) || 0),
        priorityScore,
        priority: priorityScore >= 100 ? 'สูง' : priorityScore >= 60 ? 'ปานกลาง' : 'ทั่วไป',
        reasons: [...new Set(reasons)],
        signals
      });
    });

    const items = [...recommendationsById.values()].sort((a, b) =>
      b.priorityScore - a.priorityScore ||
      Number(a.dueAt || 0) - Number(b.dueAt || 0) ||
      a.setTitle.localeCompare(b.setTitle, 'th') ||
      a.prompt.localeCompare(b.prompt, 'th')
    );
    const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 50)));
    return {
      total: items.length,
      dueNow: items.filter((item) => item.signals.dueNow).length,
      dueSoon: items.filter((item) => item.signals.dueSoon).length,
      examSignals: items.filter((item) => item.signals.weakTopic || item.signals.frequentMiss).length,
      lapses: items.filter((item) => item.signals.lapses).length,
      items: items.slice(0, safeLimit)
    };
  }

  function buildLearningAnalytics({
    attempts = [],
    questions = [],
    rangeDays = 90,
    now = Date.now(),
    scheduler = null
  } = {}) {
    const safeRange = [30, 90, 365, 0].includes(Number(rangeDays)) ? Number(rangeDays) : 90;
    const startAt = safeRange ? now - safeRange * DAY_MS : 0;
    const previousStartAt = safeRange ? startAt - safeRange * DAY_MS : 0;
    const questionById = new Map((questions || []).map((question) => [String(question.id), question]));
    const all = (attempts || []).map((attempt) => ({
      ...attempt,
      analyticsTime: asTimestamp(attempt?.createdAt),
      analyticsPercent: getPercent(attempt)
    })).filter((attempt) => attempt.analyticsTime > 0 && attempt.analyticsPercent !== null)
      .sort((a, b) => a.analyticsTime - b.analyticsTime);

    const selected = safeRange ? all.filter((attempt) => attempt.analyticsTime >= startAt && attempt.analyticsTime <= now) : all;
    const previous = safeRange ? all.filter((attempt) => attempt.analyticsTime >= previousStartAt && attempt.analyticsTime < startAt) : [];
    const average = (rows) => rows.length
      ? rows.reduce((sum, item) => sum + item.analyticsPercent, 0) / rows.length
      : null;
    const mean = average(selected);
    const previousMean = average(previous);
    const detailRows = [];
    const subjectMap = new Map();
    const topicMap = new Map();
    const modeMap = new Map();
    let answeredCount = 0;
    let correctCount = 0;
    let unansweredCount = 0;
    let elapsedSeconds = 0;
    let timedAttempts = 0;

    for (const attempt of selected) {
      const subject = String(attempt.subject || 'ไม่ระบุรายวิชา').trim() || 'ไม่ระบุรายวิชา';
      if (!subjectMap.has(subject)) subjectMap.set(subject, { name: subject, attempts: 0, correct: 0, total: 0 });
      const subjectItem = subjectMap.get(subject);
      subjectItem.attempts += 1;

      const sessionMeta = getSessionMeta(attempt);
      if (Number(sessionMeta?.elapsedSeconds) > 0) {
        elapsedSeconds += Number(sessionMeta.elapsedSeconds);
        timedAttempts += 1;
      }

      const mode = getMode(attempt);
      if (!modeMap.has(mode)) modeMap.set(mode, { name: mode, attempts: 0, scoreSum: 0, total: 0 });
      const modeItem = modeMap.get(mode);
      modeItem.attempts += 1;
      modeItem.scoreSum += attempt.analyticsPercent;
      modeItem.total += 1;

      const details = Array.isArray(attempt.details)
        ? attempt.details.filter((detail) => detail && typeof detail.correct === 'boolean')
        : [];
      if (details.length) {
        for (const detail of details) {
          const answered = detail.answered !== false;
          const question = questionById.get(String(detail.questionId || ''));
          const topic = getQuestionTopic(question, detail);
          const key = subject + '::' + topic;
          if (!topicMap.has(key)) topicMap.set(key, { subject, topic, correct: 0, total: 0, attempts: 0 });
          const topicItem = topicMap.get(key);
          topicItem.attempts += 1;

          if (answered) {
            answeredCount += 1;
            subjectItem.total += 1;
            topicItem.total += 1;
            if (detail.correct) {
              correctCount += 1;
              subjectItem.correct += 1;
              topicItem.correct += 1;
            }
          } else {
            unansweredCount += 1;
          }
          detailRows.push({ time: attempt.analyticsTime, subject, topic, correct: detail.correct, answered });
        }
      } else {
        const score = Number(attempt.score);
        const total = Number(attempt.total);
        if (Number.isFinite(score) && Number.isFinite(total) && total > 0) {
          subjectItem.correct += score;
          subjectItem.total += total;
          answeredCount += total;
          correctCount += score;
        }
      }
    }

    const subjectRows = [...subjectMap.values()].map(withAccuracy)
      .sort((a, b) => (b.accuracy ?? -1) - (a.accuracy ?? -1));
    const topicRows = [...topicMap.values()].map(withAccuracy)
      .map((item) => ({
        ...item,
        status: item.total >= 5 && item.accuracy >= 85 ? 'ชำนาญ'
          : item.total >= 3 && item.accuracy < 70 ? 'ควรทบทวน'
            : 'กำลังพัฒนา'
      }))
      .sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101) || b.total - a.total);
    const modeRows = [...modeMap.values()]
      .map((item) => ({ ...item, averagePercent: item.total ? Math.round(item.scoreSum / item.total) : null }))
      .sort((a, b) => b.attempts - a.attempts);
    const exam = buildExamAnalytics({ attempts: selected, questions });

    const weeklyStart = getWeekStart(now) - 7 * WEEK_MS;
    const weeks = Array.from({ length: 8 }, (_, index) => {
      const start = weeklyStart + index * WEEK_MS;
      const end = start + WEEK_MS;
      return { startAt: start, label: new Date(start).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }), attempts: 0, correct: 0, total: 0 };
    });
    const weekByStart = new Map(weeks.map((week) => [week.startAt, week]));
    for (const attempt of selected) {
      const key = getWeekStart(attempt.analyticsTime);
      const week = weekByStart.get(key);
      if (week) week.attempts += 1;
    }
    for (const detail of detailRows) {
      const week = weekByStart.get(getWeekStart(detail.time));
      if (week && detail.answered) {
        week.total += 1;
        if (detail.correct) week.correct += 1;
      }
    }
    const weekly = weeks.map((week) => ({
      ...week,
      accuracy: week.total ? Math.round(week.correct / week.total * 100) : null
    }));

    const trend = selected.slice(-10).map((attempt) => ({
      title: attempt.title || 'แบบทดสอบ',
      percent: Math.round(attempt.analyticsPercent),
      time: attempt.analyticsTime
    }));
    const recentFive = selected.slice(-5);
    const previousFive = selected.slice(-10, -5);
    const recentMean = average(recentFive);
    const previousFiveMean = average(previousFive);
    const improvement = recentMean !== null && previousFiveMean !== null
      ? Math.round(recentMean - previousFiveMean)
      : null;

    const cardRecords = (questions || []).filter((question) =>
      String(question.topic || '').startsWith('__MSF_SET__|'));
    const spacedStates = cardRecords.map((card) => scheduler?.getState
      ? scheduler.getState(card.options, now)
      : { isNew: true, dueAt: now, repetitions: 0, reviewCount: 0, lapses: 0, intervalDays: 0, easeFactor: 2.5 });
    const spaced = {
      total: cardRecords.length,
      newCards: spacedStates.filter((item) => item.isNew).length,
      dueNow: spacedStates.filter((item) => item.dueAt <= now).length,
      dueNext7Days: spacedStates.filter((item) => item.dueAt <= now + 7 * DAY_MS).length,
      scheduled: spacedStates.filter((item) => item.dueAt > now).length,
      mature: spacedStates.filter((item) => !item.isNew && item.repetitions >= 3).length,
      reviewCount: spacedStates.reduce((sum, item) => sum + item.reviewCount, 0),
      lapses: spacedStates.reduce((sum, item) => sum + item.lapses, 0),
      averageIntervalDays: spacedStates.length
        ? Math.round(spacedStates.reduce((sum, item) => sum + item.intervalDays, 0) / spacedStates.length * 10) / 10
        : 0
    };

    return {
      rangeDays: safeRange,
      rangeStartAt: startAt,
      attempts: selected.length,
      previousAttempts: previous.length,
      averagePercent: mean === null ? null : Math.round(mean),
      bestPercent: selected.length ? Math.round(Math.max(...selected.map((item) => item.analyticsPercent))) : null,
      previousAveragePercent: previousMean === null ? null : Math.round(previousMean),
      averageChange: mean !== null && previousMean !== null ? Math.round(mean - previousMean) : null,
      activeDays: new Set(selected.map((item) => {
        const date = new Date(item.analyticsTime);
        return [date.getFullYear(), date.getMonth(), date.getDate()].join('-');
      })).size,
      answeredCount,
      correctCount,
      unansweredCount,
      accuracy: answeredCount ? Math.round(correctCount / answeredCount * 100) : null,
      averageElapsedMinutes: timedAttempts ? Math.round(elapsedSeconds / timedAttempts / 60 * 10) / 10 : null,
      timedAttempts,
      recentFiveAverage: recentMean === null ? null : Math.round(recentMean),
      previousFiveAverage: previousFiveMean === null ? null : Math.round(previousFiveMean),
      improvement,
      trend,
      weekly,
      subjects: subjectRows,
      topics: topicRows,
      modes: modeRows,
      spaced,
      exam
    };
  }

  return Object.freeze({
    DAY_MS, WEEK_MS, buildLearningAnalytics, buildExamAnalytics, buildFlashcardRecommendations,
    getQuestionTopic, getExamQuestionType, getMode, getSessionMeta
  });
});
