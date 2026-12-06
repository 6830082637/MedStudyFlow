/* Local-first iCalendar parser for MedStudyFlow. */
(function attachICalendarCore(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedStudyFlowICalendar = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createICalendarCore() {
  'use strict';
  const MAX_FILE_LENGTH = 2 * 1024 * 1024;
  const MAX_EVENTS = 2000;

  let windows874ReverseMap = null;
  function getWindows874ReverseMap() {
    if (windows874ReverseMap) return windows874ReverseMap;
    const decoder = new TextDecoder('windows-874');
    const reverse = new Map();
    for (let byte = 0; byte < 256; byte++) {
      const character = decoder.decode(Uint8Array.of(byte));
      if (Array.from(character).length === 1 && character !== '\uFFFD') reverse.set(character, byte);
    }
    windows874ReverseMap = reverse;
    return reverse;
  }

  function repairWindows874Mojibake(value) {
    const text = String(value ?? '');
    if (!text || text.includes('\uFFFD') ||
        !/[\u0E00-\u0E7F]/.test(text) || !/[\u0080-\u009F]/.test(text)) return text;
    const reverse = getWindows874ReverseMap();
    const bytes = new Uint8Array(Array.from(text).length);
    let offset = 0;
    for (const character of text) {
      const byte = reverse.get(character);
      if (byte === undefined) return text;
      bytes[offset++] = byte;
    }
    try {
      const repaired = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (repaired !== text && /[\u0E00-\u0E7F]/.test(repaired) && !repaired.includes('\uFFFD')) return repaired;
    } catch (error) {
      // The text is not a reversible Windows-874 interpretation of UTF-8; keep it unchanged.
    }
    return text;
  }

  function fitTaskTitle(value) {
    const source = String(value ?? '').trim();
    if (!source) return 'งานจาก MyCourseVille';
    const segments = typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(source), (item) => item.segment)
      : Array.from(source);
    const kept = [];
    let codePoints = 0;
    let overflow = false;
    for (const segment of segments) {
      const count = Array.from(segment).length;
      if (codePoints + count > 100) { overflow = true; break; }
      kept.push(segment);
      codePoints += count;
    }
    if (!overflow) return kept.join('').trim() || 'งานจาก MyCourseVille';
    while (codePoints > 99 && kept.length) codePoints -= Array.from(kept.pop()).length;
    return (kept.join('').trimEnd() + '…').trim() || 'งานจาก MyCourseVille';
  }

  function decodeCalendarBytes(input, contentType = '') {
    const bytes = input instanceof Uint8Array
      ? input
      : ArrayBuffer.isView(input)
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : new Uint8Array(input || 0);
    if (bytes.byteLength > MAX_FILE_LENGTH) throw new Error('ไฟล์ .ics มีขนาดเกิน 2 MB');
    const charsetMatch = String(contentType || '').match(/charset\s*=\s*["']?([^;"'\s]+)/i);
    const declared = charsetMatch ? charsetMatch[1].trim().toLowerCase() : '';
    const normalize = (value) => {
      if (['tis-620', 'iso-8859-11', 'cp874', 'x-cp874'].includes(value)) return 'windows-874';
      if (['utf8', 'unicode-1-1-utf-8'].includes(value)) return 'utf-8';
      return value;
    };
    const candidates = [...new Set([
      'utf-8',
      ...(declared ? [normalize(declared)] : []),
      'windows-874'
    ])];
    for (const label of candidates) {
      try {
        return new TextDecoder(label, { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
      } catch (error) {
        // Try the next supported charset; UTF-8 is always attempted before legacy Thai.
      }
    }
    throw new Error('ไม่สามารถถอดรหัสอักขระในไฟล์ปฏิทินได้ กรุณาตรวจสอบการเข้ารหัสไฟล์');
  }

  function unfoldLines(input) {
    const physical = String(input || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const logical = [];
    physical.forEach((line) => {
      if (/^[ \t]/.test(line) && logical.length) logical[logical.length - 1] += line.slice(1);
      else logical.push(line);
    });
    return logical;
  }

  function splitOutsideQuotes(value, separator) {
    const parts = [];
    let current = '';
    let quoted = false;
    for (let index = 0; index < value.length; index++) {
      const char = value[index];
      if (char === '"' && value[index - 1] !== '\\') quoted = !quoted;
      if (char === separator && !quoted) { parts.push(current); current = ''; }
      else current += char;
    }
    parts.push(current);
    return parts;
  }

  function decodeText(value) {
    const decoded = String(value || '')
      .replace(/\\[nN]/g, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\');
    return repairWindows874Mojibake(decoded);
  }

  function parseProperty(line) {
    let separator = -1;
    let quoted = false;
    for (let index = 0; index < line.length; index++) {
      const char = line[index];
      if (char === '"' && line[index - 1] !== '\\') quoted = !quoted;
      if (char === ':' && !quoted) { separator = index; break; }
    }
    if (separator < 0) return null;
    const header = splitOutsideQuotes(line.slice(0, separator), ';');
    const name = String(header.shift() || '').trim().toUpperCase();
    if (!name) return null;
    const params = {};
    header.forEach((part) => {
      const equals = part.indexOf('=');
      if (equals < 1) return;
      const key = part.slice(0, equals).trim().toUpperCase();
      let value = part.slice(equals + 1).trim();
      if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
      params[key] = value;
    });
    return { name, params, value: line.slice(separator + 1) };
  }

  const pad = (value) => String(value).padStart(2, '0');
  const dateKey = (year, month, day) => String(year).padStart(4, '0') + '-' + pad(month) + '-' + pad(day);
  const localDateKey = (epoch) => {
    const date = new Date(epoch);
    return dateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
  };

  function wallTimeToEpoch(parts, timeZone) {
    const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    let guess = target;
    for (let attempt = 0; attempt < 5; attempt++) {
      const mapped = {};
      formatter.formatToParts(new Date(guess)).forEach((part) => {
        if (part.type !== 'literal') mapped[part.type] = Number(part.value);
      });
      const represented = Date.UTC(mapped.year, mapped.month - 1, mapped.day, mapped.hour, mapped.minute, mapped.second);
      const delta = target - represented;
      guess += delta;
      if (delta === 0) break;
    }
    return guess;
  }

  function parseDateProperty(property) {
    if (!property) return null;
    const raw = String(property.value || '').trim();
    const isDate = property.params.VALUE === 'DATE' || /^\d{8}$/.test(raw);
    const match = raw.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!match) return null;
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (!year || check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null;
    const wallDate = dateKey(year, month, day);
    if (isDate) return { dueDate: wallDate, iso: '', allDay: true, timeZone: 'DATE', raw };
    const time = raw.match(/^\d{8}T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
    if (!time) return null;
    const parts = { year, month, day, hour: Number(time[1]), minute: Number(time[2]), second: Number(time[3] || 0) };
    if (parts.hour > 23 || parts.minute > 59 || parts.second > 59) return null;
    const isUtc = Boolean(time[4]);
    const timeZone = isUtc ? 'UTC' : String(property.params.TZID || 'local');
    let epoch;
    if (isUtc) epoch = Date.UTC(year, month - 1, day, parts.hour, parts.minute, parts.second);
    else if (property.params.TZID) {
      try { epoch = wallTimeToEpoch(parts, property.params.TZID); }
      catch (error) { throw new Error('ไม่รู้จักเขตเวลาในไฟล์ปฏิทิน: ' + property.params.TZID); }
    } else epoch = new Date(year, month - 1, day, parts.hour, parts.minute, parts.second).getTime();
    return { dueDate: property.params.TZID ? wallDate : localDateKey(epoch), iso: new Date(epoch).toISOString(), allDay: false, timeZone, raw };
  }

  function first(properties, name) { return properties.find((property) => property.name === name) || null; }
  function values(properties, name) { return properties.filter((property) => property.name === name); }

  function hash32(input, seed) {
    let hash = (2166136261 ^ seed) >>> 0;
    const value = String(input);
    for (let index = 0; index < value.length; index++) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); }
    return hash >>> 0;
  }

  function stableTaskId(calendarName, eventKey) {
    const input = 'MedStudyFlow|mycourseville|' + String(calendarName || '') + '|' + String(eventKey || '');
    const hex = [0, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35]
      .map((seed) => hash32(input, seed).toString(16).padStart(8, '0')).join('').split('');
    hex[12] = '5';
    hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
    const value = hex.join('');
    return value.slice(0, 8) + '-' + value.slice(8, 12) + '-' + value.slice(12, 16) + '-' + value.slice(16, 20) + '-' + value.slice(20, 32);
  }

  function buildEvent(properties, calendarName) {
    const summary = decodeText(first(properties, 'SUMMARY')?.value || '').trim();
    const description = decodeText(first(properties, 'DESCRIPTION')?.value || '').trim();
    const dateProperty = first(properties, 'DUE') || first(properties, 'DTSTART') || first(properties, 'DTEND');
    const due = parseDateProperty(dateProperty);
    const start = parseDateProperty(first(properties, 'DTSTART'));
    const end = parseDateProperty(first(properties, 'DTEND'));
    const rawUid = decodeText(first(properties, 'UID')?.value || '').trim();
    const recurrence = first(properties, 'RECURRENCE-ID');
    const fallback = [summary, due?.raw || '', first(properties, 'URL')?.value || ''].join('|');
    const uid = rawUid || ('generated-' + hash32(fallback, 0).toString(16) + hash32(fallback, 0x9e3779b9).toString(16));
    const recurrenceId = recurrence ? String(recurrence.value || '').trim() : '';
    const uidKey = uid + (recurrenceId ? '::' + recurrenceId : '');
    const status = String(first(properties, 'STATUS')?.value || 'CONFIRMED').trim().toUpperCase();
    const lastModified = first(properties, 'LAST-MODIFIED');
    return {
      uid, uidKey, uidSynthetic: !rawUid, recurrenceId,
      summary: summary || 'กิจกรรมจาก myCourseVille',
      description,
      url: String(first(properties, 'URL')?.value || '').trim(),
      dueDate: due?.dueDate || '', dueAt: due?.iso || '', allDay: Boolean(due?.allDay),
      timeZone: due?.timeZone || '', startAt: start?.iso || '', endAt: end?.iso || '',
      lastModified: lastModified ? String(lastModified.value || '').trim() : '',
      status, calendarName: calendarName || ''
    };
  }

  function filterEvents(events, mode = 'upcoming', today = '', query = '') {
    const cutoff = String(today || '');
    const search = String(query || '').trim().toLocaleLowerCase();
    return (Array.isArray(events) ? events : []).map((event, index) => ({ event, index }))
      .filter(({ event }) => {
        const dueDate = String(event?.dueDate || '');
        if (mode === 'past' && (!dueDate || !cutoff || dueDate >= cutoff)) return false;
        if (mode === 'upcoming' && dueDate && cutoff && dueDate < cutoff) return false;
        if (search) {
          const haystack = [event?.summary, event?.description].join(' ').toLocaleLowerCase();
          if (!haystack.includes(search)) return false;
        }
        return true;
      });
  }

  function parseICalendar(input) {
    const text = String(input ?? '');
    if (!text.trim()) throw new Error('ไฟล์ปฏิทินไม่มีข้อมูล');
    if (text.length > MAX_FILE_LENGTH) throw new Error('ไฟล์ .ics มีขนาดเกิน 2 MB');
    const lines = unfoldLines(text);
    if (!lines.some((line) => /^BEGIN:VCALENDAR$/i.test(line.trim()))) throw new Error('ไม่พบโครงสร้าง VCALENDAR ในไฟล์ .ics');
    let calendarName = '';
    let current = null;
    let alarmDepth = 0;
    const events = [];
    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      if (/^BEGIN:VALARM$/i.test(trimmed)) { if (current) alarmDepth++; return; }
      if (/^END:VALARM$/i.test(trimmed)) { if (alarmDepth) alarmDepth--; return; }
      if (/^BEGIN:VEVENT$/i.test(trimmed)) { current = []; alarmDepth = 0; return; }
      if (/^END:VEVENT$/i.test(trimmed)) {
        if (current) events.push(buildEvent(current, calendarName));
        current = null; return;
      }
      if (alarmDepth) return;
      const property = parseProperty(trimmed);
      if (!property) return;
      if (current) current.push(property);
      else if (property.name === 'X-WR-CALNAME') calendarName = decodeText(property.value).trim();
    });
    if (current) throw new Error('ไฟล์ .ics มี VEVENT ที่ปิดไม่สมบูรณ์');
    if (!events.length) throw new Error('ไม่พบกิจกรรม VEVENT ในไฟล์ .ics');
    if (events.length > MAX_EVENTS) throw new Error('ไฟล์มีจำนวนกิจกรรมเกินขีดจำกัด ' + MAX_EVENTS + ' รายการ');
    const unique = new Map();
    events.forEach((event) => {
      const previous = unique.get(event.uidKey);
      if (!previous || String(event.lastModified).localeCompare(String(previous.lastModified)) > 0) unique.set(event.uidKey, event);
    });
    return { calendarName, events: [...unique.values()], eventCount: events.length };
  }

  return Object.freeze({ MAX_FILE_LENGTH, MAX_EVENTS, unfoldLines, decodeText, decodeCalendarBytes, fitTaskTitle, parseDateProperty, parseICalendar, filterEvents, stableTaskId });
});
