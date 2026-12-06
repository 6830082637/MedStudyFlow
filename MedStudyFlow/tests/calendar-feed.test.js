import test from "node:test";
import assert from "node:assert/strict";
import { fetchCalendarFeed, validateCalendarUrl } from "../supabase/functions/mycourseville-calendar-sync/_shared/calendar-feed.mjs";

const CALENDAR_URL = "https://mycourseville.com/api/calendar.ics";
const SAMPLE_FEED = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "X-WR-CALNAME:Calendar Feed Test",
  "BEGIN:VEVENT",
  "UID:etag-test",
  "SUMMARY:งานทดสอบภาษาไทย",
  "DTSTART;VALUE=DATE:20271210",
  "END:VEVENT",
  "END:VCALENDAR"
].join("\r\n");

test("validates only HTTPS MyCourseVille URLs without credentials, ports, or fragments", () => {
  assert.equal(validateCalendarUrl(CALENDAR_URL).hostname, "mycourseville.com");
  assert.equal(validateCalendarUrl("https://www.mycourseville.com/calendar.ics").hostname, "www.mycourseville.com");
  for (const value of [
    "http://mycourseville.com/calendar.ics",
    "https://evil.example/calendar.ics",
    "https://mycourseville.com.evil.example/calendar.ics",
    "https://user:pass@mycourseville.com/calendar.ics",
    "https://mycourseville.com:8443/calendar.ics",
    "https://mycourseville.com/calendar.ics#fragment",
    ""
  ]) assert.throws(() => validateCalendarUrl(value));
});

test("sends ETag and Last-Modified validators and handles HTTP 304 without parsing a body", async () => {
  let call;
  const result = await fetchCalendarFeed(
    CALENDAR_URL,
    '"calendar-v5"',
    "Sun, 06 Dec 2026 10:00:00 GMT",
    {
      fetcher: async (url, init) => {
        call = { url, init };
        return new Response(null, { status: 304 });
      }
    }
  );
  assert.equal(call.url, CALENDAR_URL);
  assert.equal(call.init.method, "GET");
  assert.equal(call.init.redirect, "manual");
  assert.equal(call.init.headers["If-None-Match"], '"calendar-v5"');
  assert.equal(call.init.headers["If-Modified-Since"], "Sun, 06 Dec 2026 10:00:00 GMT");
  assert.equal(result.notModified, true);
  assert.equal(result.etag, '"calendar-v5"');
  assert.equal(result.lastModified, "Sun, 06 Dec 2026 10:00:00 GMT");
  assert.equal(result.parsed, null);
});

test("parses a 200 feed and returns updated validators with Thai text intact", async () => {
  const result = await fetchCalendarFeed(CALENDAR_URL, null, null, {
    fetcher: async () => new Response(SAMPLE_FEED, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        ETag: '"calendar-v6"',
        "Last-Modified": "Sun, 06 Dec 2026 10:05:00 GMT"
      }
    })
  });
  assert.equal(result.notModified, false);
  assert.equal(result.etag, '"calendar-v6"');
  assert.equal(result.lastModified, "Sun, 06 Dec 2026 10:05:00 GMT");
  assert.equal(result.parsed.events.length, 1);
  assert.equal(result.parsed.events[0].summary, "งานทดสอบภาษาไทย");
});

test("follows bounded HTTPS redirects within MyCourseVille only", async () => {
  const requests = [];
  const result = await fetchCalendarFeed(CALENDAR_URL, null, null, {
    fetcher: async (url) => {
      requests.push(url);
      if (requests.length === 1) {
        return new Response(null, { status: 302, headers: { Location: "https://www.mycourseville.com/calendar/next.ics" } });
      }
      return new Response(SAMPLE_FEED, { status: 200, headers: { "Content-Type": "text/calendar; charset=utf-8" } });
    }
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[1], "https://www.mycourseville.com/calendar/next.ics");
  assert.equal(result.parsed.events[0].uid, "etag-test");
});

test("rejects redirects outside MyCourseVille and more than two redirect hops", async () => {
  let calls = 0;
  await assert.rejects(
    fetchCalendarFeed(CALENDAR_URL, null, null, {
      fetcher: async () => {
        calls++;
        return new Response(null, { status: 302, headers: { Location: "https://evil.example/steal" } });
      }
    }),
    /ปลายทางที่ไม่อนุญาต/
  );
  assert.equal(calls, 1);

  calls = 0;
  await assert.rejects(
    fetchCalendarFeed(CALENDAR_URL, null, null, {
      fetcher: async () => {
        calls++;
        return new Response(null, { status: 302, headers: { Location: "/next-" + calls + ".ics" } });
      }
    }),
    /เกินขอบเขต/
  );
  assert.equal(calls, 3);
});

test("rejects declared or actual feed bodies larger than the configured limit", async () => {
  await assert.rejects(
    fetchCalendarFeed(CALENDAR_URL, null, null, {
      maxBytes: 16,
      fetcher: async () => new Response(SAMPLE_FEED, {
        status: 200,
        headers: { "Content-Type": "text/calendar", "Content-Length": "17" }
      })
    }),
    /2 MB/
  );
  await assert.rejects(
    fetchCalendarFeed(CALENDAR_URL, null, null, {
      maxBytes: 16,
      fetcher: async () => new Response(SAMPLE_FEED, {
        status: 200,
        headers: { "Content-Type": "text/calendar" }
      })
    }),
    /2 MB/
  );
});

test("does not leak the private feed URL when the request fails", async () => {
  await assert.rejects(
    fetchCalendarFeed(CALENDAR_URL, null, null, {
      fetcher: async () => { throw new Error("private request detail"); }
    }),
    (error) => {
      assert.equal(error.message.includes(CALENDAR_URL), false);
      assert.equal(error.message.includes("private request detail"), false);
      return true;
    }
  );
});
