import { test } from "node:test";
import assert from "node:assert/strict";
import { renderDigestHtml, renderFeed, renderIndex, upsertHistory } from "../src/outputs/rss.ts";
import type { Digest, HistoryEntry } from "../src/types.ts";

const SITE = "https://example.github.io/dev-dispatch/";
const h = (date: string, html = `<p>${date}</p>`): HistoryEntry => ({ date, html });

const digest: Digest = {
  date: "2026-12-03",
  sections: [
    { section: "security", status: "ok", items: [{ id: "a", section: "security", title: "<script>&\"'", context: "CVSS 9.8", url: "https://x/?a=1&b=2" }] },
    { section: "ai", status: "empty", items: [] },
    { section: "trending", status: "unavailable", items: [] },
    { section: "verse", status: "ok", items: [{ id: "v", section: "verse", title: "Psalm 23:1", context: "The LORD is my shepherd; I shall not want.", url: "https://bg/x" }] },
  ],
};

test("upsertHistory replaces the same date", () => {
  const out = upsertHistory([h("2026-12-03", "old"), h("2026-12-02")], h("2026-12-03", "new"));
  assert.deepEqual(out, [h("2026-12-03", "new"), h("2026-12-02")]);
});

test("upsertHistory prepends, sorts newest first, keeps 30", () => {
  const many = Array.from({ length: 30 }, (_, i) => h(`2026-11-${String(i + 1).padStart(2, "0")}`)).reverse();
  const out = upsertHistory(many, h("2026-12-01"));
  assert.equal(out.length, 30);
  assert.equal(out[0].date, "2026-12-01");
  assert.equal(out.at(-1)!.date, "2026-11-02");
});

test("renderDigestHtml has a heading per section, links and status lines", () => {
  const html = renderDigestHtml(digest);
  assert.equal((html.match(/<h3>/g) ?? []).length, 4);
  assert.ok(html.includes("<h3>🔴 Security</h3>"));
  assert.ok(html.includes("<li><em>Nothing new today.</em></li>"));
  assert.ok(html.includes("<li><em>Unavailable today.</em></li>"));
  assert.ok(html.includes('<a href="https://bg/x">Psalm 23:1</a>'));
});

test("renderDigestHtml escapes titles and urls", () => {
  const html = renderDigestHtml(digest);
  assert.ok(html.includes('<a href="https://x/?a=1&amp;b=2">&lt;script&gt;&amp;&quot;&#39;</a>'));
  assert.ok(!html.includes("<script>"));
});

test("renderFeed: one item per history entry with date guid and +0800 pubDate", () => {
  const xml = renderFeed([h("2026-12-03"), h("2026-12-02")], SITE);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.equal((xml.match(/<item>/g) ?? []).length, 2);
  assert.ok(xml.includes('<guid isPermaLink="false">dev-dispatch-2026-12-03</guid>'));
  assert.ok(xml.includes("<pubDate>Thu, 03 Dec 2026 05:47:00 +0800</pubDate>"));
  assert.ok(xml.includes("<title>Dev Dispatch · 2026-12-03</title>"));
  assert.ok(xml.includes(`<link>${SITE}</link>`));
});

test("renderFeed output is well-escaped XML", () => {
  const xml = renderFeed([h("2026-12-03", renderDigestHtml(digest))], SITE);
  assert.ok(!xml.includes("<script"));
  assert.equal(/&(?!(amp|lt|gt|quot|apos|#\d+);)/.test(xml), false);
});

test("renderFeed links each item to its day on the index page", () => {
  const xml = renderFeed([h("2026-12-03")], SITE);
  assert.ok(xml.includes(`<link>${SITE}#2026-12-03</link>`));
});

test("renderIndex has an anchor per day and links the feed", () => {
  const html = renderIndex([h("2026-12-03", "<p>a</p>"), h("2026-12-02", "<p>b</p>")]);
  assert.ok(html.startsWith("<!DOCTYPE html>"));
  assert.ok(html.includes('<section id="2026-12-03">'));
  assert.ok(html.includes('<section id="2026-12-02">'));
  assert.ok(html.includes('<link rel="alternate" type="application/rss+xml" title="Dev Dispatch" href="feed.xml">'));
  assert.ok(html.indexOf("2026-12-03") < html.indexOf("2026-12-02"));
});

test("renderDigestHtml: the verse is a labeled link with no text, for any version", () => {
  const html = renderDigestHtml({
    date: "2026-12-03",
    sections: [{ section: "verse", status: "ok", items: [{ id: "v", section: "verse", title: "John 3:16", context: "ESV PLACEHOLDER TEXT", url: "https://www.esv.org/John+3:16/", version: "ESV" }] }],
  });
  assert.ok(html.includes('<a href="https://www.esv.org/John+3:16/">John 3:16 (ESV)</a>'));
  assert.ok(!html.includes("ESV PLACEHOLDER TEXT"));
});
