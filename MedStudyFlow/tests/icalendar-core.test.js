const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../icalendar-core');

function calendar(events, name = 'MyCourseVille') {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MedStudyFlow//MCV//TH', 'X-WR-CALNAME:' + name, ...events, 'END:VCALENDAR'].join('\r\n');
}

function encodeWindows874(text) {
  const decoder = new TextDecoder("windows-874", { fatal: true });
  const reverse = new Map();
  for (let byte = 0; byte < 256; byte++) {
    try {
      const character = decoder.decode(Uint8Array.of(byte));
      if ([...character].length === 1) reverse.set(character, byte);
    } catch (error) {}
  }
  return Uint8Array.from([...text].map((character) => {
    const byte = reverse.get(character);
    assert.notEqual(byte, undefined, "Windows-874 fixture must contain encodable characters");
    return byte;
  }));
}

test('parses folded summaries, escaped text and all-day events', () => {
  const parsed = core.parseICalendar(calendar([
    'BEGIN:VEVENT', 'UID:task-1', 'SUMMARY:ส่งรายงาน CBC morphology และ', ' รายละเอียดเพิ่มเติม',
    'DESCRIPTION:Line 1\\nLine 2\\, with comma\\; semicolon',
    'DTSTART;VALUE=DATE:20261210', 'END:VEVENT'
  ]));
  assert.equal(parsed.calendarName, 'MyCourseVille');
  assert.equal(parsed.events[0].summary, 'ส่งรายงาน CBC morphology และรายละเอียดเพิ่มเติม');
  assert.equal(parsed.events[0].description, 'Line 1\nLine 2, with comma; semicolon');
  assert.equal(parsed.events[0].dueDate, '2026-12-10');
  assert.equal(parsed.events[0].allDay, true);
});

test('decodes Thai calendar text from UTF-8 and legacy Windows-874/TIS-620 bytes', () => {
  const thaiTitle = 'งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์';
  const source = calendar(['BEGIN:VEVENT', 'UID:thai-assignment', 'SUMMARY:' + thaiTitle, 'END:VEVENT']);
  const utf8 = new TextEncoder().encode(source);
  assert.equal(core.decodeCalendarBytes(utf8, 'text/calendar; charset=UTF-8'), source);
  // A stale Windows-874 header must not override bytes that are valid UTF-8.
  assert.equal(core.decodeCalendarBytes(utf8, 'text/calendar; charset=windows-874'), source);

  const legacyBytes = encodeWindows874(source);
  const autoDecoded = core.decodeCalendarBytes(legacyBytes);
  assert.equal(autoDecoded, source);
  assert.equal(autoDecoded.includes('\uFFFD'), false);
  const declaredDecoded = core.decodeCalendarBytes(legacyBytes, 'text/calendar; charset="TIS-620"');
  assert.equal(declaredDecoded, source);
  assert.equal(core.parseICalendar(autoDecoded).events[0].summary, thaiTitle);
});

test('keeps Thai title groups intact and fits the task title limit', () => {
  const longTitle = 'งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์ '.repeat(2);
  const fitted = core.fitTaskTitle(longTitle);
  assert.ok(Array.from(fitted).length <= 100);
  assert.ok(fitted.endsWith('…'));
  assert.equal(fitted.includes('\uFFFD'), false);
});

test('repairs reversible Windows-874 mojibake while leaving valid Thai unchanged', () => {
  const proper = 'Assignment due: งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์';
  const corrupted = new TextDecoder('windows-874').decode(new TextEncoder().encode(proper));
  assert.notEqual(corrupted, proper);
  assert.equal(core.decodeText(corrupted), proper);
  assert.equal(core.decodeText(proper), proper);
  assert.equal(core.decodeText('งาน\uFFFD'), 'งาน\uFFFD');
});

test('uses DUE before DTSTART and preserves UTC instant', () => {
  const parsed = core.parseICalendar(calendar([
    'BEGIN:VEVENT', 'UID:assignment-2', 'SUMMARY:Submit report',
    'DTSTART:20261205T090000Z', 'DUE:20261206T170000Z', 'END:VEVENT'
  ]));
  assert.equal(parsed.events[0].dueAt, '2026-12-06T17:00:00.000Z');
  assert.equal(parsed.events[0].timeZone, 'UTC');
});

test('converts IANA TZID wall time to an absolute timestamp', () => {
  const parsed = core.parseICalendar(calendar([
    'BEGIN:VEVENT', 'UID:bangkok-task', 'SUMMARY:Submit in Bangkok',
    'DTSTART;TZID=Asia/Bangkok:20261206T090000', 'END:VEVENT'
  ]));
  assert.equal(parsed.events[0].dueAt, '2026-12-06T02:00:00.000Z');
  assert.equal(parsed.events[0].dueDate, '2026-12-06');
});

test('recurring event instances have separate keys and stable task IDs', () => {
  const parsed = core.parseICalendar(calendar([
    'BEGIN:VEVENT', 'UID:weekly-lab', 'RECURRENCE-ID;TZID=Asia/Bangkok:20261207T090000', 'SUMMARY:Lab',
    'DTSTART;TZID=Asia/Bangkok:20261207T090000', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:weekly-lab', 'RECURRENCE-ID;TZID=Asia/Bangkok:20261214T090000', 'SUMMARY:Lab',
    'DTSTART;TZID=Asia/Bangkok:20261214T090000', 'END:VEVENT'
  ]));
  assert.equal(parsed.events.length, 2);
  assert.notEqual(parsed.events[0].uidKey, parsed.events[1].uidKey);
  assert.notEqual(core.stableTaskId(parsed.calendarName, parsed.events[0].uidKey), core.stableTaskId(parsed.calendarName, parsed.events[1].uidKey));
});

test('creates deterministic identifiers for missing UID and retains cancelled status', () => {
  const input = calendar(['BEGIN:VEVENT', 'SUMMARY:Task without UID', 'DTSTART;VALUE=DATE:20261211', 'STATUS:CANCELLED', 'END:VEVENT']);
  const first = core.parseICalendar(input), second = core.parseICalendar(input);
  assert.equal(first.events[0].uidSynthetic, true);
  assert.equal(first.events[0].uidKey, second.events[0].uidKey);
  assert.equal(first.events[0].status, 'CANCELLED');
  assert.equal(core.stableTaskId(first.calendarName, first.events[0].uidKey), core.stableTaskId(second.calendarName, second.events[0].uidKey));
});

test('rejects empty, invalid, oversized and empty calendar data', () => {
  assert.throws(() => core.parseICalendar(''), /ไม่มีข้อมูล/);
  assert.throws(() => core.parseICalendar('BEGIN:VCARD\nEND:VCARD'), /VCALENDAR/);
  assert.throws(() => core.parseICalendar('x'.repeat(core.MAX_FILE_LENGTH + 1)), /2 MB/);
  assert.throws(() => core.parseICalendar(calendar([])), /ไม่พบกิจกรรม/);
});


test('upcoming filter hides old tasks but keeps future and undated events', () => {
  const events = [
    { summary: 'old assignment', dueDate: '2025-12-01' },
    { summary: 'today', dueDate: '2026-12-06' },
    { summary: 'future', dueDate: '2026-12-20' },
    { summary: 'undated', dueDate: '' }
  ];
  const visible = core.filterEvents(events, 'upcoming', '2026-12-06');
  assert.deepEqual(visible.map(({ event }) => event.summary), ['today', 'future', 'undated']);
  assert.deepEqual(visible.map(({ index }) => index), [1, 2, 3]);
});

test('past filter shows only dated events before today', () => {
  const events = [
    { summary: 'old', dueDate: '2026-12-05' },
    { summary: 'today', dueDate: '2026-12-06' },
    { summary: 'no due date', dueDate: '' }
  ];
  assert.deepEqual(core.filterEvents(events, 'past', '2026-12-06').map(({ event }) => event.summary), ['old']);
});

test('all filter and text search preserve original indexes', () => {
  const events = [
    { summary: 'CBC report', description: 'Hematology assignment', dueDate: '2025-12-01' },
    { summary: 'Microbiology quiz', description: 'Bacteria', dueDate: '2026-12-10' }
  ];
  assert.equal(core.filterEvents(events, 'all', '2026-12-06').length, 2);
  const filtered = core.filterEvents(events, 'all', '2026-12-06', 'hematology');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].index, 0);
});
