import { test } from "node:test";
import assert from "node:assert/strict";
import { postDiscord, renderDiscord } from "../src/outputs/discord.ts";
import type { Digest, Item, SectionId } from "../src/types.ts";
import { stubFetch } from "./helpers.ts";

const item = (section: SectionId, title: string, context = "ctx", url = "https://example.com/a"): Item => ({
  id: title,
  section,
  title,
  context,
  url,
});

const digest: Digest = {
  date: "2026-12-03",
  sections: [
    { section: "security", status: "ok", items: [item("security", "CVE-1 Chrome bug", "CVSS 9.6 · Chrome")] },
    { section: "ai", status: "empty", items: [] },
    { section: "trending", status: "unavailable", items: [] },
    { section: "verse", status: "ok", items: [item("verse", "Psalm 23:1", "The LORD is my shepherd; I shall not want.", "https://bg/x")] },
  ],
};

const HOOK = "https://discord.com/api/webhooks/123/SECRET-TOKEN";

test("renderDiscord: header and four embeds in section order", () => {
  const p = renderDiscord(digest);
  assert.equal(p.content, "📰 **Dev Dispatch** · Thu, Dec 3");
  assert.deepEqual(p.embeds.map((e) => e.title), ["🔴 Security", "🤖 AI", "⭐ GitHub Trending", "📖 Verse of the Day"]);
});

test("renderDiscord: item, verse and status lines", () => {
  const [sec, ai, trend, verse] = renderDiscord(digest).embeds;
  assert.equal(sec.description, "• [CVE-1 Chrome bug](https://example.com/a) · CVSS 9.6 · Chrome");
  assert.equal(ai.description, "_Nothing new today._");
  assert.equal(trend.description, "_Unavailable today._");
  assert.equal(verse.description, '[Psalm 23:1](https://bg/x) "The LORD is my shepherd; I shall not want."');
});

test("renderDiscord escapes Markdown in titles and keeps the link intact", () => {
  const d: Digest = { ...digest, sections: [{ section: "security", status: "ok", items: [item("security", "Fix [CVE] in *core* _x_ <x>", "a*b")] }] };
  const desc = renderDiscord(d).embeds[0].description;
  assert.equal(desc, "• [Fix \\[CVE\\] in \\*core\\* \\_x\\_ <x>](https://example.com/a) · a\\*b");
});

test("renderDiscord encodes parentheses in urls", () => {
  const d: Digest = { ...digest, sections: [{ section: "ai", status: "ok", items: [item("ai", "t", "c", "https://en.wikipedia.org/wiki/Foo_(bar)")] }] };
  assert.ok(renderDiscord(d).embeds[0].description.includes("(https://en.wikipedia.org/wiki/Foo_%28bar%29)"));
});

test("renderDiscord stays inside Discord limits with huge items", () => {
  const long = "x".repeat(300);
  const url = "https://example.com/" + "p".repeat(200);
  const full = (section: SectionId) => ({ section, status: "ok" as const, items: Array.from({ length: 5 }, (_, i) => item(section, long + i, long, url)) });
  const d: Digest = { date: "2026-12-03", sections: [full("security"), full("ai"), full("trending"), { section: "verse", status: "ok", items: [item("verse", "Ref", long, url)] }] };
  const p = renderDiscord(d);
  for (const e of p.embeds) assert.ok(e.description.length <= 4096);
  const total = p.content.length + p.embeds.reduce((n, e) => n + e.title.length + e.description.length, 0);
  assert.ok(total <= 6000, `total ${total}`);
  assert.ok(p.embeds[0].description.includes("…"));
});

test("postDiscord posts JSON with wait=true", async () => {
  const calls: Parameters<typeof stubFetch>[1] = [];
  await postDiscord(stubFetch({ "discord.com": () => new Response(null, { status: 204 }) }, calls), HOOK, renderDiscord(digest));
  assert.equal(calls![0].method, "POST");
  assert.equal(calls![0].url, HOOK + "?wait=true");
  assert.equal(calls![0].headers.get("content-type"), "application/json");
  assert.equal(JSON.parse(calls![0].body!).embeds.length, 4);
});

test("postDiscord error names the status and never the webhook url", async () => {
  await assert.rejects(postDiscord(stubFetch({ "discord.com": 500 }), HOOK, renderDiscord(digest)), (err: Error) => {
    assert.match(err.message, /500/);
    assert.ok(!err.message.includes("SECRET-TOKEN"));
    return true;
  });
});

test("postDiscord network error never leaks the webhook url", async () => {
  const boom = (async () => {
    throw new TypeError(`fetch failed for ${HOOK}`);
  }) as typeof fetch;
  await assert.rejects(postDiscord(boom, HOOK, renderDiscord(digest)), (err: Error) => !err.message.includes("SECRET-TOKEN"));
});

test("postDiscord retries once after a 429", async () => {
  let n = 0;
  const route = () => (++n === 1 ? Response.json({ retry_after: 0.01 }, { status: 429 }) : new Response(null, { status: 204 }));
  await postDiscord(stubFetch({ "discord.com": route }), HOOK, renderDiscord(digest));
  assert.equal(n, 2);
});

test("renderDiscord never cuts a long verse", () => {
  const text = "And he said unto me, My grace is sufficient for thee: for my strength is made perfect in weakness. Most gladly therefore will I rather glory in my infirmities, that the power of Christ may rest upon me.";
  const d: Digest = { ...digest, sections: [{ section: "verse", status: "ok", items: [item("verse", "2 Corinthians 12:9", text, "https://bg/x")] }] };
  assert.ok(renderDiscord(d).embeds[0].description.endsWith('upon me."'));
});

test("renderDiscord: an ESV verse is labeled and carries the Crossway notice; KJV is labeled without one", () => {
  const verse = (version: "ESV" | "KJV"): Digest => ({
    date: "2026-12-03",
    sections: [{ section: "verse", status: "ok", items: [{ id: "v", section: "verse", title: "John 3:16", context: "ESV PLACEHOLDER TEXT", url: "https://www.esv.org/John+3:16/", version }] }],
  });
  const [esv] = renderDiscord(verse("ESV")).embeds;
  assert.equal(esv.description, '[John 3:16 (ESV)](https://www.esv.org/John+3:16/) "ESV PLACEHOLDER TEXT"');
  assert.equal(esv.footer?.text, "Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.");
  const [kjv] = renderDiscord(verse("KJV")).embeds;
  assert.ok(kjv.description.startsWith("[John 3:16 (KJV)]"));
  assert.equal(kjv.footer, undefined);
});
