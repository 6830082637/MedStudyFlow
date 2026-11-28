/* MedStudyFlow — Personal Edition. Data stays in this browser unless exported. */
(() => {
  'use strict';
  const STORAGE_KEY = 'medstudyflow-personal-v1';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const todayISO = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const formatDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : 'ไม่กำหนด';
  const defaultState = { subjects: [], tasks: [], questions: [], attempts: [] };
  let state = loadState();
  let currentPage = 'dashboard';
  let activeQuiz = null;
  let calculatorTab = 'dilution';
  let editingSubjectId = null;

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || typeof saved !== 'object') return structuredClone(defaultState);
      return {
        subjects: Array.isArray(saved.subjects) ? saved.subjects : [],
        tasks: Array.isArray(saved.tasks) ? saved.tasks : [],
        questions: Array.isArray(saved.questions) ? saved.questions : [],
        attempts: Array.isArray(saved.attempts) ? saved.attempts : []
      };
    } catch (error) {
      console.warn('Could not load saved data:', error);
      return structuredClone(defaultState);
    }
  }
  function saveState() {
    try {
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
    currentPage = page;
    activeQuiz = null;
    $$('.nav-item[data-page]').forEach((button) => button.classList.toggle('active', button.dataset.page === page));
    $('#sidebar').classList.remove('open');
    const labels = { dashboard: 'ภาพรวม', subjects: 'รายวิชาของฉัน', planner: 'Study Planner', labmate: 'LabMate', quizgen: 'QuizGen', settings: 'ตั้งค่าและสำรองข้อมูล' };
    $('#breadcrumbCurrent').textContent = labels[page] || 'ภาพรวม';
    render();
  }
  function render() {
    const container = $('#pageContent');
    const pages = { dashboard: renderDashboard, subjects: renderSubjects, planner: renderPlanner, labmate: renderLabMate, quizgen: renderQuizGen, settings: renderSettings };
    container.innerHTML = (pages[currentPage] || renderDashboard)();
  }

  function renderDashboard() {
    const pending = state.tasks.filter((task) => !task.done);
    const overdue = pending.filter((task) => task.due && task.due < todayISO());
    const completed = state.tasks.filter((task) => task.done).length;
    const avgScore = state.attempts.length ? Math.round(state.attempts.reduce((sum, attempt) => sum + attempt.percent, 0) / state.attempts.length) : null;
    const nextTasks = [...pending].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 4);
    const recentAttempts = [...state.attempts].sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
    const greeting = new Date().getHours() < 12 ? 'สวัสดีตอนเช้า' : new Date().getHours() < 18 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
    return `
      <div class="welcome-row"><div><div class="eyebrow">PERSONAL LEARNING SPACE</div><h1>${greeting} 👋</h1><p class="muted">ค่อย ๆ เรียนรู้และพัฒนาตัวเองไปทีละวัน</p></div><div class="date-chip">◷ &nbsp;${new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
      <section class="hero-panel"><div class="hero-copy"><span class="hero-kicker">YOUR STUDY JOURNEY</span><h2>วางแผนวันนี้<br>เพื่อเป้าหมายที่ชัดเจน</h2><p>รวมตารางเรียน งาน เครื่องมือแล็บ และการทบทวนบทเรียนไว้ในพื้นที่เดียว</p><button class="btn btn-light" data-go="planner">ไปที่ Study Planner <span>→</span></button></div><div class="hero-graphic"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="hero-orb"><span>✦</span></div><div class="float-note note-a">✓ &nbsp; Study smart</div><div class="float-note note-b">⚗ &nbsp; Lab tools</div><div class="float-note note-c">◈ &nbsp; Practice</div></div></section>
      <div class="stats-grid">
        <article class="stat-card"><div class="stat-icon blue">▤</div><div><span class="stat-label">รายวิชาทั้งหมด</span><strong>${state.subjects.length}</strong><small>วิชาที่บันทึกไว้</small></div></article>
        <article class="stat-card"><div class="stat-icon orange">▣</div><div><span class="stat-label">งานที่ต้องทำ</span><strong>${pending.length}</strong><small>${overdue.length ? `${overdue.length} งานเลยกำหนด` : 'งานที่ยังไม่เสร็จ'}</small></div></article>
        <article class="stat-card"><div class="stat-icon green">✓</div><div><span class="stat-label">งานที่เสร็จแล้ว</span><strong>${completed}</strong><small>จากทั้งหมด ${state.tasks.length} งาน</small></div></article>
        <article class="stat-card"><div class="stat-icon purple">◈</div><div><span class="stat-label">คะแนน Quiz เฉลี่ย</span><strong>${avgScore === null ? '—' : `${avgScore}%`}</strong><small>${state.attempts.length} ครั้งที่ทำแบบทดสอบ</small></div></article>
      </div>
      <div class="section-grid dashboard-grid">
        <section class="panel"><div class="panel-heading"><div><h3>งานที่กำลังจะมาถึง</h3><p>จัดลำดับสิ่งที่ต้องทำของคุณ</p></div><button class="text-button" data-go="planner">ดูทั้งหมด →</button></div>
          ${nextTasks.length ? `<div class="task-list">${nextTasks.map(taskRow).join('')}</div>` : emptyState('▣', 'ยังไม่มีงานที่ต้องทำ', 'เพิ่มงานหรือกำหนดส่งใน Study Planner เพื่อเริ่มวางแผน', 'planner', 'เพิ่มงานแรก')}
        </section>
        <section class="panel quick-panel"><div class="panel-heading"><div><h3>ทางลัด</h3><p>ไปยังเครื่องมือที่ใช้บ่อย</p></div></div><div class="quick-links"><button class="quick-link" data-go="subjects"><span class="quick-icon q-blue">▤</span><span><b>เพิ่มรายวิชา</b><small>จัดหมวดหมู่เนื้อหาที่เรียน</small></span><i>→</i></button><button class="quick-link" data-go="labmate"><span class="quick-icon q-green">⚗</span><span><b>คำนวณในแล็บ</b><small>เปิดเครื่องมือ LabMate</small></span><i>→</i></button><button class="quick-link" data-go="quizgen"><span class="quick-icon q-purple">◈</span><span><b>ทบทวนด้วย Quiz</b><small>ฝึกทำข้อสอบส่วนตัว</small></span><i>→</i></button></div></section>
      </div>
      <section class="panel recent-panel"><div class="panel-heading"><div><h3>ผลการทบทวนล่าสุด</h3><p>ติดตามพัฒนาการจากการทำแบบทดสอบ</p></div><button class="text-button" data-go="quizgen">ไปที่ QuizGen →</button></div>${recentAttempts.length ? `<div class="attempt-list">${recentAttempts.map((attempt) => `<div class="attempt-row"><div class="attempt-badge">◈</div><div class="attempt-info"><b>${escapeHTML(attempt.title || 'แบบทดสอบ')}</b><small>${escapeHTML(attempt.subject || 'ไม่ระบุวิชา')} · ${new Date(attempt.createdAt).toLocaleDateString('th-TH')}</small></div><strong class="score-text">${attempt.percent}%</strong></div>`).join('')}</div>` : `<div class="inline-empty">ยังไม่มีประวัติการทำ Quiz เริ่มสร้างคลังข้อสอบของคุณได้ในเมนู QuizGen</div>`}</section>`;
  }

  function taskRow(task) {
    const isOverdue = !task.done && task.due && task.due < todayISO();
    return `<div class="task-row"><button class="check-button ${task.done ? 'checked' : ''}" data-action="toggle-task" data-id="${escapeHTML(task.id)}" aria-label="เปลี่ยนสถานะงาน">${task.done ? '✓' : ''}</button><div class="task-main"><b class="${task.done ? 'task-done' : ''}">${escapeHTML(task.title)}</b><small>${escapeHTML(subjectName(task.subjectId))}</small></div><span class="task-date ${isOverdue ? 'overdue' : ''}">${isOverdue ? 'เลยกำหนด · ' : ''}${formatDate(task.due)}</span></div>`;
  }
  function emptyState(icon, title, description, page, button) {
    return `<div class="empty-state"><div class="empty-icon">${icon}</div><b>${title}</b><p>${description}</p><button class="btn btn-primary btn-small" data-go="${page}">${button}</button></div>`;
  }

  function renderSubjects() {
    const editingSubject = state.subjects.find((subject) => subject.id === editingSubjectId) || null;
    if (editingSubjectId && !editingSubject) editingSubjectId = null;
    const currentSubject = editingSubject;
    return `<div class="page-heading"><div><div class="eyebrow">STUDY ORGANIZATION</div><h1>รายวิชาของฉัน</h1><p class="muted">จัดการรายวิชาและเชื่อมโยงกับงานหรือคลังข้อสอบได้ในที่เดียว</p></div></div>
      <div class="section-grid form-layout"><section class="panel"><div class="panel-heading"><div><h3>${currentSubject ? 'แก้ไขรายวิชา' : 'เพิ่มรายวิชาใหม่'}</h3><p>${currentSubject ? 'แก้ไขชื่อ รหัสวิชา หรือรายละเอียด โดยไม่กระทบงานและข้อสอบเดิม' : 'กรอกชื่อวิชาที่กำลังศึกษา'}</p></div><span class="panel-icon">${currentSubject ? '✎' : '＋'}</span></div><form id="subjectForm" class="stack-form"><label>ชื่อรายวิชา <input name="name" required maxlength="70" value="${escapeHTML(currentSubject?.name || '')}" placeholder="เช่น Hematology" /></label><label>รหัสวิชา (ถ้ามี) <input name="code" maxlength="30" value="${escapeHTML(currentSubject?.code || '')}" placeholder="เช่น MT 203" /></label><label>รายละเอียดเพิ่มเติม <textarea name="description" rows="3" maxlength="240" placeholder="ขอบเขตหรือหมายเหตุของรายวิชา">${escapeHTML(currentSubject?.description || '')}</textarea></label><button class="btn btn-primary" type="submit">${currentSubject ? 'บันทึกการแก้ไข' : '＋ เพิ่มรายวิชา'}</button>${currentSubject ? '<button class="btn btn-outline" type="button" data-action="cancel-edit-subject">ยกเลิกการแก้ไข</button>' : ''}</form></section>
      <section class="panel"><div class="panel-heading"><div><h3>รายการรายวิชา</h3><p>${state.subjects.length} รายวิชาที่บันทึกไว้</p></div><span class="count-pill">${state.subjects.length} วิชา</span></div>${state.subjects.length ? `<div class="subject-list">${state.subjects.map((subject, index) => `<article class="subject-card"><div class="subject-symbol symbol-${index % 4}">${['H','C','M','I'][index % 4]}</div><div class="subject-content"><b>${escapeHTML(subject.name)}</b><small>${escapeHTML(subject.code || 'ไม่มีรหัสวิชา')} · ${state.tasks.filter((task) => task.subjectId === subject.id).length} งาน · ${state.questions.filter((q) => q.subjectId === subject.id).length} ข้อ</small>${subject.description ? `<p>${escapeHTML(subject.description)}</p>` : ''}</div><div class="subject-actions"><button class="icon-button" data-action="edit-subject" data-id="${escapeHTML(subject.id)}" title="แก้ไขรายวิชา" aria-label="แก้ไขรายวิชา">✎</button><button class="icon-button danger-hover" data-action="delete-subject" data-id="${escapeHTML(subject.id)}" title="ลบรายวิชา" aria-label="ลบรายวิชา">×</button></div></article>`).join('')}</div>` : emptyState('▤', 'ยังไม่มีรายวิชา', 'เพิ่มรายวิชาแรกเพื่อเริ่มจัดการการเรียนของคุณ', 'subjects', 'เพิ่มรายวิชา')}</section></div>`;
  }

  function renderPlanner() {
    const filter = $('#taskFilter')?.value || 'all';
    const tasks = [...state.tasks].filter((task) => filter === 'all' || (filter === 'done' ? task.done : !task.done)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    return `<div class="page-heading"><div><div class="eyebrow">PLAN & TRACK</div><h1>Study Planner</h1><p class="muted">วางแผนงาน วันสอบ และสิ่งที่ต้องอ่าน พร้อมติดตามสถานะได้ในที่เดียว</p></div><div class="heading-stat"><strong>${state.tasks.filter((task) => task.done).length}/${state.tasks.length}</strong><span>งานที่เสร็จแล้ว</span></div></div>
      <div class="section-grid form-layout"><section class="panel"><div class="panel-heading"><div><h3>เพิ่มรายการใหม่</h3><p>กำหนดสิ่งที่ต้องทำและวันครบกำหนด</p></div><span class="panel-icon">＋</span></div><form id="taskForm" class="stack-form"><label>ชื่องาน / หัวข้อที่ต้องอ่าน <input name="title" required maxlength="100" placeholder="เช่น อ่านบท RBC Morphology" /></label><label>รายวิชา <select name="subjectId">${subjectOptions()}</select></label><div class="form-two"><label>กำหนดวันที่ <input type="date" name="due" /></label><label>ประเภท<select name="kind"><option value="อ่านหนังสือ">อ่านหนังสือ</option><option value="งานที่ได้รับมอบหมาย">งานที่ได้รับมอบหมาย</option><option value="สอบ / Quiz">สอบ / Quiz</option><option value="อื่น ๆ">อื่น ๆ</option></select></label></div><label>หมายเหตุ <textarea name="notes" rows="3" maxlength="300" placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)"></textarea></label><button class="btn btn-primary" type="submit">＋ บันทึกรายการ</button></form></section>
      <section class="panel"><div class="panel-heading"><div><h3>รายการที่ต้องจัดการ</h3><p>${state.tasks.filter((task) => !task.done).length} รายการที่ยังไม่เสร็จ</p></div><select class="filter-select" id="taskFilter" aria-label="กรองรายการ"><option value="all">ทั้งหมด</option><option value="open">ยังไม่เสร็จ</option><option value="done">เสร็จแล้ว</option></select></div>${tasks.length ? `<div class="planner-list">${tasks.map((task) => `<article class="planner-task ${task.done ? 'is-done' : ''}"><button class="check-button ${task.done ? 'checked' : ''}" data-action="toggle-task" data-id="${escapeHTML(task.id)}">${task.done ? '✓' : ''}</button><div class="planner-task-content"><b>${escapeHTML(task.title)}</b><div class="task-meta"><span>${escapeHTML(subjectName(task.subjectId))}</span><span>·</span><span>${escapeHTML(task.kind || 'งาน')}</span></div>${task.notes ? `<p>${escapeHTML(task.notes)}</p>` : ''}<small class="${!task.done && task.due && task.due < todayISO() ? 'overdue' : ''}">กำหนด: ${formatDate(task.due)}</small></div><button class="icon-button danger-hover" data-action="delete-task" data-id="${escapeHTML(task.id)}" title="ลบงาน">×</button></article>`).join('')}</div>` : `<div class="inline-empty">ไม่พบรายการในหมวดนี้ เพิ่มงานจากแบบฟอร์มด้านซ้ายได้เลย</div>`}</section></div>`;
  }

  function renderLabMate() {
    const tabs = [{ id: 'dilution', label: 'Dilution', icon: '◉' }, { id: 'molarity', label: 'Molarity', icon: '∑' }, { id: 'cfu', label: 'CFU/mL', icon: '▦' }, { id: 'serial', label: 'Serial dilution', icon: '⇢' }, { id: 'hemoglobin', label: 'Hb', icon: 'H' }, { id: 'wbc', label: 'WBC Diff', icon: 'W' }, { id: 'phagocytosis', label: 'Phagocytosis', icon: 'P' }];
    return `<div class="page-heading"><div><div class="eyebrow">MEDICAL LAB TOOLS</div><h1>LabMate</h1><p class="muted">เครื่องมือคำนวณพื้นฐานสำหรับการเรียนและฝึกปฏิบัติการทางห้องปฏิบัติการ</p></div><div class="safe-chip">ⓘ เพื่อการศึกษา</div></div>
      <div class="notice-banner"><span>ⓘ</span><p><b>โปรดตรวจสอบสูตร หน่วย และเงื่อนไขของโจทย์ทุกครั้ง</b><br>ผลคำนวณนี้มีไว้เพื่อการศึกษา ไม่ใช้แทนการตรวจสอบหรือรายงานผลผู้ป่วยจริง</p></div>
      <section class="panel calculator-panel"><div class="panel-heading"><div><h3>เครื่องคำนวณ</h3><p>เลือกเครื่องมือที่ต้องการใช้งาน</p></div><span class="panel-icon">⚗</span></div><div class="calc-tabs">${tabs.map((tab) => `<button class="calc-tab ${calculatorTab === tab.id ? 'selected' : ''}" data-action="calc-tab" data-tab="${tab.id}"><span>${tab.icon}</span>${tab.label}</button>`).join('')}</div><div id="calculatorArea">${renderCalculator()}</div></section>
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

  function getQuizTopics(subjectId = '') {
    const topics = state.questions.filter((question) => !subjectId || question.subjectId === subjectId).map((question) => String(question.topic || 'ไม่ระบุบท').trim() || 'ไม่ระบุบท');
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
      .map(([questionId]) => state.questions.find((question) => String(question.id) === questionId)).filter(Boolean);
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

  function renderQuizGen() {
    if (activeQuiz) return renderActiveQuiz();
    const latest = [...state.attempts].sort((a,b) => b.createdAt-a.createdAt).slice(0,5);
    const wrongQuestions = getWrongQuestionPool();
    const wrongGroups = groupQuestionsByTopic(wrongQuestions);
    const questionGroups = groupQuestionsByTopic(state.questions);
    const wrongTopicSummary = wrongGroups.length
      ? `<div class="wrong-topic-list">${wrongGroups.map((group) => `<div class="wrong-topic-row"><span>${escapeHTML(subjectName(group.subjectId))} · ${escapeHTML(group.topic)}</span><b>${group.questions.length} ข้อ</b></div>`).join('')}</div>`
      : '<div class="inline-empty">ยังไม่มีข้อที่ต้องกลับมาทบทวน เมื่อทำข้อสอบแล้วตอบผิด ระบบจะรวบรวมไว้ที่นี่</div>';
    return `<div class="page-heading"><div><div class="eyebrow">ACTIVE RECALL & PRACTICE</div><h1>QuizGen</h1><p class="muted">แยกชุดข้อสอบตามรายวิชาและบท พร้อมนำข้อที่ตอบผิดกลับมาฝึกซ้ำ</p></div><div class="heading-stat"><strong>${state.questions.length}</strong><span>ข้อในคลัง</span></div></div>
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
        <section class="panel"><div class="panel-heading"><div><h3>เริ่มทำแบบทดสอบ</h3><p>เลือกทำทั้งวิชา หรือเจาะจงทีละบท</p></div><span class="panel-icon">◈</span></div>
          <form id="startQuizForm" class="stack-form">
            <label>รายวิชา <select name="subjectId" id="quizSubjectFilter"><option value="">ทุกวิชา</option>${state.subjects.map((subject) => `<option value="${escapeHTML(subject.id)}">${escapeHTML(subject.name)}</option>`).join('')}</select></label>
            <label>บท / หัวข้อ <select name="topic" id="quizTopicFilter">${topicOptionsHtml()}</select></label>
            <label>จำนวนข้อ <select name="count"><option value="5">5 ข้อ</option><option value="10">10 ข้อ</option><option value="20">20 ข้อ</option></select></label>
            <div class="quiz-ready"><div class="ready-icon">✦</div><div><b>${state.questions.length} ข้อพร้อมฝึก</b><small>${questionGroups.length} ชุดตามบท · ${state.questions.filter((question) => question.subjectId).length} ข้อมีการระบุรายวิชา</small></div></div>
            <button class="btn btn-primary" type="submit" ${state.questions.length ? '' : 'disabled'}>เริ่มทำแบบทดสอบ →</button>
            ${!state.questions.length ? '<p class="field-hint">เพิ่มข้อสอบอย่างน้อย 1 ข้อ จึงจะเริ่มทำแบบทดสอบได้</p>' : ''}
          </form></section>
      </div>
      <section class="panel review-queue-panel"><div class="panel-heading"><div><h3>ทบทวนข้อที่เคยตอบผิด</h3><p>ระบบติดตามผลล่าสุดของแต่ละข้อ และนำข้อที่ยังตอบผิดกลับมาให้ฝึกซ้ำ</p></div><span class="review-count">${wrongQuestions.length} ข้อ</span></div>
        ${wrongQuestions.length ? `<form id="startReviewForm" class="review-start-form"><label>จำนวนข้อที่จะทบทวน <select name="count"><option value="5">5 ข้อ</option><option value="10">10 ข้อ</option><option value="20">20 ข้อ</option><option value="all">ทุกข้อ (${wrongQuestions.length})</option></select></label><button class="btn btn-primary" type="submit">เริ่มทบทวนข้อที่ตอบผิด ↻</button></form>` : ''}
        ${wrongTopicSummary}
      </section>
      <section class="panel bank-panel"><div class="panel-heading"><div><h3>คลังข้อสอบแยกตามบท</h3><p>จัดกลุ่มตามรายวิชาและบท/หัวข้อ · รวม ${state.questions.length} ข้อ</p></div></div>${renderQuestionGroups(questionGroups, 'คลังข้อสอบยังว่างอยู่ เพิ่มคำถามแรกจากแบบฟอร์มด้านบน')}</section>
      <section class="panel recent-panel"><div class="panel-heading"><div><h3>ประวัติการทำแบบทดสอบ</h3><p>คะแนนย้อนหลังของคุณ</p></div></div>
        ${latest.length ? `<div class="attempt-list">${latest.map((attempt) => `<div class="attempt-row"><div class="attempt-badge">◈</div><div class="attempt-info"><b>${escapeHTML(attempt.title || 'แบบทดสอบ')}</b><small>${escapeHTML(attempt.subject || 'ทุกวิชา')} · ${new Date(attempt.createdAt).toLocaleString('th-TH')}</small></div><strong class="score-text">${attempt.score}/${attempt.total} (${attempt.percent}%)</strong></div>`).join('')}</div>` : '<div class="inline-empty">เมื่อทำแบบทดสอบแล้ว คะแนนและประวัติจะปรากฏที่นี่</div>'}
      </section>`;
  }

  function renderActiveQuiz() {
    return `<div class="page-heading"><div><div class="eyebrow">QUIZ SESSION</div><h1>กำลังทำแบบทดสอบ</h1><p class="muted">อ่านคำถามให้ครบและเลือกคำตอบที่เหมาะสมที่สุด</p></div><button class="btn btn-outline" data-action="cancel-quiz">← ออกจากแบบทดสอบ</button></div><form id="submitQuizForm"><div class="quiz-question-list">${activeQuiz.questions.map((q, index) => `<article class="panel quiz-question"><div class="question-top"><span class="question-number">QUESTION ${index + 1}</span><span class="topic-chip">${escapeHTML(q.topic)}</span></div><h3>${escapeHTML(q.prompt)}</h3><div class="answer-options">${q.options.map((option, optionIndex) => `<label class="answer-option"><input type="radio" name="answer-${index}" value="${optionIndex}" required><span class="answer-letter">${String.fromCharCode(65 + optionIndex)}</span><span>${escapeHTML(option)}</span></label>`).join('')}</div></article>`).join('')}</div><div class="submit-quiz-bar"><span>${activeQuiz.questions.length} ข้อ · เลือกคำตอบให้ครบก่อนส่ง</span><button class="btn btn-primary" type="submit">ส่งคำตอบและตรวจคะแนน</button></div></form>`;
  }

  function renderSettings() {
    return `<div class="page-heading"><div><div class="eyebrow">PREFERENCES & DATA</div><h1>ตั้งค่าและสำรองข้อมูล</h1><p class="muted">จัดการข้อมูลส่วนตัวและสำรองข้อมูลเพื่อป้องกันการสูญหาย</p></div></div><div class="settings-grid"><section class="panel"><div class="panel-heading"><div><h3>สำรองและกู้คืนข้อมูล</h3><p>ดาวน์โหลดข้อมูลทั้งหมดเป็นไฟล์ JSON</p></div><span class="panel-icon">⇧</span></div><div class="data-summary"><div><b>${state.subjects.length}</b><small>รายวิชา</small></div><div><b>${state.tasks.length}</b><small>งาน</small></div><div><b>${state.questions.length}</b><small>ข้อสอบ</small></div><div><b>${state.attempts.length}</b><small>ผล Quiz</small></div></div><button class="btn btn-primary" id="exportData">↓ Export ข้อมูลทั้งหมด</button><div class="setting-divider"></div><b>นำเข้าข้อมูลจากไฟล์สำรอง</b><p class="muted small-text">การนำเข้าจะรวมข้อมูลจากไฟล์เข้ากับข้อมูลปัจจุบัน โดยรายการที่มี ID ซ้ำจะใช้ข้อมูลจากไฟล์</p><label class="file-drop">＋ เลือกไฟล์สำรอง JSON<input type="file" id="importFile" accept="application/json,.json" hidden></label></section><section class="panel"><div class="panel-heading"><div><h3>การจัดเก็บข้อมูล</h3><p>สถานะพื้นที่ทำงานส่วนตัวนี้</p></div><span class="status-pill"><i></i> Local</span></div><div class="info-list"><div><span>ตำแหน่งจัดเก็บ</span><b>อุปกรณ์นี้ + Cloud เมื่อเข้าสู่ระบบ</b></div><div><span>บัญชีผู้ใช้</span><b>ดูบัญชีที่ปุ่ม Cloud Sync</b></div><div><span>Cloud Sync</span><b>ซิงก์รายวิชา งาน ข้อสอบ และผลสอบ</b></div><div><span>AI PDF Import</span><b>อยู่ในแผนพัฒนาถัดไป</b></div></div><div class="warning-box">ควร Export ข้อมูลเป็นระยะ ข้อมูลที่เก็บในเบราว์เซอร์อาจสูญหายได้เมื่อมีการล้างข้อมูลเว็บไซต์หรือเปลี่ยนอุปกรณ์</div></section><section class="panel danger-zone"><div class="panel-heading"><div><h3>จัดการข้อมูลทั้งหมด</h3><p>การลบข้อมูลไม่สามารถย้อนกลับได้</p></div><span class="panel-icon danger-icon">!</span></div><p class="muted">ใช้เมื่อต้องการเริ่มต้นพื้นที่ทำงานใหม่ทั้งหมด ควรสำรองข้อมูลก่อนดำเนินการ</p><button class="btn btn-danger" data-action="clear-data">ล้างข้อมูลทั้งหมด</button></section></div>`;
  }

  // Global navigation and event delegation.
  $$('.nav-item[data-page]').forEach((button) => button.addEventListener('click', () => goTo(button.dataset.page)));
  $('#mobileMenu').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#pageContent').addEventListener('click', (event) => {
    const goButton = event.target.closest('[data-go]');
    if (goButton) { goTo(goButton.dataset.go); return; }
    const actionButton = event.target.closest('[data-action]');
    if (!actionButton) return;
    const { action, id } = actionButton.dataset;
    if (action === 'edit-subject') {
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
        state = structuredClone(defaultState); saveState(); goTo('dashboard'); toast('ล้างข้อมูลแล้ว');
      }
    }
  });

  $('#pageContent').addEventListener('submit', (event) => {
    const form = event.target;
    event.preventDefault();
    const data = new FormData(form);
    if (form.id === 'subjectForm') {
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
      const pool = state.questions.filter((question) =>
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

  $('#pageContent').addEventListener('change', (event) => {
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
    if (event.target.id === 'importFile') importBackup(event.target.files?.[0]);
  });

  // Calculator submissions are delegated separately so results stay in the current view.
  $('#pageContent').addEventListener('submit', (event) => {
    const form = event.target;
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
        ['subjects', 'tasks', 'questions', 'attempts'].forEach((key) => {
          if (Array.isArray(imported[key])) {
            const map = new Map(state[key].map((item) => [item.id, item]));
            imported[key].forEach((item) => { if (item && typeof item.id === 'string') map.set(item.id, item); });
            state[key] = [...map.values()];
          }
        });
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
      const payload = { app: 'MedStudyFlow', version: 1, exportedAt: new Date().toISOString(), ...state };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `medstudyflow-backup-${todayISO()}.json`; anchor.click(); URL.revokeObjectURL(url);
      toast('Export ข้อมูลแล้ว');
    }
    if (event.target.closest('[data-action="quiz-review-back"]')) { activeQuiz = null; goTo('quizgen'); }
  });

  // Replace quiz page with score and answer explanations after submission.
  const originalRenderQuizGen = renderQuizGen;
  // Result rendering is checked before the standard quiz view.
  const standardQuizRenderer = originalRenderQuizGen;
  renderQuizGen = function renderQuizGenWithResult() {
    if (activeQuiz?.result) {
      const result = activeQuiz.result;
      const review = activeQuiz.review;
      const weak = {};
      review.forEach((q) => { if (!q.correct) weak[q.topic] = (weak[q.topic] || 0) + 1; });
      return `<div class="page-heading"><div><div class="eyebrow">QUIZ RESULT</div><h1>ผลการทำแบบทดสอบ</h1><p class="muted">ทบทวนคำตอบและดูหัวข้อที่ควรกลับไปอ่าน</p></div><button class="btn btn-outline" data-action="quiz-review-back">กลับไป QuizGen</button></div><section class="panel score-panel"><div class="score-ring" style="--score:${result.percent}"><div><strong>${result.percent}%</strong><small>คะแนนของคุณ</small></div></div><div class="score-summary"><span class="eyebrow">YOUR RESULT</span><h2>${result.score} จาก ${result.total} ข้อ</h2><p>${result.percent >= 80 ? 'ทำได้ดีมาก รักษาความสม่ำเสมอในการทบทวนต่อไป' : result.percent >= 60 ? 'ทำได้ดี ลองทบทวนข้อที่ผิดเพื่อเพิ่มความแม่นยำ' : 'ลองกลับไปอ่านเนื้อหาและฝึกทำข้อสอบอีกครั้ง'}</p></div></section>${Object.keys(weak).length ? `<section class="panel"><div class="panel-heading"><div><h3>หัวข้อที่ควรทบทวน</h3><p>อ้างอิงจากข้อที่ตอบผิดในการทำครั้งนี้</p></div></div><div class="weak-topic-list">${Object.entries(weak).map(([topic, count]) => `<div class="weak-topic"><b>${escapeHTML(topic)}</b><span>${count} ข้อที่ตอบผิด</span></div>`).join('')}</div></section>` : '<div class="notice-banner success-banner"><span>✓</span><p><b>ยอดเยี่ยม!</b><br>คุณตอบถูกทุกข้อในการทำครั้งนี้</p></div>'}<section class="panel"><div class="panel-heading"><div><h3>เฉลยและคำอธิบาย</h3><p>ตรวจสอบคำตอบของแต่ละข้อ</p></div></div><div class="review-list">${review.map((q, index) => `<article class="review-item"><div class="review-heading"><b>${index + 1}. ${escapeHTML(q.prompt)}</b><span class="${q.correct ? 'correct-label' : 'wrong-label'}">${q.correct ? '✓ ถูกต้อง' : '✕ ไม่ถูกต้อง'}</span></div><p>คำตอบที่ถูก: <b>${String.fromCharCode(65 + q.answer)}. ${escapeHTML(q.options[q.answer])}</b></p>${!q.correct ? `<p>คำตอบของคุณ: ${String.fromCharCode(65 + q.selected)}. ${escapeHTML(q.options[q.selected])}</p>` : ''}${q.explanation ? `<div class="explanation-box">${escapeHTML(q.explanation)}</div>` : ''}</article>`).join('')}</div></section>`;
    }
    return standardQuizRenderer();
  };

  // Bridge lets cloud.js safely load remote data and observe local changes.
  window.MedStudyFlowBridge = {
    onLocalStateChanged: null,
    getState() { return structuredClone(state); },
    replaceState(nextState) {
      const clean = nextState && typeof nextState === 'object' ? nextState : {};
      state = {
        subjects: Array.isArray(clean.subjects) ? clean.subjects : [],
        tasks: Array.isArray(clean.tasks) ? clean.tasks : [],
        questions: Array.isArray(clean.questions) ? clean.questions : [],
        attempts: Array.isArray(clean.attempts) ? clean.attempts : []
      };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
      catch (error) { console.error('Could not cache cloud data locally:', error); }
      activeQuiz = null;
      render();
    }
  };

  $('#todayLabel').textContent = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('PWA offline support unavailable:', error)));
  }
})();
