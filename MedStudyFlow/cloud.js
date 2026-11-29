/* MedStudyFlow Supabase authentication and personal cloud sync. */
(() => {
  'use strict';
  const config = window.MEDSTUDYFLOW_SUPABASE_CONFIG;
  const bridge = window.MedStudyFlowBridge;
  if (!config || !window.supabase?.createClient || !bridge) {
    console.warn('Cloud features unavailable; local workspace remains usable.');
    return;
  }

  const client = window.supabase.createClient(config.url, config.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const TABLES = ['subjects', 'tasks', 'questions', 'attempts'];
  const EMPTY = { subjects: [], tasks: [], questions: [], attempts: [] };
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let session = null;
  let loadedUserId = null;
  let initializingUserId = null;
  let baseline = null;
  let syncPaused = false;
  let lastStatusText = 'พร้อมซิงก์ข้อมูล';
  let syncing = false;
  let queued = false;
  let syncTimer = null;
  let pendingConflictResolution = null;

  const accountButton = document.createElement('button');
  accountButton.type = 'button';
  accountButton.id = 'cloudAccountButton';
  accountButton.className = 'cloud-account-button';
  accountButton.textContent = '☁ เข้าสู่ระบบ';
  document.querySelector('.topbar-right')?.prepend(accountButton);

  const modal = document.createElement('div');
  modal.className = 'cloud-modal';
  modal.hidden = true;
  modal.innerHTML = `
    <section class="cloud-dialog" role="dialog" aria-modal="true" aria-labelledby="cloudTitle">
      <div class="cloud-dialog-head">
        <div><h2 id="cloudTitle">บัญชี MedStudyFlow</h2><p>เข้าสู่ระบบเพื่อซิงก์รายวิชา งาน ชุดการเรียน/คลังข้อสอบ และคะแนนระหว่างอุปกรณ์</p></div>
        <button type="button" class="cloud-close" id="cloudClose" aria-label="ปิด">×</button>
      </div>
      <form class="cloud-form" id="cloudAuthForm">
        <label>อีเมล<input type="email" id="cloudEmail" autocomplete="email" required placeholder="name@example.com"></label>
        <label>รหัสผ่าน<input type="password" id="cloudPassword" autocomplete="current-password" minlength="6" required placeholder="อย่างน้อย 6 ตัวอักษร"></label>
        <div class="cloud-actions">
          <button type="submit" class="btn btn-primary" id="cloudLogin">เข้าสู่ระบบ</button>
          <button type="button" class="btn btn-outline" id="cloudSignup">สร้างบัญชี</button>
        </div>
        <p class="cloud-note">หากเปิดการยืนยันอีเมลไว้ Supabase จะส่งอีเมลให้ยืนยันก่อนเข้าสู่ระบบได้</p>
      </form>
      <div class="cloud-session" id="cloudSession" hidden>
        <strong id="cloudUserEmail"></strong>
        <small>บัญชีนี้จะเข้าถึงได้เฉพาะข้อมูลที่เป็นของบัญชีเดียวกัน</small>
        <div class="cloud-session-actions">
          <button type="button" class="btn btn-primary" id="cloudSyncNow">ซิงก์ข้อมูลตอนนี้</button>
          <button type="button" class="btn btn-outline" id="cloudRestoreBackup">กู้คืนข้อมูลสำรอง</button>
          <button type="button" class="btn btn-outline" id="cloudLogout">ออกจากระบบ</button>
        </div>
        <div class="cloud-status-line" id="cloudStatusLine">กำลังตรวจสอบสถานะ...</div>
        <div class="cloud-recovery-tools">
          <div class="cloud-recovery-tools-head"><b>ตรวจสอบและกู้คืนข้อมูลข้ามอุปกรณ์</b><small>ตรวจจำนวนข้อมูลแยกตามตาราง ก่อนเลือกส่งข้อมูลจากเครื่องนี้หรือโหลดจาก Cloud</small></div>
          <div class="cloud-recovery-actions">
            <button type="button" class="btn btn-outline btn-small" id="cloudInspectData">ตรวจสอบข้อมูล</button>
            <button type="button" class="btn btn-primary btn-small" id="cloudUploadLocal">รวมข้อมูลเครื่องนี้ขึ้น Cloud</button>
            <button type="button" class="btn btn-outline btn-small" id="cloudDownloadRemote">โหลดข้อมูลจาก Cloud</button>
          </div>
          <div class="cloud-diagnostics" id="cloudDiagnostics" hidden></div>
        </div>
      </div>
      <div class="cloud-conflict-panel" id="cloudConflictPanel" hidden></div>
      <div class="cloud-message" id="cloudMessage" role="status"></div>
    </section>`;
  document.body.appendChild(modal);

  const $ = (selector) => modal.querySelector(selector);
  const message = $('#cloudMessage');
  const authForm = $('#cloudAuthForm');
  const sessionPanel = $('#cloudSession');
  const statusLine = $('#cloudStatusLine');
  const conflictPanel = $('#cloudConflictPanel');
  const diagnosticsPanel = $('#cloudDiagnostics');

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.className = 'cloud-message visible' + (isError ? ' error' : '');
  }
  function hideMessage() { message.textContent = ''; message.className = 'cloud-message'; }
  function showModal() {
    modal.hidden = false;
    hideMessage();
    refreshModal();
    if (pendingConflictResolution) renderConflictPanel();
    if (!session) $('#cloudEmail').focus();
  }
  function refreshModal() {
    const signedIn = Boolean(session);
    const restoreButton = $('#cloudRestoreBackup');
    const safetyBackup = signedIn ? readSafetyBackup(session.user.id) : null;
    restoreButton.disabled = !safetyBackup;
    restoreButton.title = safetyBackup ? 'สำรองล่าสุด ' + new Date(safetyBackup.savedAt).toLocaleString('th-TH') : 'ยังไม่มีข้อมูลสำรองอัตโนมัติ';
    authForm.hidden = signedIn;
    sessionPanel.hidden = !signedIn;
    conflictPanel.hidden = !signedIn || !pendingConflictResolution;
    if (signedIn) {
      $('#cloudUserEmail').textContent = session.user.email || 'เข้าสู่ระบบแล้ว';
      statusLine.textContent = syncing ? 'สถานะ: กำลังซิงก์ข้อมูล...' : lastStatusText;
    }
    accountButton.textContent = signedIn ? '☁ Cloud Sync' : '☁ เข้าสู่ระบบ';
    accountButton.classList.toggle('is-connected', signedIn);
    accountButton.title = signedIn ? 'บัญชี ' + (session.user.email || '') : 'เข้าสู่ระบบเพื่อซิงก์ข้อมูล';
  }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  const COUNT_LABELS = { subjects: 'วิชา', tasks: 'งาน', questions: 'บัตร/ข้อสอบ', attempts: 'ผลสอบ' };
  function readSafetyBackup(userId) {
    try {
      const record = JSON.parse(localStorage.getItem('medstudyflow-cloud-safety-backup-' + userId) || 'null');
      if (record && record.state && typeof record.state === 'object' && record.savedAt) return record;
    } catch (error) { console.warn('Could not read automatic cloud backup:', error); }
    return null;
  }
  function saveSafetyBackup(userId, source, reason) {
    if (!userId || !source) return null;
    try {
      const existing = readSafetyBackup(userId);
      if (existing && stable(existing.state) === stable(source)) return existing;
      const record = { savedAt: new Date().toISOString(), reason: String(reason || 'ก่อนซิงก์ข้อมูล'), counts: getStateCounts(source), state: clone(source) };
      localStorage.setItem('medstudyflow-cloud-safety-backup-' + userId, JSON.stringify(record));
      return record;
    } catch (error) {
      console.warn('Could not save automatic cloud backup:', error);
      return null;
    }
  }
  function getStateCounts(source) {
    return TABLES.reduce((counts, table) => {
      counts[table] = Array.isArray(source?.[table]) ? source[table].length : 0;
      return counts;
    }, {});
  }
  function formatCounts(counts) {
    return TABLES.map((table) => COUNT_LABELS[table] + ' ' + Number(counts?.[table] || 0)).join(' · ');
  }
  function renderCloudDiagnostics(localState, cloudState, note = '') {
    const localCounts = getStateCounts(localState || EMPTY);
    const cloudCounts = getStateCounts(cloudState || EMPTY);
    const rows = TABLES.map((table) => {
      const localCount = localCounts[table];
      const cloudCount = cloudCounts[table];
      const status = localCount === cloudCount
        ? 'จำนวนเท่ากัน'
        : localCount > cloudCount ? 'เครื่องนี้มีมากกว่า' : 'Cloud มีมากกว่า';
      return '<tr><th>' + COUNT_LABELS[table] + '</th><td>' + localCount +
        '</td><td>' + cloudCount + '</td><td>' + status + '</td></tr>';
    }).join('');
    const account = session?.user?.email || 'บัญชีที่เข้าสู่ระบบ';
    const accountId = String(session?.user?.id || '');
    diagnosticsPanel.innerHTML =
      '<div class="cloud-diagnostics-meta"><span>บัญชี: ' + escapeConflictHtml(account) +
      '</span><span>User ID: ' + escapeConflictHtml(accountId ? '…' + accountId.slice(-8) : 'ไม่พบ') +
      '</span></div>' +
      '<div class="cloud-diagnostics-table-wrap"><table class="cloud-diagnostics-table"><thead><tr>' +
      '<th>ประเภทข้อมูล</th><th>ในอุปกรณ์นี้</th><th>บน Cloud</th><th>ผลต่าง</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' +
      '<p class="cloud-diagnostics-note">' + escapeConflictHtml(note || 'จำนวน Cloud คือข้อมูลที่บัญชีนี้อ่านได้ผ่าน Supabase RLS เท่านั้น') +
      '</p><p class="cloud-diagnostics-note">Flashcards และชุดข้อสอบอยู่ใน “บัตร/ข้อสอบ” ส่วนประวัติการสอบอยู่ใน “ผลสอบ”</p>';
    diagnosticsPanel.hidden = false;
  }
  async function inspectCloudData() {
    if (!session) return;
    diagnosticsPanel.hidden = false;
    diagnosticsPanel.innerHTML = '<p class="cloud-diagnostics-loading">กำลังอ่านจำนวนข้อมูลจาก Cloud...</p>';
    try {
      const remote = await readCloud();
      const local = bridge.getState();
      renderCloudDiagnostics(local, remote, 'ตรวจสอบเมื่อ ' + new Date().toLocaleString('th-TH'));
      showMessage('ตรวจสอบข้อมูลแล้ว · ' + formatCounts(getStateCounts(remote)));
    } catch (error) {
      diagnosticsPanel.innerHTML = '<p class="cloud-diagnostics-error">อ่านข้อมูล Cloud ไม่สำเร็จ: ' +
        escapeConflictHtml(error.message || 'ไม่ทราบสาเหตุ') +
        '</p><p class="cloud-diagnostics-note">ตรวจสอบชื่อตาราง คอลัมน์ user_id และ SELECT RLS Policy ของตารางที่แจ้ง</p>';
      showMessage('ตรวจสอบข้อมูล Cloud ไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด'), true);
    }
  }
  async function uploadLocalToCloud() {
    if (!session) return;
    const local = normalizeIds(bridge.getState());
    if (!hasData(local)) {
      showMessage('อุปกรณ์นี้ไม่มีข้อมูลให้ส่งขึ้น Cloud', true);
      return;
    }
    if (!window.confirm(
      'ต้องการรวมข้อมูลทั้งหมดจากอุปกรณ์นี้ขึ้น Cloud หรือไม่?\n\nข้อมูลในอุปกรณ์: ' +
      formatCounts(getStateCounts(local)) +
      '\n\nระบบจะเก็บข้อมูลเดิมไว้ในข้อมูลสำรองก่อนเริ่ม และเพิ่มรายการที่ยังไม่มีบน Cloud' +
      '\nหาก ID ซ้ำกัน ข้อมูลจากอุปกรณ์นี้จะเป็นเวอร์ชันที่เลือกใช้'
    )) return;
    try {
      saveSafetyBackup(session.user.id, local, 'ก่อนส่งข้อมูลจากอุปกรณ์นี้ขึ้น Cloud');
      const remote = await readCloud();
      baseline = clone(remote);
      bridge.replaceState(mergeStates(remote, local));
      syncPaused = false;
      localStorage.removeItem('medstudyflow-cloud-sync-paused-' + session.user.id);
      renderCloudDiagnostics(local, remote, 'ข้อมูลก่อนเริ่มรวมและอัปโหลด');
      refreshModal();
      showMessage('กำลังรวมข้อมูลในเครื่องกับ Cloud...');
      const uploaded = await syncNow(true);
      if (uploaded) await inspectCloudData();
    } catch (error) {
      console.error(error);
      showMessage('ส่งข้อมูลจากอุปกรณ์นี้ไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด'), true);
    }
  }
  async function downloadCloudToDevice() {
    if (!session) return;
    try {
      const remote = await readCloud();
      const local = bridge.getState();
      if (!hasData(remote)) {
        renderCloudDiagnostics(local, remote, 'Cloud ยังไม่มีข้อมูลใน 4 ตารางของบัญชีนี้');
        showMessage('ยังไม่พบข้อมูลบน Cloud · กรุณาใช้อุปกรณ์ที่มีข้อมูลเดิมกด “รวมข้อมูลเครื่องนี้ขึ้น Cloud” ก่อน', true);
        return;
      }
      const differs = stable(canonicalState(local)) !== stable(canonicalState(remote));
      if (hasData(local) && differs) {
        const proceed = window.confirm(
          'ข้อมูลในอุปกรณ์นี้ต่างจาก Cloud\n\nข้อมูลในอุปกรณ์: ' + formatCounts(getStateCounts(local)) +
          '\nข้อมูลบน Cloud: ' + formatCounts(getStateCounts(remote)) +
          '\n\nระบบจะสำรองข้อมูลในอุปกรณ์นี้ก่อน แล้วแทนที่ข้อมูลที่แสดงด้วยข้อมูลจาก Cloud ต้องการดำเนินการต่อหรือไม่?'
        );
        if (!proceed) return;
        saveSafetyBackup(session.user.id, local, 'ก่อนดาวน์โหลดข้อมูลจาก Cloud');
        try { localStorage.setItem('medstudyflow-local-backup-' + session.user.id, JSON.stringify(local)); }
        catch (backupError) { console.warn('Could not save device backup before Cloud download:', backupError); }
      }
      baseline = clone(remote);
      bridge.replaceState(remote);
      syncPaused = false;
      localStorage.removeItem('medstudyflow-cloud-sync-paused-' + session.user.id);
      localStorage.setItem('medstudyflow-cloud-initialized-' + session.user.id, '1');
      localStorage.setItem('medstudyflow-cloud-last-user', session.user.id);
      localStorage.setItem('medstudyflow-local-backup-' + session.user.id, JSON.stringify(remote));
      saveFingerprint(session.user.id, remote);
      lastStatusText = 'โหลดข้อมูลจาก Cloud แล้ว · ' + formatCounts(getStateCounts(remote));
      statusLine.textContent = lastStatusText;
      renderCloudDiagnostics(remote, remote, 'ดาวน์โหลดข้อมูลสำเร็จเมื่อ ' + new Date().toLocaleString('th-TH'));
      refreshModal();
      showMessage(lastStatusText);
    } catch (error) {
      console.error(error);
      showMessage('โหลดข้อมูลจาก Cloud ไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด'), true);
    }
  }
  function readSavedSyncRecord(userId) {
    try {
      const record = JSON.parse(localStorage.getItem('medstudyflow-cloud-last-sync-' + userId) || 'null');
      if (record && record.syncedAt && !Number.isNaN(Date.parse(record.syncedAt))) return record;
    } catch (error) {
      console.warn('Could not read previous sync status:', error);
    }
    return null;
  }
  function formatSyncRecord(record) {
    const time = new Date(record.syncedAt).toLocaleString('th-TH', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    return 'ซิงก์ล่าสุด ' + time + ' · ' + formatCounts(record.counts || {});
  }
  function hasData(value) { return TABLES.some((table) => Array.isArray(value[table]) && value[table].length > 0); }
  function makeUuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
  }
  function normalizeIds(source) {
    const next = clone(source || EMPTY);
    const subjectIds = new Map();
    TABLES.forEach((table) => {
      next[table] = Array.isArray(next[table]) ? next[table] : [];
      next[table].forEach((item) => {
        const oldId = String(item.id || '');
        if (!UUID_RE.test(oldId)) {
          const newId = makeUuid();
          if (table === 'subjects') subjectIds.set(oldId, newId);
          item.id = newId;
        }
      });
    });
    next.tasks.forEach((item) => {
      if (item.subjectId && subjectIds.has(String(item.subjectId))) item.subjectId = subjectIds.get(String(item.subjectId));
    });
    next.questions.forEach((item) => {
      if (item.subjectId && subjectIds.has(String(item.subjectId))) item.subjectId = subjectIds.get(String(item.subjectId));
    });
    return next;
  }
  function mergeStates(cloudState, localState) {
    const result = clone(cloudState || EMPTY);
    TABLES.forEach((table) => {
      const map = new Map((result[table] || []).map((item) => [item.id, item]));
      (localState[table] || []).forEach((item) => map.set(item.id, item));
      result[table] = [...map.values()];
    });
    return result;
  }
  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
    return JSON.stringify(value);
  }
  function canonicalState(value) {
    const canonical = clone(value || EMPTY);
    for (const table of TABLES) canonical[table] = (canonical[table] || []).slice().sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')));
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
  function readSavedFingerprint(userId) {
    try { return localStorage.getItem('medstudyflow-cloud-fingerprint-' + userId) || ''; }
    catch (error) { console.warn('Could not read cloud fingerprint:', error); return ''; }
  }
  function saveFingerprint(userId, source) {
    try { localStorage.setItem('medstudyflow-cloud-fingerprint-' + userId, stateFingerprint(source)); }
    catch (error) { console.warn('Could not save cloud fingerprint:', error); }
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

  function escapeConflictHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function conflictRecordLabel(table, item) {
    if (!item) return 'รายการถูกลบ';
    const primary = table === 'subjects' ? item.name
      : table === 'tasks' ? item.title
      : table === 'questions' ? item.prompt
      : item.title;
    const secondary = table === 'subjects' ? item.code
      : table === 'tasks' ? item.kind
      : table === 'questions' ? item.topic
      : item.subject;
    return [String(primary || 'รายการไม่มีชื่อ').slice(0, 100), String(secondary || '').slice(0, 60)]
      .filter(Boolean).join(' · ');
  }

  function conflictRecordPreview(table, item) {
    if (!item) return 'รายการถูกลบ';
    const fields = table === 'subjects'
      ? [['ชื่อวิชา', item.name], ['รหัส', item.code], ['รายละเอียด', item.description]]
      : table === 'tasks'
        ? [['งาน', item.title], ['กำหนดส่ง', item.due], ['ประเภท', item.kind], ['หมายเหตุ', item.notes], ['สถานะ', item.done ? 'เสร็จแล้ว' : 'ยังไม่เสร็จ']]
        : table === 'questions'
          ? [['โจทย์/บัตร', item.prompt], ['หัวข้อ', item.topic], ['เฉลย', Array.isArray(item.options) ? item.options.join(' / ') : item.answer], ['คำอธิบาย', item.explanation]]
          : [['ผลสอบ', item.title], ['รายวิชา', item.subject], ['คะแนน', String(item.score || 0) + '/' + String(item.total || 0)], ['เปอร์เซ็นต์', String(item.percent || 0) + '%']];
    return fields.filter(([, value]) => value !== undefined && value !== null && String(value) !== '')
      .map(([label, value]) => label + ': ' + String(value).slice(0, 70)).join(' · ').slice(0, 260) || conflictRecordLabel(table, item);
  }

  function renderConflictPanel() {
    if (!pendingConflictResolution) {
      conflictPanel.hidden = true;
      conflictPanel.innerHTML = '';
      return;
    }
    const tableLabels = { subjects: 'รายวิชา', tasks: 'งาน', questions: 'บัตร/ข้อสอบ', attempts: 'ประวัติการสอบ' };
    const entries = pendingConflictResolution.conflicts.map((conflict, index) => {
      const label = tableLabels[conflict.table] || conflict.table;
      return '<article class="cloud-conflict-item"><div class="cloud-conflict-item-head"><b>' +
        escapeConflictHtml(label + ' · ' + conflictRecordLabel(conflict.table, conflict.local || conflict.remote || conflict.base)) +
        '</b><small>มีการแก้ไขรายการเดียวกันจากทั้งสองฝั่ง</small></div>' +
        '<div class="cloud-conflict-values"><div><span>เครื่องนี้</span><p>' +
        escapeConflictHtml(conflictRecordPreview(conflict.table, conflict.local)) + '</p></div><div><span>Cloud</span><p>' +
        escapeConflictHtml(conflictRecordPreview(conflict.table, conflict.remote)) + '</p></div></div>' +
        '<label class="cloud-conflict-choice">เลือกข้อมูลที่จะเก็บไว้<select data-conflict-index="' + index + '">' +
        '<option value="" selected disabled>กรุณาเลือกเวอร์ชัน</option><option value="cloud">ใช้เวอร์ชันจาก Cloud</option><option value="local">ใช้เวอร์ชันจากเครื่องนี้</option></select></label></article>';
    }).join('');
    conflictPanel.hidden = false;
    conflictPanel.innerHTML = '<div class="cloud-conflict-head"><div><b>พบข้อมูลที่แก้ไขชนกัน ' +
      pendingConflictResolution.conflicts.length + ' รายการ</b><p>ข้อมูลเดิมถูกเปลี่ยนทั้งในเครื่องนี้และ Cloud ตั้งแต่การซิงก์ครั้งก่อน กรุณาเลือกเวอร์ชันที่ต้องการเก็บในแต่ละรายการ รายการอื่นที่ไม่ชนกันจะถูกรวมให้อัตโนมัติ</p></div></div>' +
      '<div class="cloud-conflict-list">' + entries + '</div>' +
      '<div class="cloud-conflict-actions"><button type="button" class="btn btn-primary" id="cloudResolveConflicts">ใช้ตัวเลือกและซิงก์ต่อ</button>' +
      '<button type="button" class="btn btn-outline" id="cloudCancelConflicts">ยกเลิกและเก็บข้อมูลในเครื่อง</button></div>';
    $('#cloudResolveConflicts').addEventListener('click', async () => {
      if (!pendingConflictResolution) return;
      const decisions = new Map();
      const selects = [...conflictPanel.querySelectorAll('[data-conflict-index]')];
      if (selects.some((select) => !select.value)) {
        showMessage('กรุณาเลือกเวอร์ชันให้ครบทุก conflict ก่อนซิงก์', true);
        selects.find((select) => !select.value)?.focus();
        return;
      }
      selects.forEach((select) => {
        const conflict = pendingConflictResolution.conflicts[Number(select.dataset.conflictIndex)];
        if (conflict) decisions.set(conflict.table + '::' + conflict.id, select.value);
      });
      const pending = pendingConflictResolution;
      const merged = mergeThreeWay(pending.base, pending.local, pending.remote, decisions);
      baseline = clone(pending.remote);
      pendingConflictResolution = null;
      syncPaused = false;
      try { localStorage.removeItem('medstudyflow-cloud-sync-paused-' + session.user.id); }
      catch (error) { console.warn('Could not clear paused sync marker:', error); }
      bridge.replaceState(merged);
      conflictPanel.hidden = true;
      lastStatusText = 'เลือกเวอร์ชันของข้อมูลที่ชนกันแล้ว · กำลังซิงก์';
      refreshModal();
      await syncNow(true);
    });
    $('#cloudCancelConflicts').addEventListener('click', () => {
      if (!pendingConflictResolution) return;
      const pending = pendingConflictResolution;
      bridge.replaceState(pending.local);
      syncPaused = true;
      pendingConflictResolution = null;
      conflictPanel.hidden = true;
      try {
        localStorage.setItem('medstudyflow-cloud-sync-paused-' + session.user.id, '1');
        localStorage.setItem('medstudyflow-local-backup-' + session.user.id, JSON.stringify(pending.local));
      } catch (error) { console.warn('Could not save local conflict backup:', error); }
      lastStatusText = 'ยกเลิกการแก้ข้อมูลชนกันแล้ว · ข้อมูลในเครื่องยังอยู่และยังไม่ซิงก์';
      refreshModal();
      showMessage(lastStatusText);
    });
  }


  // Preserve local edits made while an asynchronous cloud sync is in flight.
  function reconcileConcurrentChanges(remoteState, syncStartState, liveState) {
    const result = clone(remoteState || EMPTY);
    let hasConcurrentChanges = false;
    for (const table of TABLES) {
      const startMap = byId(syncStartState[table]);
      const liveMap = byId(liveState[table]);
      const remoteMap = byId(result[table]);
      for (const [id] of startMap) {
        if (!liveMap.has(id)) {
          if (remoteMap.has(id)) hasConcurrentChanges = true;
          remoteMap.delete(id);
        }
      }
      for (const [id, liveItem] of liveMap) {
        const startItem = startMap.get(id);
        if (!startItem || stable(liveItem) !== stable(startItem)) {
          remoteMap.set(id, liveItem);
          hasConcurrentChanges = true;
        }
      }
      result[table] = [...remoteMap.values()];
    }
    return { state: result, hasConcurrentChanges };
  }

  function dateToIso(value) {
    const date = typeof value === 'number' ? new Date(value) : new Date(value || Date.now());
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  }
  function toRows(table, items, userId) {
    return items.map((item) => {
      const base = { id: item.id, user_id: userId, created_at: dateToIso(item.createdAt) };
      if (table === 'subjects') return { ...base, name: String(item.name || ''), code: String(item.code || ''), description: String(item.description || '') };
      if (table === 'tasks') return { ...base, title: String(item.title || ''), subject_id: item.subjectId || null, due: item.due || null, kind: String(item.kind || 'อื่น ๆ'), notes: String(item.notes || ''), done: Boolean(item.done) };
      if (table === 'questions') return { ...base, subject_id: item.subjectId || null, topic: String(item.topic || ''), prompt: String(item.prompt || ''), options: Array.isArray(item.options) ? item.options : [], answer: Number(item.answer || 0), explanation: String(item.explanation || '') };
      return { ...base, title: String(item.title || 'แบบทดสอบ'), subject: String(item.subject || 'ทุกวิชา'), score: Number(item.score || 0), total: Number(item.total || 0), percent: Number(item.percent || 0), details: Array.isArray(item.details) ? item.details : [] };
    });
  }
  function parseJsonArray(value, fieldName) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed;
      } catch (error) {
        console.warn('Could not parse JSON array from Cloud field ' + fieldName, error);
      }
    }
    return [];
  }
  function fromRows(table, rows) {
    return rows.map((row) => {
      const base = { id: row.id, createdAt: Date.parse(row.created_at) || Date.now() };
      if (table === 'subjects') return { ...base, name: row.name, code: row.code || '', description: row.description || '' };
      if (table === 'tasks') return { ...base, title: row.title, subjectId: row.subject_id || '', due: row.due || '', kind: row.kind || 'อื่น ๆ', notes: row.notes || '', done: Boolean(row.done) };
      if (table === 'questions') return { ...base, subjectId: row.subject_id || '', topic: row.topic || '', prompt: row.prompt || '', options: parseJsonArray(row.options, 'questions.options'), answer: Number(row.answer || 0), explanation: row.explanation || '' };
      return { ...base, title: row.title, subject: row.subject || 'ทุกวิชา', score: Number(row.score), total: Number(row.total), percent: Number(row.percent), details: parseJsonArray(row.details, 'attempts.details') };
    });
  }
  const CLOUD_PAGE_SIZE = 500;
  async function readCloud() {
    const result = {};
    for (const table of TABLES) {
      const allRows = [];
      let offset = 0;
      let expectedCount = null;
      let pageNumber = 0;
      while (true) {
        const { data, error, count } = await client.from(table)
          .select('*', { count: 'exact' })
          .eq('user_id', session.user.id)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + CLOUD_PAGE_SIZE - 1);
        if (error) throw new Error('อ่าน ' + table + ' ไม่สำเร็จ (หน้า ' + (pageNumber + 1) + '): ' + error.message);
        const rows = Array.isArray(data) ? data : [];
        if (typeof count === 'number' && Number.isFinite(count)) expectedCount = count;
        allRows.push(...rows);
        offset += rows.length;
        pageNumber += 1;
        if (expectedCount !== null && offset >= expectedCount) break;
        if (rows.length < CLOUD_PAGE_SIZE) {
          if (expectedCount !== null && offset < expectedCount) {
            throw new Error('อ่าน ' + table + ' ได้ไม่ครบ: พบ ' + offset + ' จาก ' + expectedCount + ' รายการ กรุณาลองซิงก์ใหม่');
          }
          break;
        }
        if (pageNumber > 1000) throw new Error('ข้อมูล ' + table + ' มีจำนวนหน้ามากเกินขอบเขตที่รองรับ');
      }
      if (expectedCount !== null && allRows.length !== expectedCount) {
        throw new Error('จำนวน ' + table + ' จาก Cloud ไม่ตรงกัน: อ่านได้ ' + allRows.length + ' จาก ' + expectedCount + ' รายการ');
      }
      result[table] = fromRows(table, allRows);
    }
    return result;
  }
  const byId = (items) => new Map((items || []).map((item) => [item.id, item]));
  async function applyChanges(currentState) {
    const previous = baseline || clone(EMPTY);
    const current = normalizeIds(currentState);
    if (stable(current) !== stable(currentState)) bridge.replaceState(current);

    for (const table of TABLES) {
      const oldMap = byId(previous[table]);
      const changed = current[table].filter((item) => stable(item) !== stable(oldMap.get(item.id)));
      if (changed.length) {
        const { error } = await client.from(table).upsert(toRows(table, changed, session.user.id), { onConflict: 'id' });
        if (error) throw new Error('บันทึก ' + table + ' ไม่สำเร็จ: ' + error.message);
      }
    }
    for (const table of ['attempts', 'questions', 'tasks', 'subjects']) {
      const present = new Set(current[table].map((item) => item.id));
      const deleted = (previous[table] || []).filter((item) => !present.has(item.id)).map((item) => item.id);
      if (deleted.length) {
        const { error } = await client.from(table).delete().eq('user_id', session.user.id).in('id', deleted);
        if (error) throw new Error('ลบข้อมูลใน ' + table + ' ไม่สำเร็จ: ' + error.message);
      }
    }
  }
  async function syncNow(force = false) {
    if (pendingConflictResolution) {
      modal.hidden = false;
      refreshModal();
      renderConflictPanel();
      return false;
    }
    if (!session) {
      lastStatusText = 'กรุณาเข้าสู่ระบบก่อนซิงก์ข้อมูล';
      showMessage(lastStatusText, true);
      return false;
    }
    if (syncPaused && !force) {
      lastStatusText = 'ข้อมูลในเครื่องยังไม่ถูกส่งขึ้น Cloud · กดซิงก์ข้อมูลตอนนี้เมื่อต้องการอัปโหลด';
      statusLine.textContent = lastStatusText;
      return false;
    }
    if (syncing) { queued = true; return false; }
    syncPaused = false;
    syncing = true;
    refreshModal();
    try {
      do {
        queued = false;
        // Read the latest remote snapshot before writing. Compare it with the last common
        // baseline and current local copy to detect same-record edits before any upsert.
        const baseForCompare = clone(baseline || EMPTY);
        const localAtSyncStart = normalizeIds(bridge.getState());
        if (stable(localAtSyncStart) !== stable(bridge.getState())) bridge.replaceState(localAtSyncStart);
        const remoteBeforeWrite = await readCloud();
        saveSafetyBackup(session.user.id, localAtSyncStart, 'ก่อนซิงก์ข้อมูล');
        const conflicts = findSyncConflicts(baseForCompare, localAtSyncStart, remoteBeforeWrite);
        if (conflicts.length) {
          saveSafetyBackup(session.user.id, localAtSyncStart, 'ก่อนจัดการข้อมูลที่แก้ไขชนกัน');
          pendingConflictResolution = {
            base: baseForCompare,
            local: clone(localAtSyncStart),
            remote: clone(remoteBeforeWrite),
            conflicts
          };
          lastStatusText = 'พบข้อมูลแก้ไขชนกัน ' + conflicts.length + ' รายการ · ต้องเลือกเวอร์ชันก่อนซิงก์';
          modal.hidden = false;
          refreshModal();
          renderConflictPanel();
          showMessage(lastStatusText, true);
          return false;
        }
        const mergedBeforeWrite = mergeThreeWay(baseForCompare, localAtSyncStart, remoteBeforeWrite);
        baseline = remoteBeforeWrite;
        if (stable(mergedBeforeWrite) !== stable(localAtSyncStart)) bridge.replaceState(mergedBeforeWrite);
        const syncStartState = normalizeIds(bridge.getState());
        await applyChanges(syncStartState);

        const latestCloud = await readCloud();
        const liveLocal = bridge.getState();

        // If an item submitted in this pass is not visible to this signed-in user after
        // the write, do not replace local storage with an incomplete cloud response.
        for (const table of TABLES) {
          const liveIds = new Set(liveLocal[table].map((item) => item.id));
          const remoteIds = new Set(latestCloud[table].map((item) => item.id));
          const missing = syncStartState[table].filter((item) => liveIds.has(item.id) && !remoteIds.has(item.id));
          if (missing.length) {
            throw new Error(
              'บันทึก ' + table + ' แล้ว แต่ระบบอ่านข้อมูลกลับมาไม่พบ ' + missing.length +
              ' รายการ จึงเก็บข้อมูลไว้ในเครื่องก่อน กรุณาตรวจสอบ SELECT RLS Policy และสิทธิ์ Data API ของตาราง ' + table
            );
          }
        }

        // Reapply edits/deletions made during the network request, then repeat the sync pass.
        const reconciled = reconcileConcurrentChanges(latestCloud, syncStartState, liveLocal);
        baseline = latestCloud;
        bridge.replaceState(reconciled.state);
        if (reconciled.hasConcurrentChanges) queued = true;
      } while (queued);

      localStorage.removeItem('medstudyflow-cloud-sync-paused-' + session.user.id);
      const syncRecord = { syncedAt: new Date().toISOString(), counts: getStateCounts(baseline || EMPTY) };
      const verificationCounts = getStateCounts(baseline || EMPTY);
      const submittedCounts = getStateCounts(bridge.getState());
      for (const table of TABLES) {
        if (verificationCounts[table] !== submittedCounts[table]) {
          throw new Error('ตรวจสอบจำนวน ' + COUNT_LABELS[table] + ' หลังซิงก์ไม่ผ่าน: ในเครื่อง ' + submittedCounts[table] + ' รายการ แต่ Cloud อ่านกลับได้ ' + verificationCounts[table] + ' รายการ');
        }
      }
      saveFingerprint(session.user.id, bridge.getState());
      try {
        localStorage.setItem('medstudyflow-cloud-last-sync-' + session.user.id, JSON.stringify(syncRecord));
      } catch (storageError) {
        console.warn('Could not save sync history locally:', storageError);
      }
      lastStatusText = formatSyncRecord(syncRecord);
      statusLine.textContent = lastStatusText;
      renderCloudDiagnostics(bridge.getState(), baseline || EMPTY, 'ซิงก์ล่าสุด ' + new Date(syncRecord.syncedAt).toLocaleString('th-TH'));
      showMessage('ซิงก์ข้อมูลสำเร็จแล้ว · ' + formatCounts(syncRecord.counts));
      return true;
    } catch (error) {
      // A failed sync must survive a page reload. Otherwise initializeSession may
      // replace an unsynced local workspace with an older/empty Cloud snapshot.
      syncPaused = true;
      if (session) {
        try {
          localStorage.setItem('medstudyflow-cloud-sync-paused-' + session.user.id, '1');
          localStorage.setItem('medstudyflow-local-backup-' + session.user.id, JSON.stringify(bridge.getState()));
        } catch (backupError) {
          console.warn('Could not persist the paused-sync backup:', backupError);
        }
      }
      console.error(error);
      lastStatusText = 'ซิงก์ไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด');
      statusLine.textContent = lastStatusText;
      showMessage(
        (error.message || 'เกิดข้อผิดพลาดในการซิงก์') + ' ข้อมูลในเครื่องยังคงเก็บไว้ ไม่ได้ถูกแทนที่ด้วยข้อมูล Cloud ที่ไม่ครบ',
        true
      );
      return false;
    } finally {
      syncing = false;
      refreshModal();
    }
  }
  function scheduleSync() {
    if (!session || baseline === null || syncPaused) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncNow(), 650);
  }
  async function initializeSession(nextSession) {
    session = nextSession;
    if (!session) {
      pendingConflictResolution = null;
      conflictPanel.hidden = true;
      const previousUserId = loadedUserId;
      if (previousUserId) {
        // Preserve this account's last local copy, then clear the visible workspace on sign-out.
        try { localStorage.setItem('medstudyflow-local-backup-' + previousUserId, JSON.stringify(bridge.getState())); }
        catch (backupError) { console.warn('Could not save account backup during sign-out:', backupError); }
        bridge.replaceState(EMPTY);
      }
      loadedUserId = null;
      initializingUserId = null;
      baseline = null;
      syncPaused = false;
      lastStatusText = 'ออกจากระบบแล้ว';
      refreshModal();
      return;
    }
    const userId = session.user.id;
    if (loadedUserId === userId && baseline !== null) { refreshModal(); return; }
    if (initializingUserId === userId) return;
    // Each newly selected account starts with its own sync state.
    pendingConflictResolution = null;
    conflictPanel.hidden = true;
    syncPaused = false;
    lastStatusText = 'กำลังโหลดข้อมูลจาก Cloud...';
    initializingUserId = userId;
    loadedUserId = userId;
    statusLine.textContent = 'กำลังโหลดข้อมูลจาก Cloud...';
    refreshModal();

    try {
      // Keep each account's local backup separate to avoid offering one user's data to another account.
      const previousUserId = localStorage.getItem('medstudyflow-cloud-last-user');
      const accountChanged = Boolean(previousUserId && previousUserId !== userId);
      let localOriginal;
      if (accountChanged) {
        try {
          localOriginal = JSON.parse(localStorage.getItem('medstudyflow-local-backup-' + userId) || 'null') || clone(EMPTY);
        } catch (backupError) {
          console.warn('Could not read account-specific local backup:', backupError);
          localOriginal = clone(EMPTY);
        }
        bridge.replaceState(localOriginal);
      } else {
        localOriginal = bridge.getState();
        if (!hasData(localOriginal)) {
          try {
            const accountBackup = JSON.parse(localStorage.getItem('medstudyflow-local-backup-' + userId) || 'null');
            if (hasData(accountBackup)) {
              localOriginal = accountBackup;
              bridge.replaceState(localOriginal);
            }
          } catch (backupError) {
            console.warn('Could not restore same-account local backup:', backupError);
          }
        }
      }
      if (hasData(localOriginal)) {
        try { localStorage.setItem('medstudyflow-local-backup-' + userId, JSON.stringify(localOriginal)); }
        catch (backupError) { console.warn('Could not create local backup:', backupError); }
      }

      const local = normalizeIds(localOriginal);
      const cloudState = await readCloud();
      baseline = cloudState;
      const markerKey = 'medstudyflow-cloud-initialized-' + userId;
      const pausedKey = 'medstudyflow-cloud-sync-paused-' + userId;
      const initialized = localStorage.getItem(markerKey) === '1';
      const previouslyPaused = localStorage.getItem(pausedKey) === '1';
      const localDiffersFromCloud = stable(canonicalState(local)) !== stable(canonicalState(cloudState));
      const savedFingerprint = readSavedFingerprint(userId);
      const localChangedSinceLastSync = savedFingerprint
        ? stateFingerprint(local) !== savedFingerprint
        : localDiffersFromCloud;

      if (initialized && previouslyPaused && hasData(local)) {
        // The user previously chose not to upload local data. Keep it local until they press Sync Now.
        syncPaused = true;
        bridge.replaceState(local);
        statusLine.textContent = 'ข้อมูลในเครื่องยังไม่ถูกส่งขึ้น Cloud · กดซิงก์ข้อมูลตอนนี้เมื่อต้องการอัปโหลด';
      } else if (initialized && hasData(local) && localDiffersFromCloud && localChangedSinceLastSync) {
        saveSafetyBackup(userId, local, 'ข้อมูลในเครื่องก่อนกู้คืนการซิงก์');
        const localSummary = formatCounts(getStateCounts(local));
        const cloudSummary = formatCounts(getStateCounts(cloudState));
        const shouldMerge = window.confirm('พบข้อมูลในอุปกรณ์นี้ที่ไม่ตรงกับ Cloud ซึ่งอาจเป็น Flashcards ชุดข้อสอบ หรือประวัติสอบที่ยังไม่เคยซิงก์\n\nข้อมูลในอุปกรณ์: ' + localSummary + '\nข้อมูลบน Cloud: ' + cloudSummary + '\n\nต้องการรวมข้อมูลในอุปกรณ์นี้เข้ากับ Cloud หรือไม่?\nกด OK เพื่อรวมข้อมูล (รายการ ID ซ้ำจะใช้ข้อมูลจากอุปกรณ์นี้)\nกด Cancel เพื่อใช้ข้อมูล Cloud และเก็บสำเนาในเครื่องไว้ในข้อมูลสำรอง');
        if (shouldMerge) {
          syncPaused = false;
          bridge.replaceState(mergeStates(cloudState, local));
          const merged = await syncNow(true);
          if (!merged && !pendingConflictResolution) {
            syncPaused = true;
            localStorage.setItem(pausedKey, '1');
          }
        } else {
          syncPaused = false;
          bridge.replaceState(cloudState);
          lastStatusText = 'ใช้ข้อมูลจาก Cloud แล้ว · สำเนาข้อมูลเดิมในอุปกรณ์ถูกเก็บไว้เพื่อกู้คืน';
        }
        localStorage.setItem(markerKey, '1');
      } else if (initialized) {
        syncPaused = false;
        bridge.replaceState(cloudState);
        saveFingerprint(userId, cloudState);
      } else if (hasData(local)) {
        if (hasData(cloudState)) {
          const shouldMerge = window.confirm('พบข้อมูลทั้งในเครื่องนี้และ Cloud ต้องการรวมข้อมูลในเครื่องเข้ากับ Cloud หรือไม่?\nกด OK เพื่อรวมข้อมูล (รายการ ID ซ้ำจะใช้ข้อมูลจากเครื่องนี้)\nกด Cancel เพื่อใช้ข้อมูลจาก Cloud อย่างเดียว');
          if (shouldMerge) {
            bridge.replaceState(mergeStates(cloudState, local));
            const merged = await syncNow(true);
            if (!merged) {
              syncPaused = true;
              localStorage.setItem(pausedKey, '1');
            }
          } else {
            bridge.replaceState(cloudState);
            saveFingerprint(userId, cloudState);
          }
          localStorage.setItem(markerKey, '1');
        } else {
          const shouldUpload = window.confirm('พบข้อมูลเดิมในเครื่อง ต้องการสำรองและนำข้อมูลเหล่านี้ขึ้น Supabase Cloud หรือไม่?');
          if (shouldUpload) {
            bridge.replaceState(local);
            const uploaded = await syncNow(true);
            if (!uploaded) {
              syncPaused = true;
              localStorage.setItem(pausedKey, '1');
            }
            localStorage.setItem(markerKey, '1');
          } else {
            syncPaused = true;
            localStorage.setItem(pausedKey, '1');
            bridge.replaceState(local);
            showMessage('เก็บข้อมูลเดิมไว้ในเครื่องแล้ว ยังไม่อัปโหลดขึ้น Cloud · กดซิงก์ข้อมูลตอนนี้เมื่อต้องการอัปโหลด');
            localStorage.setItem(markerKey, '1');
          }
        }
      } else {
        syncPaused = false;
        bridge.replaceState(cloudState);
        saveFingerprint(userId, cloudState);
        localStorage.setItem(markerKey, '1');
        localStorage.removeItem(pausedKey);
      }

      localStorage.setItem('medstudyflow-cloud-last-user', userId);
      if (syncPaused) {
        lastStatusText = 'ข้อมูลในเครื่องยังไม่ถูกส่งขึ้น Cloud · กดซิงก์ข้อมูลตอนนี้เมื่อต้องการอัปโหลด';
      } else {
        const previousSync = readSavedSyncRecord(userId);
        lastStatusText = previousSync
          ? formatSyncRecord(previousSync) + ' · Cloud ปัจจุบัน: ' + formatCounts(getStateCounts(cloudState))
          : 'เชื่อมต่อ Cloud แล้ว · อ่านข้อมูลได้: ' + formatCounts(getStateCounts(cloudState));
      }
      statusLine.textContent = lastStatusText;
      renderCloudDiagnostics(bridge.getState(), cloudState, 'ตรวจสอบล่าสุด ' + new Date().toLocaleString('th-TH'));
      refreshModal();
    } catch (error) {
      console.error(error);
      lastStatusText = 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด');
      statusLine.textContent = lastStatusText;
      showMessage(error.message || 'ไม่สามารถโหลดข้อมูลจาก Supabase ได้', true);
    } finally {
      if (initializingUserId === userId) initializingUserId = null;
    }
  }

  bridge.onLocalStateChanged = scheduleSync;
  accountButton.addEventListener('click', showModal);
  $('#cloudClose').addEventListener('click', () => { modal.hidden = true; });
  modal.addEventListener('click', (event) => { if (event.target === modal) modal.hidden = true; });
  $('#cloudSyncNow').addEventListener('click', () => syncNow(true));
  $('#cloudInspectData').addEventListener('click', inspectCloudData);
  $('#cloudUploadLocal').addEventListener('click', uploadLocalToCloud);
  $('#cloudDownloadRemote').addEventListener('click', downloadCloudToDevice);
  $('#cloudRestoreBackup').addEventListener('click', async () => {
    if (!session) return;
    const backup = readSafetyBackup(session.user.id);
    if (!backup) { showMessage('ยังไม่มีข้อมูลสำรองอัตโนมัติ', true); refreshModal(); return; }
    const dateLabel = new Date(backup.savedAt).toLocaleString('th-TH');
    if (!window.confirm('ต้องการเรียกคืนข้อมูลสำรองจาก ' + dateLabel + ' หรือไม่? ข้อมูลสำรองจะถูกรวมกับข้อมูลปัจจุบัน และระบบจะตรวจรายการที่อาจชนกันก่อนซิงก์')) return;
    bridge.replaceState(mergeStates(bridge.getState(), backup.state));
    syncPaused = false;
    lastStatusText = 'เรียกคืนข้อมูลสำรองในเครื่องแล้ว · กำลังตรวจสอบก่อนซิงก์';
    refreshModal();
    showMessage(lastStatusText);
    await syncNow(true);
  });
  $('#cloudLogout').addEventListener('click', async () => {
    try {
      if (session) localStorage.setItem('medstudyflow-local-backup-' + session.user.id, JSON.stringify(bridge.getState()));
    } catch (backupError) {
      showMessage('สำรองข้อมูลก่อนออกจากระบบไม่สำเร็จ: ' + backupError.message, true);
      return;
    }
    const { error } = await client.auth.signOut();
    if (error) showMessage('ออกจากระบบไม่สำเร็จ: ' + error.message, true);
    else showMessage('ออกจากระบบแล้ว ข้อมูลสำรองของบัญชีนี้ยังคงอยู่ในเบราว์เซอร์');
  });
  authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideMessage();
    const email = $('#cloudEmail').value.trim();
    const password = $('#cloudPassword').value;
    $('#cloudLogin').disabled = true;
    try {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      showMessage('เข้าสู่ระบบสำเร็จ กำลังโหลดข้อมูล...');
    } catch (error) {
      showMessage(error.message || 'เข้าสู่ระบบไม่สำเร็จ', true);
    } finally { $('#cloudLogin').disabled = false; }
  });
  $('#cloudSignup').addEventListener('click', async () => {
    hideMessage();
    const email = $('#cloudEmail').value.trim();
    const password = $('#cloudPassword').value;
    if (!email || password.length < 6) {
      showMessage('กรอกอีเมลและรหัสผ่านอย่างน้อย 6 ตัวอักษรก่อนสร้างบัญชี', true);
      return;
    }
    $('#cloudSignup').disabled = true;
    try {
      const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
      if (error) throw error;
      if (data.session) showMessage('สร้างบัญชีสำเร็จ กำลังเชื่อมต่อ Cloud...');
      else showMessage('ส่งอีเมลยืนยันแล้ว กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ');
    } catch (error) {
      showMessage(error.message || 'สร้างบัญชีไม่สำเร็จ', true);
    } finally { $('#cloudSignup').disabled = false; }
  });

  client.auth.onAuthStateChange((_event, nextSession) => {
    setTimeout(() => initializeSession(nextSession), 0);
  });
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    initializeSession(data.session);
  }).catch((error) => showMessage('ตรวจสอบสถานะบัญชีไม่สำเร็จ: ' + error.message, true));

  window.addEventListener('focus', () => { if (session) syncNow(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && session) syncNow();
  });
})();
