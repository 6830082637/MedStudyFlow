/* Pure data helpers for MedStudyFlow Cloud Sync. Browser and Node-test compatible. */
(function attachSyncCore(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedStudyFlowSyncCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createSyncCore() {
  'use strict';
  const TABLES = ['subjects', 'tasks', 'questions', 'attempts', 'bookmarks', 'exam_drafts'];
  const EMPTY = { subjects: [], tasks: [], questions: [], attempts: [], bookmarks: [], exam_drafts: [] };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }
  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
    }
    return JSON.stringify(value);
  }
  function canonicalState(value) {
    const canonical = clone(value || EMPTY);
    for (const table of TABLES) {
      canonical[table] = (canonical[table] || []).slice()
        .sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')));
    }
    return canonical;
  }
  function stateFingerprint(value) {
    const source = stable(canonicalState(value));
    let hash = 2166136261;
    for (let index = 0; index < source.length; index++) {
      hash ^= source.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0') + ':' + source.length;
  }
  function byId(items) {
    return new Map((items || []).map((item) => [item.id, item]));
  }
  function mergeStates(cloudState, localState) {
    const result = clone(cloudState || EMPTY);
    for (const table of TABLES) {
      const map = byId(result[table]);
      (localState?.[table] || []).forEach((item) => map.set(item.id, item));
      result[table] = [...map.values()];
    }
    return result;
  }
  function findSyncConflicts(baseState, localState, remoteState) {
    const conflicts = [];
    for (const table of TABLES) {
      const baseMap = byId(baseState?.[table]);
      const localMap = byId(localState?.[table]);
      const remoteMap = byId(remoteState?.[table]);
      const ids = new Set([...baseMap.keys(), ...localMap.keys(), ...remoteMap.keys()]);
      for (const id of ids) {
        const baseItem = baseMap.get(id);
        const localItem = localMap.get(id);
        const remoteItem = remoteMap.get(id);
        const localChanged = stable(localItem) !== stable(baseItem);
        const remoteChanged = stable(remoteItem) !== stable(baseItem);
        if (localChanged && remoteChanged && stable(localItem) !== stable(remoteItem)) {
          conflicts.push({ table, id, base: baseItem, local: localItem, remote: remoteItem });
        }
      }
    }
    return conflicts;
  }
  function mergeThreeWay(baseState, localState, remoteState, choices = new Map()) {
    const merged = clone(EMPTY);
    for (const table of TABLES) {
      const baseMap = byId(baseState?.[table]);
      const localMap = byId(localState?.[table]);
      const remoteMap = byId(remoteState?.[table]);
      const ids = new Set([...baseMap.keys(), ...localMap.keys(), ...remoteMap.keys()]);
      for (const id of ids) {
        const baseItem = baseMap.get(id);
        const localItem = localMap.get(id);
        const remoteItem = remoteMap.get(id);
        const key = table + '::' + id;
        let selected;
        if (choices.has(key)) {
          selected = choices.get(key) === 'local' ? localItem : remoteItem;
        } else if (stable(localItem) !== stable(baseItem)) {
          selected = localItem;
        } else {
          selected = remoteItem;
        }
        if (selected !== undefined) merged[table].push(clone(selected));
      }
    }
    return merged;
  }
  function dateToIso(value) {
    const date = typeof value === 'number' ? new Date(value) : new Date(value || Date.now());
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  }
  function validateQuestionTopic(value) {
    const topic = String(value ?? '');
    // Match PostgreSQL btrim()/char_length() semantics: trim ordinary spaces
    // and count Unicode code points rather than UTF-16 code units.
    const normalized = topic.replace(/^ +| +$/g, '');
    const isQuizGenSet = normalized.startsWith('__MSF_SET__|');
    const isQuizGenExam = normalized.startsWith('__MSF_EXAM__|');
    const maxLength = isQuizGenSet || isQuizGenExam ? 1024 : 80;
    const length = Array.from(normalized).length;
    if (length < 1 || length > maxLength) {
      throw new Error('หัวข้อคำถามมี ' + length + ' ตัวอักษร เกินขีดจำกัด ' + maxLength + ' ตัวอักษร');
    }
    return topic;
  }

  function toRows(table, items, userId) {
    return items.map((item) => {
      const base = { id: item.id, user_id: userId, created_at: dateToIso(item.createdAt) };
      if (table === 'subjects') {
        return { ...base, name: String(item.name || ''), code: String(item.code || ''), description: String(item.description || '') };
      }
      if (table === 'tasks') {
        const row = { ...base, title: String(item.title || ''), subject_id: item.subjectId || null, due: item.due || null, kind: String(item.kind || 'อื่น ๆ'), notes: String(item.notes || ''), done: Boolean(item.done) };
        const sourceMetadata = item.sourceMetadata && typeof item.sourceMetadata === 'object' && !Array.isArray(item.sourceMetadata) ? item.sourceMetadata : null;
        // Keep legacy task sync compatible with databases before the source_metadata migration.
        if (sourceMetadata && Object.keys(sourceMetadata).length) row.source_metadata = sourceMetadata;
        return row;
      }
      if (table === 'questions') {
        return { ...base, subject_id: item.subjectId || null, topic: validateQuestionTopic(item.topic), prompt: String(item.prompt || ''), options: Array.isArray(item.options) ? item.options : [], answer: Number(item.answer || 0), explanation: String(item.explanation || '') };
      }
      if (table === 'attempts') {
        return { ...base, title: String(item.title || 'แบบทดสอบ'), subject: String(item.subject || 'ทุกวิชา'), score: Number(item.score || 0), total: Number(item.total || 0), percent: Number(item.percent || 0), details: Array.isArray(item.details) ? item.details : [] };
      }
      if (table === 'bookmarks') {
        return { ...base, is_bookmarked: Boolean(item.isBookmarked), marked_for_review: Boolean(item.markedForReview), updated_at: dateToIso(item.updatedAt || item.createdAt) };
      }
      if (table === 'exam_drafts') {
        const draft = item.draft && typeof item.draft === 'object' && !Array.isArray(item.draft) ? item.draft : {};
        const mode = draft.mode === 'timed' ? 'timed' : 'practice';
        const deadline = Number(draft.deadlineAt);
        const status = mode === 'timed' && Number.isFinite(deadline) && deadline > 0 && deadline <= Date.now() ? 'expired' : 'in_progress';
        const subjectId = String(draft.subjectId || '');
        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        return {
          ...base, exam_set_id: String(draft.setId || '') || null,
          subject_id: uuidPattern.test(subjectId) ? subjectId : null,
          title: String(draft.title || 'ข้อสอบที่ทำค้างไว้'), mode, status,
          deadline_at: Number.isFinite(deadline) && deadline > 0 ? dateToIso(deadline) : null,
          draft, revision: Math.max(1, Number(item.version) || 1),
          updated_at: dateToIso(item.updatedAt || item.createdAt)
        };
      }
      throw new Error('Unknown MedStudyFlow table: ' + table);
    });
  }
  function parseJsonArray(value) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed;
      } catch (error) {
        return [];
      }
    }
    return [];
  }
  function fromRows(table, rows) {
    return rows.map((row) => {
      const base = { id: row.id, createdAt: Date.parse(row.created_at) || Date.now() };
      if (table === 'subjects') return { ...base, name: row.name, code: row.code || '', description: row.description || '' };
      if (table === 'tasks') {
        let sourceMetadata = row.source_metadata;
        if (typeof sourceMetadata === 'string') {
          try { sourceMetadata = JSON.parse(sourceMetadata); } catch (error) { sourceMetadata = null; }
        }
        const cleanMetadata = sourceMetadata && typeof sourceMetadata === 'object' && !Array.isArray(sourceMetadata) ? sourceMetadata : {};
        return { ...base, title: row.title, subjectId: row.subject_id || '', due: row.due || '', kind: row.kind || 'อื่น ๆ', notes: row.notes || '', done: Boolean(row.done), ...(Object.keys(cleanMetadata).length ? { sourceMetadata: cleanMetadata } : {}) };
      }
      if (table === 'questions') return { ...base, subjectId: row.subject_id || '', topic: row.topic || '', prompt: row.prompt || '', options: parseJsonArray(row.options), answer: Number(row.answer || 0), explanation: row.explanation || '' };
      if (table === 'attempts') return { ...base, title: row.title, subject: row.subject || 'ทุกวิชา', score: Number(row.score), total: Number(row.total), percent: Number(row.percent), details: parseJsonArray(row.details) };
      if (table === 'bookmarks') return { ...base, isBookmarked: Boolean(row.is_bookmarked), markedForReview: Boolean(row.marked_for_review), updatedAt: Date.parse(row.updated_at) || base.createdAt };
      if (table === 'exam_drafts') {
        let draft = row.draft;
        if (typeof draft === 'string') {
          try { draft = JSON.parse(draft); } catch (error) { draft = null; }
        }
        return {
          ...base,
          draft: draft && typeof draft === 'object' && !Array.isArray(draft) ? draft : {},
          updatedAt: Date.parse(row.updated_at) || base.createdAt,
          version: Math.max(1, Number(row.revision) || 1)
        };
      }
      throw new Error('Unknown MedStudyFlow table: ' + table);
    });
  }

  return Object.freeze({
    TABLES: Object.freeze([...TABLES]),
    EMPTY: Object.freeze(clone(EMPTY)),
    stable, canonicalState, stateFingerprint, byId,
    mergeStates, findSyncConflicts, mergeThreeWay,
    dateToIso, toRows, fromRows, parseJsonArray
  });
});
