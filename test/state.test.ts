import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isFresh, loadSeen, pruneSeen, recordSeen, saveSeen } from "../src/state.ts";
import type { Item, SectionId, SeenEntry } from "../src/types.ts";

const TODAY = "2026-12-03";
const item = (id: string, section: SectionId): Item => ({ id, section, title: id, context: "", url: "https://x" });
const seen = (id: string, section: SectionId, date: string): SeenEntry => ({ id, section, date });

test("isFresh: unseen id is fresh", () => {
  assert.equal(isFresh(item("a", "ai"), [], TODAY), true);
});

test("isFresh: ai item seen 3 days ago is not fresh", () => {
  assert.equal(isFresh(item("a", "ai"), [seen("a", "ai", "2026-11-30")], TODAY), false);
});

test("isFresh: trending item seen 8 days ago is fresh again", () => {
  assert.equal(isFresh(item("r", "trending"), [seen("r", "trending", "2026-11-25")], TODAY), true);
});

test("isFresh: trending item seen 7 days ago is still not fresh", () => {
  assert.equal(isFresh(item("r", "trending"), [seen("r", "trending", "2026-11-26")], TODAY), false);
});

test("isFresh: item first shown today stays fresh (same-day re-run)", () => {
  assert.equal(isFresh(item("a", "security"), [seen("a", "security", TODAY)], TODAY), true);
});

test("isFresh: verse is always fresh", () => {
  assert.equal(isFresh(item("v", "verse"), [seen("v", "verse", "2026-12-02")], TODAY), true);
});

test("recordSeen keeps original date and adds new ids with today", () => {
  const out = recordSeen([seen("a", "ai", "2026-12-01")], [item("a", "ai"), item("b", "ai")], TODAY);
  assert.deepEqual(out.find((e) => e.id === "a"), seen("a", "ai", "2026-12-01"));
  assert.deepEqual(out.find((e) => e.id === "b"), seen("b", "ai", TODAY));
  assert.equal(out.length, 2);
});

test("pruneSeen drops entries past their section window", () => {
  const out = pruneSeen(
    [
      seen("s31", "security", "2026-11-02"),
      seen("s30", "security", "2026-11-03"),
      seen("t8", "trending", "2026-11-25"),
      seen("t7", "trending", "2026-11-26"),
    ],
    TODAY,
  );
  assert.deepEqual(out.map((e) => e.id).sort(), ["s30", "t7"]);
});

test("loadSeen on a missing file returns []", () => {
  assert.deepEqual(loadSeen(join(tmpdir(), "does-not-exist-seen.json")), []);
});

test("saveSeen writes sorted JSON with a trailing newline and loads back", () => {
  const path = join(mkdtempSync(join(tmpdir(), "seen-")), "seen.json");
  const entries = [seen("b", "ai", TODAY), seen("a", "ai", TODAY), seen("z", "ai", "2026-12-01")];
  saveSeen(path, entries);
  const raw = readFileSync(path, "utf8");
  assert.ok(raw.endsWith("\n"));
  assert.deepEqual(loadSeen(path).map((e) => e.id), ["z", "a", "b"]);
});

test("recordSeen restamps an expired entry so a re-shown item is hidden again", () => {
  const out = pruneSeen(recordSeen([seen("r", "trending", "2026-11-25")], [item("r", "trending")], TODAY), TODAY);
  assert.deepEqual(out, [seen("r", "trending", TODAY)]);
});

test("isFresh: a sticky living line is always fresh, even if seen yesterday", () => {
  const sticky: Item = { ...item("fx", "living"), sticky: true };
  assert.equal(isFresh(sticky, [seen("fx", "living", "2026-12-02")], TODAY), true);
});

test("recordSeen: sticky items are never recorded", () => {
  const sticky: Item = { ...item("fx", "living"), sticky: true };
  assert.deepEqual(recordSeen([], [sticky, item("news:a", "living")], TODAY), [seen("news:a", "living", TODAY)]);
});
