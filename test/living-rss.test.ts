import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRss } from "../src/sources/living/rss.ts";
import { fixtureText } from "./helpers.ts";

test("parseRss: GMA feed with CDATA titles and img-wrapped summaries", () => {
  const items = parseRss(fixtureText("living/gma.xml"));
  assert.equal(items.length, 3);
  assert.equal(items[0].title, "Over P3/liter diesel price rollback, up to P0.40/liter gasoline hike seen next week");
  assert.equal(items[0].link, "https://www.gmanetwork.com/news/money/companies/1012308/over-p3-liter-diesel-price-rollback-up-to-p0-40-liter-gasoline-hike-seen-next-week/story/");
  assert.equal(items[0].published?.toISOString(), "2026-12-11T02:01:28.000Z");
  assert.ok(items[0].summary.startsWith("Motorists should expect"));
  assert.ok(!items[0].summary.includes("<img"));
});

test("parseRss: double-escaped entities in Philstar summaries decode to text", () => {
  const [item] = parseRss(fixtureText("living/philstar.xml"));
  assert.ok(item.summary.includes("investment net inflows"));
  assert.ok(item.summary.includes("last year’s level"));
  assert.ok(!item.summary.includes("&"));
});

test("parseRss: an HTML page is not a feed", () => {
  assert.deepEqual(parseRss("<html><body>oops</body></html>"), []);
});

test("parseRss: an item without a pubDate has published null", () => {
  const [item] = parseRss("<rss><channel><item><title>A &amp; B</title><link>https://x/</link></item></channel></rss>");
  assert.equal(item.title, "A & B");
  assert.equal(item.published, null);
  assert.equal(item.summary, "");
});
