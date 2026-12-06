import test from "node:test";
import assert from "node:assert/strict";
import { decodeCalendarBytes, decodeText, fitTaskTitle, parseICalendar, stableTaskId, toTaskRow, selectEventsForSync } from "../supabase/functions/mycourseville-calendar-sync/_shared/mcv-icalendar.mjs";

function calendar(events, name = "MyCourseVille") {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "X-WR-CALNAME:" + name, ...events, "END:VCALENDAR"].join("\r\n");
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

test("parses folded lines, escaped text, all-day dates and Bangkok timezone", () => {
  const parsed = parseICalendar(calendar([
    "BEGIN:VEVENT", "UID:task-1", "SUMMARY:ส่งรายงาน CBC และ", " รายละเอียดเพิ่มเติม",
    "DESCRIPTION:Line 1\\nLine 2\\, with comma\\; semicolon",
    "DTSTART;VALUE=DATE:20261210", "END:VEVENT",
    "BEGIN:VEVENT", "UID:task-2", "SUMMARY:Meeting",
    "DTSTART;TZID=Asia/Bangkok:20261211T090000", "END:VEVENT"
  ]));
  assert.equal(parsed.events[0].summary, "ส่งรายงาน CBC และรายละเอียดเพิ่มเติม");
  assert.equal(parsed.events[0].description, "Line 1\nLine 2, with comma; semicolon");
  assert.equal(parsed.events[0].dueDate, "2026-12-10");
  assert.equal(parsed.events[0].allDay, true);
  assert.equal(parsed.events[1].dueAt, "2026-12-11T02:00:00.000Z");
});

test("decodes Thai calendar text from UTF-8 and legacy Windows-874/TIS-620 bytes", () => {
  const thaiTitle = "งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์";
  const source = calendar(["BEGIN:VEVENT", "UID:thai-assignment", "SUMMARY:" + thaiTitle, "END:VEVENT"]);
  const utf8 = new TextEncoder().encode(source);
  assert.equal(decodeCalendarBytes(utf8, "text/calendar; charset=UTF-8"), source);
  // Prefer actual UTF-8 bytes over a stale legacy-charset declaration.
  assert.equal(decodeCalendarBytes(utf8, "text/calendar; charset=windows-874"), source);

  const legacyBytes = encodeWindows874(source);
  const autoDecoded = decodeCalendarBytes(legacyBytes);
  assert.equal(autoDecoded, source);
  assert.equal(autoDecoded.includes("\uFFFD"), false);
  const declaredDecoded = decodeCalendarBytes(legacyBytes, 'text/calendar; charset="TIS-620"');
  assert.equal(declaredDecoded, source);
  assert.equal(parseICalendar(autoDecoded).events[0].summary, thaiTitle);
});

test("fits overlong Thai task titles without losing the source title or breaking later updates", () => {
  const longTitle = "งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์ ".repeat(2).trim();
  const event = parseICalendar(calendar([
    "BEGIN:VEVENT", "UID:long-thai-title", "SUMMARY:" + longTitle, "END:VEVENT"
  ])).events[0];
  const first = toTaskRow(event, "MyCourseVille", "user-1", null, null, new Date("2026-12-06T00:00:00.000Z"));
  assert.ok(Array.from(first.title).length <= 100);
  assert.equal(first.title, fitTaskTitle(longTitle));
  assert.equal(first.source_metadata.importedTitle, longTitle);
  assert.equal(first.source_metadata.appliedTitle, first.title);

  const revisedTitle = longTitle + " แก้ไข";
  const revisedEvent = parseICalendar(calendar([
    "BEGIN:VEVENT", "UID:long-thai-title", "SUMMARY:" + revisedTitle, "END:VEVENT"
  ])).events[0];
  const revised = toTaskRow(revisedEvent, "MyCourseVille", "user-1", first, null, new Date("2026-12-07T00:00:00.000Z"));
  assert.equal(revised.title, fitTaskTitle(revisedTitle));
  assert.equal(revised.source_metadata.importedTitle, revisedTitle);

  const userEdited = { ...revised, title: "ชื่อที่ผู้ใช้แก้ไขเอง" };
  const preserved = toTaskRow(revisedEvent, "MyCourseVille", "user-1", userEdited, null);
  assert.equal(preserved.title, userEdited.title);
});

test("repairs legacy mojibake auto-truncation but preserves an actual user title edit", () => {
  const correctTitle = "งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์ ".repeat(2).trim();
  const corruptedTitle = new TextDecoder("windows-874").decode(new TextEncoder().encode(correctTitle));
  const event = parseICalendar(calendar([
    "BEGIN:VEVENT", "UID:repair-old-title", "SUMMARY:" + correctTitle, "END:VEVENT"
  ])).events[0];
  const oldTask = {
    id: stableTaskId("MyCourseVille", event.uidKey),
    user_id: "user-1",
    created_at: "2026-12-01T00:00:00.000Z",
    title: fitTaskTitle(corruptedTitle),
    due: null,
    notes: "",
    done: false,
    source_metadata: { importedTitle: corruptedTitle, importedDue: "", description: "" }
  };
  const repaired = toTaskRow(event, "MyCourseVille", "user-1", oldTask, null);
  assert.equal(repaired.title, fitTaskTitle(correctTitle));
  assert.equal(repaired.source_metadata.importedTitle, correctTitle);
  assert.equal(repaired.source_metadata.appliedTitle, repaired.title);

  const userEdited = { ...repaired, title: "ชื่อที่ผู้ใช้แก้ไขเอง" };
  const preserved = toTaskRow(event, "MyCourseVille", "user-1", userEdited, null);
  assert.equal(preserved.title, userEdited.title);
});

test("repairs reversible Windows-874 mojibake while leaving valid Thai unchanged", () => {
  const proper = "Assignment due: งานบูรณาการการออกแบบชุดตรวจทางชีวโมเลกุลสำหรับห้องปฏิบัติการเทคนิคการแพทย์";
  const corrupted = new TextDecoder("windows-874").decode(new TextEncoder().encode(proper));
  assert.notEqual(corrupted, proper);
  assert.equal(decodeText(corrupted), proper);
  assert.equal(decodeText(proper), proper);
  assert.equal(decodeText("งาน\uFFFD"), "งาน\uFFFD");
});

test("uses DUE and stable recurrence-aware IDs", () => {
  const parsed = parseICalendar(calendar([
    "BEGIN:VEVENT", "UID:weekly", "RECURRENCE-ID;TZID=Asia/Bangkok:20261207T090000",
    "SUMMARY:Lab", "DTSTART;TZID=Asia/Bangkok:20261207T090000", "DUE;TZID=Asia/Bangkok:20261207T170000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:weekly", "RECURRENCE-ID;TZID=Asia/Bangkok:20261214T090000",
    "SUMMARY:Lab", "DTSTART;TZID=Asia/Bangkok:20261214T090000", "END:VEVENT"
  ]));
  assert.equal(parsed.events.length, 2);
  assert.notEqual(stableTaskId("MyCourseVille", parsed.events[0].uidKey), stableTaskId("MyCourseVille", parsed.events[1].uidKey));
  assert.equal(parsed.events[0].dueDate, "2026-12-07");
});

test("updates imported fields but preserves personal edits and completion", () => {
  const first = parseICalendar(calendar(["BEGIN:VEVENT", "UID:edited", "SUMMARY:Original", "DESCRIPTION:Feed note", "DTSTART;VALUE=DATE:20261210", "END:VEVENT"])).events[0];
  const row = toTaskRow(first, "MyCourseVille", "user-1", null, "subject-1", new Date("2026-12-06T00:00:00.000Z"));
  const edited = { ...row, title: "My own title", notes: "My own note", due: "2026-12-12", done: true };
  const revised = parseICalendar(calendar(["BEGIN:VEVENT", "UID:edited", "SUMMARY:Updated by course", "DESCRIPTION:Updated note", "DTSTART;VALUE=DATE:20261215", "END:VEVENT"])).events[0];
  const updated = toTaskRow(revised, "MyCourseVille", "user-1", edited, "subject-1", new Date("2026-12-07T00:00:00.000Z"));
  assert.equal(updated.id, row.id);
  assert.equal(updated.title, "My own title");
  assert.equal(updated.notes, "My own note");
  assert.equal(updated.due, "2026-12-12");
  assert.equal(updated.done, true);
  assert.equal(updated.source_metadata.importedTitle, "Updated by course");
  assert.equal(updated.subject_id, "subject-1");
});

test("cancelled event does not create a task and never deletes an existing task", () => {
  const cancelled = parseICalendar(calendar(["BEGIN:VEVENT", "UID:cancelled", "SUMMARY:Cancelled work", "STATUS:CANCELLED", "END:VEVENT"])).events[0];
  assert.equal(toTaskRow(cancelled, "MyCourseVille", "user-1", null, null), null);
  const existing = { id: stableTaskId("MyCourseVille", cancelled.uidKey), user_id: "user-1", created_at: "2026-01-01T00:00:00.000Z", title: "Existing", due: null, notes: "", done: true, source_metadata: { importedTitle: "Old", importedDue: "" } };
  const updated = toTaskRow(cancelled, "MyCourseVille", "user-1", existing, null);
  assert.equal(updated.title, "Existing");
  assert.equal(updated.done, true);
  assert.equal(updated.source_metadata.status, "CANCELLED");
});

test("auto sync includes only approved events unless future auto-add is explicitly enabled", () => {
  const parsed = parseICalendar(calendar([
    "BEGIN:VEVENT", "UID:selected-old", "SUMMARY:Selected old", "DTSTART;VALUE=DATE:20261201", "END:VEVENT",
    "BEGIN:VEVENT", "UID:new-assignment", "SUMMARY:New assignment", "DTSTART;VALUE=DATE:20261220", "END:VEVENT",
    "BEGIN:VEVENT", "UID:past-unselected", "SUMMARY:Past unselected", "DTSTART;VALUE=DATE:20261202", "END:VEVENT",
    "BEGIN:VEVENT", "UID:cancelled-new", "SUMMARY:Cancelled", "STATUS:CANCELLED", "DTSTART;VALUE=DATE:20261221", "END:VEVENT"
  ]));
  const approved = selectEventsForSync(parsed.events, ["selected-old"], false, "2026-12-06");
  assert.deepEqual(approved.map((event) => event.uidKey), ["selected-old"]);
  const automatic = selectEventsForSync(parsed.events, ["selected-old"], true, "2026-12-06");
  assert.deepEqual(automatic.map((event) => event.uidKey), ["selected-old", "new-assignment"]);
});

test("rejects invalid and oversized feeds", () => {
  assert.throws(() => parseICalendar("BEGIN:VCARD"));
  assert.throws(() => parseICalendar("x".repeat(2 * 1024 * 1024 + 1)));
});
