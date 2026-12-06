import { decodeCalendarBytes, parseICalendar, stableTaskId, toTaskRow, selectEventsForSync } from "./_shared/mcv-icalendar.mjs";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-mcv-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const MAX_FEED_BYTES = 2 * 1024 * 1024;
const BATCH_SIZE = 150;
const ALLOWED_HOST = (hostname: string) =>
  hostname === "mycourseville.com" || hostname.endsWith(".mycourseville.com");

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}
function envObject(name: string): Record<string, string> {
  try { return JSON.parse(Deno.env.get(name) || "{}"); } catch { return {}; }
}
const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
const SECRET_KEYS = envObject("SUPABASE_SECRET_KEYS");
const PUBLISHABLE_KEYS = envObject("SUPABASE_PUBLISHABLE_KEYS");
const SERVICE_KEY = SECRET_KEYS.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const PUBLISHABLE_KEY = PUBLISHABLE_KEYS.default || Deno.env.get("SUPABASE_ANON_KEY") || "";

function adminHeaders(extra: Record<string, string> = {}) {
  const headers: Record<string, string> = {
    apikey: SERVICE_KEY, "Content-Type": "application/json", ...extra,
  };
  if (SERVICE_KEY.split(".").length === 3) headers.Authorization = "Bearer " + SERVICE_KEY;
  return headers;
}
async function adminRequest(path: string, init: RequestInit = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("ยังไม่ได้ตั้งค่า Supabase ฝั่งเซิร์ฟเวอร์");
  const response = await fetch(SUPABASE_URL + path, {
    ...init,
    headers: { ...adminHeaders(), ...(init.headers as Record<string, string> || {}) },
  });
  const text = await response.text();
  let parsed: unknown = null;
  if (text) { try { parsed = JSON.parse(text); } catch { parsed = text; } }
  if (!response.ok) {
    const detail = parsed && typeof parsed === "object" && "message" in parsed
      ? String((parsed as { message: unknown }).message) : "Supabase request failed";
    throw new Error("ฐานข้อมูลปฏิเสธคำขอ: " + detail.slice(0, 220));
  }
  return parsed;
}
async function rpc(name: string, body: Record<string, unknown>) {
  return adminRequest("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(body) });
}
async function authenticateUser(request: Request) {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token || !SUPABASE_URL || !PUBLISHABLE_KEY) return null;
  const response = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: PUBLISHABLE_KEY, Authorization: "Bearer " + token },
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && typeof user.id === "string" ? user : null;
}
function validateCalendarUrl(raw: unknown) {
  const text = String(raw || "").trim();
  if (!text || text.length > 4096) throw new Error("กรุณาระบุ Calendar URL ที่ถูกต้อง");
  let url: URL;
  try { url = new URL(text); } catch { throw new Error("รูปแบบ Calendar URL ไม่ถูกต้อง"); }
  if (url.protocol !== "https:" || !ALLOWED_HOST(url.hostname.toLowerCase()) ||
      url.username || url.password || url.port || url.hash) {
    throw new Error("ลิงก์ต้องเป็น HTTPS จากโดเมน MyCourseVille เท่านั้น");
  }
  return url;
}
async function fetchCalendarFeed(rawUrl: string, etag?: string | null, lastModified?: string | null) {
  let url = validateCalendarUrl(rawUrl);
  const headers: Record<string, string> = {
    Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5",
    "User-Agent": "MedStudyFlow-Calendar-Sync/1.0",
  };
  if (etag) headers["If-None-Match"] = etag;
  if (lastModified) headers["If-Modified-Since"] = lastModified;
  for (let redirectCount = 0; redirectCount <= 2; redirectCount++) {
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method: "GET", headers, redirect: "manual", signal: AbortSignal.timeout(12000),
      });
    } catch {
      throw new Error("ไม่สามารถเชื่อมต่อ Calendar Feed ได้ กรุณาตรวจสอบลิงก์หรือเครือข่าย");
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("Location");
      if (!location || redirectCount === 2) throw new Error("Calendar Feed เปลี่ยนเส้นทางเกินขอบเขตที่รองรับ");
      try {
        const next = new URL(location, url);
        if (next.protocol !== "https:" || !ALLOWED_HOST(next.hostname.toLowerCase()) ||
            next.username || next.password || next.port || next.hash) throw new Error("redirect");
        url = next;
        continue;
      } catch {
        throw new Error("Calendar Feed เปลี่ยนไปยังปลายทางที่ไม่อนุญาต");
      }
    }
    if (response.status === 304) return {
      notModified: true, etag: etag || "", lastModified: lastModified || "", parsed: null,
    };
    if (!response.ok) throw new Error("MyCourseVille ตอบกลับ HTTP " + response.status + " ขณะอ่าน Calendar Feed");
    const contentLength = Number(response.headers.get("Content-Length") || 0);
    if (contentLength > MAX_FEED_BYTES) throw new Error("Calendar Feed มีขนาดเกิน 2 MB");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > MAX_FEED_BYTES) throw new Error("Calendar Feed มีขนาดเกิน 2 MB");
    const text = decodeCalendarBytes(bytes, response.headers.get("Content-Type") || "");
    const parsed = parseICalendar(text);
    return {
      notModified: false, etag: response.headers.get("ETag") || "",
      lastModified: response.headers.get("Last-Modified") || "", parsed,
    };
  }
  throw new Error("ไม่สามารถอ่าน Calendar Feed ได้");
}
async function getConnection(userId: string) {
  const query = new URLSearchParams({
    select: "user_id,feed_secret_id,calendar_name,default_subject_id,selected_event_keys,auto_include_new_events,enabled,etag,feed_last_modified,last_synced_at,last_success_at,last_error,last_event_count",
    user_id: "eq." + userId, limit: "1",
  });
  const rows = await adminRequest("/rest/v1/mycourseville_calendar_connections?" + query.toString()) as Record<string, unknown>[];
  return rows?.[0] || null;
}
async function getFeedConfig(userId: string) {
  const result = await rpc("mcv_read_calendar_feed", { p_user_id: userId });
  const data = Array.isArray(result) ? result[0] : result;
  if (!data || typeof data !== "object" || !("feed_url" in data)) throw new Error("ไม่พบ Calendar URL ที่เชื่อมต่อไว้");
  return data as {
    feed_url: string; calendar_name: string; default_subject_id: string | null;
    selected_event_keys: string[]; auto_include_new_events: boolean;
    etag: string | null; feed_last_modified: string | null;
  };
}
async function updateConnection(userId: string, fields: Record<string, unknown>) {
  const query = new URLSearchParams({ user_id: "eq." + userId });
  await adminRequest("/rest/v1/mycourseville_calendar_connections?" + query.toString(), {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ...fields, updated_at: new Date().toISOString() }),
  });
}
function bangkokDate(now: Date) {
  const parts: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now)) if (part.type !== "literal") parts[part.type] = part.value;
  return parts.year + "-" + parts.month + "-" + parts.day;
}
function previewEvents(parsed: ReturnType<typeof parseICalendar>, selected: string[] = []) {
  const selectedSet = new Set(selected);
  return parsed.events.map((event) => ({
    uidKey: event.uidKey,
    summary: event.summary,
    description: event.description.slice(0, 1200),
    dueDate: event.dueDate, dueAt: event.dueAt, allDay: event.allDay,
    timeZone: event.timeZone, status: event.status,
    selected: selectedSet.has(event.uidKey),
  }));
}
async function upsertTasks(
  userId: string,
  parsed: ReturnType<typeof parseICalendar>,
  connection: Record<string, unknown>,
  now: Date,
) {
  const calendarName = String(connection.calendar_name || parsed.calendarName || "MyCourseVille");
  const selectedKeys = Array.isArray(connection.selected_event_keys) ? connection.selected_event_keys.map(String) : [];
  const autoIncludeNew = connection.auto_include_new_events === true;
  const events = selectEventsForSync(parsed.events, selectedKeys, autoIncludeNew, bangkokDate(now));
  const autoIncludedKeys = autoIncludeNew
    ? events.filter((event) => !selectedKeys.includes(event.uidKey)).map((event) => event.uidKey)
    : [];
  const ids = events.map((event) => stableTaskId(calendarName, event.uidKey));
  const rows: Record<string, unknown>[] = [];
  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    const batchIds = ids.slice(start, start + BATCH_SIZE);
    const query = new URLSearchParams({
      select: "*", user_id: "eq." + userId, id: "in.(" + batchIds.join(",") + ")",
    });
    const existingRows = await adminRequest("/rest/v1/tasks?" + query.toString()) as Record<string, unknown>[];
    const byId = new Map((existingRows || []).map((row) => [String(row.id), row]));
    for (let index = start; index < Math.min(start + BATCH_SIZE, events.length); index++) {
      const row = toTaskRow(
        events[index], calendarName, userId, byId.get(ids[index]),
        String(connection.default_subject_id || "") || null, now,
      );
      if (row) rows.push(row);
    }
  }
  let written = 0;
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    await adminRequest("/rest/v1/tasks?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(batch),
    });
    written += batch.length;
  }
  return {
    totalFeedEvents: parsed.events.length,
    selectedEvents: events.length,
    tasks: written,
    autoIncludedKeys,
    calendarName,
  };
}
async function syncOneUser(userId: string, prefetched?: Awaited<ReturnType<typeof fetchCalendarFeed>>) {
  const connection = await getConnection(userId);
  if (!connection || connection.enabled !== true) throw new Error("ยังไม่ได้เปิดใช้งานการเชื่อมต่อปฏิทิน");
  try {
    const feed = await getFeedConfig(userId);
    const fetched = prefetched || await fetchCalendarFeed(
      feed.feed_url, String(connection.etag || "") || null,
      String(connection.feed_last_modified || "") || null,
    );
    const now = new Date();
    if (fetched.notModified) {
      await updateConnection(userId, {
        last_synced_at: now.toISOString(), last_success_at: now.toISOString(), last_error: null,
      });
      return { notModified: true, selectedEvents: Number(connection.last_event_count || 0), syncedAt: now.toISOString() };
    }
    if (!fetched.parsed) throw new Error("Calendar Feed ไม่มีข้อมูลที่อ่านได้");
    const calendarName = String(connection.calendar_name || fetched.parsed.calendarName || "MyCourseVille");
    const result = await upsertTasks(userId, fetched.parsed, { ...connection, calendar_name: calendarName }, now);
    const persistentKeys = [...new Set([
      ...(Array.isArray(connection.selected_event_keys) ? connection.selected_event_keys.map(String) : []),
      ...result.autoIncludedKeys,
    ])].slice(0, 2000);
    await updateConnection(userId, {
      calendar_name: calendarName,
      selected_event_keys: persistentKeys,
      etag: fetched.etag || null,
      feed_last_modified: fetched.lastModified || null,
      last_synced_at: now.toISOString(),
      last_success_at: now.toISOString(),
      last_error: null,
      last_event_count: result.selectedEvents,
    });
    return { notModified: false, ...result, syncedAt: now.toISOString() };
  } catch (error) {
    const message = String(error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการซิงก์").slice(0, 240);
    await updateConnection(userId, { last_synced_at: new Date().toISOString(), last_error: message });
    throw new Error(message);
  }
}
async function getPublicStatus(userId: string) {
  const connection = await getConnection(userId);
  if (!connection) return { connected: false };
  return {
    connected: connection.enabled === true,
    calendarName: connection.calendar_name || "ปฏิทิน MyCourseVille",
    defaultSubjectId: connection.default_subject_id || "",
    selectedEventCount: Array.isArray(connection.selected_event_keys) ? connection.selected_event_keys.length : 0,
    autoIncludeNewEvents: connection.auto_include_new_events === true,
    lastSyncedAt: connection.last_synced_at || null,
    lastSuccessAt: connection.last_success_at || null,
    lastError: connection.last_error || null,
    eventCount: Number(connection.last_event_count || 0),
    intervalMinutes: 5,
  };
}
async function buildPreview(userId: string, requestedUrl?: string) {
  let feedUrl = requestedUrl;
  let selected: string[] = [];
  let autoIncludeNewEvents = false;
  let calendarName = "";
  if (!feedUrl) {
    const connection = await getConnection(userId);
    if (!connection?.enabled) throw new Error("ยังไม่ได้เชื่อมต่อ Calendar URL");
    const config = await getFeedConfig(userId);
    feedUrl = config.feed_url;
    selected = config.selected_event_keys || [];
    autoIncludeNewEvents = config.auto_include_new_events === true;
    calendarName = String(config.calendar_name || "");
  } else {
    feedUrl = validateCalendarUrl(feedUrl).toString();
  }
  const fetched = await fetchCalendarFeed(feedUrl);
  if (!fetched.parsed) throw new Error("ไม่สามารถอ่านรายการปฏิทินได้");
  calendarName = calendarName || fetched.parsed.calendarName || "MyCourseVille";
  return {
    ok: true, calendarName, events: previewEvents(fetched.parsed, selected),
    selectedEventKeys: selected, autoIncludeNewEvents,
    eventCount: fetched.parsed.events.length,
  };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SERVICE_KEY || !PUBLISHABLE_KEY || !SUPABASE_URL) return json({ error: "บริการซิงก์ยังตั้งค่าไม่ครบ" }, 503);

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: "คำขอไม่ถูกต้อง" }, 400); }
  const action = String(body.action || "");

  try {
    if (action === "poll") {
      const suppliedSecret = request.headers.get("x-mcv-cron-secret") || "";
      if (!suppliedSecret || !await rpc("mcv_check_cron_secret", { p_candidate: suppliedSecret })) {
        return json({ error: "Unauthorized" }, 401);
      }
      const rows = await adminRequest("/rest/v1/mycourseville_calendar_connections?select=user_id&enabled=eq.true") as { user_id: string }[];
      let succeeded = 0, checked = 0;
      for (const row of rows || []) {
        checked++;
        try { await syncOneUser(row.user_id); succeeded++; } catch { /* per-user error is stored */ }
      }
      return json({ ok: true, checked, succeeded });
    }

    const user = await authenticateUser(request);
    if (!user) return json({ error: "กรุณาเข้าสู่ระบบ MedStudyFlow Cloud ก่อน" }, 401);
    const userId = String(user.id);

    if (action === "status") return json({ ok: true, connection: await getPublicStatus(userId) });
    if (action === "preview") {
      const requestedUrl = String(body.feedUrl || "").trim() || undefined;
      return json(await buildPreview(userId, requestedUrl));
    }
    if (action === "connect") {
      const feedUrl = validateCalendarUrl(body.feedUrl).toString();
      const preflight = await fetchCalendarFeed(feedUrl);
      if (!preflight.parsed) throw new Error("ไม่สามารถตรวจสอบ Calendar Feed ได้");
      const allKeys = new Set(preflight.parsed.events.map((event) => event.uidKey));
      const selectedKeys = Array.isArray(body.selectedEventKeys)
        ? [...new Set(body.selectedEventKeys.map((key) => String(key)).filter((key) => key.length > 0 && key.length <= 500))]
        : [];
      if (!selectedKeys.length || selectedKeys.length > 2000 || selectedKeys.some((key) => !allKeys.has(key))) {
        throw new Error("กรุณาเลือกกิจกรรมในตัวอย่างปฏิทินอย่างน้อย 1 รายการก่อนเชื่อมต่อ");
      }
      await rpc("mcv_store_calendar_connection", {
        p_user_id: userId,
        p_feed_url: feedUrl,
        p_publishable_key: PUBLISHABLE_KEY,
        p_calendar_name: preflight.parsed.calendarName || "MyCourseVille",
        p_default_subject_id: String(body.defaultSubjectId || "") || null,
        p_selected_event_keys: selectedKeys,
        p_auto_include_new_events: body.autoIncludeNewEvents === true,
      });
      const sync = await syncOneUser(userId, preflight);
      return json({ ok: true, connection: await getPublicStatus(userId), sync });
    }
    if (action === "sync") {
      const sync = await syncOneUser(userId);
      return json({ ok: true, connection: await getPublicStatus(userId), sync });
    }
    if (action === "set-selection") {
      const selectedKeys = Array.isArray(body.selectedEventKeys)
        ? [...new Set(body.selectedEventKeys.map((key) => String(key)).filter((key) => key.length > 0 && key.length <= 500))]
        : [];
      if (!selectedKeys.length || selectedKeys.length > 2000) throw new Error("กรุณาเลือกกิจกรรมอย่างน้อย 1 รายการ");
      await rpc("mcv_set_calendar_selection", {
        p_user_id: userId,
        p_selected_event_keys: selectedKeys,
        p_auto_include_new_events: body.autoIncludeNewEvents === true,
        p_default_subject_id: String(body.defaultSubjectId || "") || null,
      });
      const sync = await syncOneUser(userId);
      return json({ ok: true, connection: await getPublicStatus(userId), sync });
    }
    if (action === "disconnect") {
      await rpc("mcv_remove_calendar_connection", { p_user_id: userId });
      return json({ ok: true, connection: { connected: false } });
    }
    return json({ error: "ไม่รู้จักคำสั่งนี้" }, 400);
  } catch (error) {
    const message = String(error instanceof Error ? error.message : "เกิดข้อผิดพลาด").slice(0, 300);
    return json({ error: message }, 400);
  }
});
