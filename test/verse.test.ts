import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchVerse, pickVerse } from "../src/sources/verse.ts";
import { stubFetch } from "./helpers.ts";

const verses = [
  { ref: "Psalm 23:1", text: "The LORD is my shepherd; I shall not want." },
  { ref: "Psalm 119:105", text: "Thy word is a lamp unto my feet, and a light unto my path." },
  { ref: "Luke 1:37", text: "For with God nothing shall be impossible." },
];

test("pickVerse rotates by day of year", () => {
  assert.equal(pickVerse(verses, "2026-01-01").title, "Psalm 23:1");
  assert.equal(pickVerse(verses, "2026-01-02").title, "Psalm 119:105");
  assert.equal(pickVerse(verses, "2026-01-04").title, "Psalm 23:1");
});

test("pickVerse builds the item", () => {
  assert.deepEqual(pickVerse(verses, "2026-01-02"), {
    id: "verse:Psalm 119:105",
    section: "verse",
    title: "Psalm 119:105",
    context: "Thy word is a lamp unto my feet, and a light unto my path.",
    url: "https://www.biblegateway.com/passage/?search=Psalm%20119%3A105&version=KJV",
    version: "KJV",
  });
});

test("data/verses.json has 60+ unique, non-empty entries", () => {
  const data = JSON.parse(readFileSync(new URL("../data/verses.json", import.meta.url), "utf8")) as { ref: string; text: string }[];
  assert.ok(data.length >= 60);
  assert.ok(data.every((v) => v.ref.trim() && v.text.trim()));
  assert.equal(new Set(data.map((v) => v.ref)).size, data.length);
});

test("fetchVerse reads the bundled list", async () => {
  const [item] = await fetchVerse("2026-01-01");
  assert.equal(item.title, "John 3:16");
});

const ESV_TEXT = "ESV PLACEHOLDER TEXT";
const esvOk = () => Response.json({ passages: [`  ${ESV_TEXT}\n`] });

test("fetchVerse with a key returns the ESV text from the API", async () => {
  const calls: { url: string; headers: Headers }[] = [];
  const [item] = await fetchVerse("2026-01-01", { fetchFn: stubFetch({ "api.esv.org": esvOk }, calls as never), key: "k" });
  assert.deepEqual(item, { id: "verse:John 3:16", section: "verse", title: "John 3:16", context: ESV_TEXT, url: "https://www.esv.org/John+3:16/", version: "ESV" });
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://api.esv.org/v3/passage/text/");
  assert.equal(url.searchParams.get("q"), "John 3:16");
  for (const p of ["include-passage-references", "include-verse-numbers", "include-first-verse-numbers", "include-footnotes", "include-headings", "include-short-copyright"]) {
    assert.equal(url.searchParams.get(p), "false", p);
  }
  assert.equal(calls[0].headers.get("Authorization"), "Token k");
});

test("fetchVerse without a key uses KJV and makes no request", async () => {
  const calls: unknown[] = [];
  const [item] = await fetchVerse("2026-01-01", { fetchFn: stubFetch({}, calls as never) });
  assert.equal(item.version, "KJV");
  assert.equal(calls.length, 0);
});

test("fetchVerse falls back to KJV on an API error, and the reason never names the key", async () => {
  const reasons: string[] = [];
  const [item] = await fetchVerse("2026-01-01", { fetchFn: stubFetch({ "api.esv.org": 500 }), key: "SECRET-ESV-KEY", onFallback: (r) => reasons.push(r) });
  assert.equal(item.version, "KJV");
  assert.equal(reasons.length, 1);
  assert.ok(!reasons[0].includes("SECRET-ESV-KEY"));
});

test("fetchVerse falls back to KJV when the API hangs", async () => {
  const [item] = await fetchVerse("2026-01-01", { fetchFn: stubFetch({ "api.esv.org": () => new Promise<Response>(() => {}) }), key: "k", timeoutMs: 50 });
  assert.equal(item.version, "KJV");
});

test("fetchVerse falls back to KJV on an empty passage", async () => {
  const [item] = await fetchVerse("2026-01-01", { fetchFn: stubFetch({ "api.esv.org": { passages: [] } }), key: "k" });
  assert.equal(item.version, "KJV");
});
