import { decodeCalendarBytes, parseICalendar } from "./mcv-icalendar.mjs";

export const MAX_CALENDAR_FEED_BYTES = 2 * 1024 * 1024;
export const CALENDAR_FEED_TIMEOUT_MS = 12000;

const ALLOWED_HOST = (hostname) =>
  hostname === "mycourseville.com" || hostname.endsWith(".mycourseville.com");

export function validateCalendarUrl(raw) {
  const text = String(raw || "").trim();
  if (!text || text.length > 4096) throw new Error("กรุณาระบุ Calendar URL ที่ถูกต้อง");
  let url;
  try { url = new URL(text); } catch { throw new Error("รูปแบบ Calendar URL ไม่ถูกต้อง"); }
  if (url.protocol !== "https:" || !ALLOWED_HOST(url.hostname.toLowerCase()) ||
      url.username || url.password || url.port || url.hash) {
    throw new Error("ลิงก์ต้องเป็น HTTPS จากโดเมน MyCourseVille เท่านั้น");
  }
  return url;
}

export async function fetchCalendarFeed(
  rawUrl,
  etag = null,
  lastModified = null,
  { fetcher = fetch, maxBytes = MAX_CALENDAR_FEED_BYTES, timeoutMs = CALENDAR_FEED_TIMEOUT_MS } = {},
) {
  let url = validateCalendarUrl(rawUrl);
  const headers = {
    Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5",
    "User-Agent": "MedStudyFlow-Calendar-Sync/1.0",
  };
  if (etag) headers["If-None-Match"] = etag;
  if (lastModified) headers["If-Modified-Since"] = lastModified;

  for (let redirectCount = 0; redirectCount <= 2; redirectCount++) {
    let response;
    try {
      response = await fetcher(url.toString(), {
        method: "GET",
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new Error("ไม่สามารถเชื่อมต่อ Calendar Feed ได้ กรุณาตรวจสอบลิงก์หรือเครือข่าย");
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("Location");
      if (!location || redirectCount === 2) {
        throw new Error("Calendar Feed เปลี่ยนเส้นทางเกินขอบเขตที่รองรับ");
      }
      try {
        const next = new URL(location, url);
        validateCalendarUrl(next.toString());
        url = next;
        continue;
      } catch {
        throw new Error("Calendar Feed เปลี่ยนไปยังปลายทางที่ไม่อนุญาต");
      }
    }

    if (response.status === 304) {
      return { notModified: true, etag: etag || "", lastModified: lastModified || "", parsed: null };
    }
    if (!response.ok) {
      throw new Error("MyCourseVille ตอบกลับ HTTP " + response.status + " ขณะอ่าน Calendar Feed");
    }
    const contentLength = Number(response.headers.get("Content-Length") || 0);
    if (contentLength > maxBytes) throw new Error("Calendar Feed มีขนาดเกิน 2 MB");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > maxBytes) throw new Error("Calendar Feed มีขนาดเกิน 2 MB");
    const text = decodeCalendarBytes(bytes, response.headers.get("Content-Type") || "");
    const parsed = parseICalendar(text);
    return {
      notModified: false,
      etag: response.headers.get("ETag") || "",
      lastModified: response.headers.get("Last-Modified") || "",
      parsed,
    };
  }
  throw new Error("ไม่สามารถอ่าน Calendar Feed ได้");
}
