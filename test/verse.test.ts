import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchVerse, pickVerse } from "../src/sources/verse.ts";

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
