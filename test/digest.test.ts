import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDigest, MAX_ITEMS, networkFailed, type SourceFn } from "../src/digest.ts";
import type { Digest, Item, SectionId } from "../src/types.ts";

const TODAY = "2026-12-03";
const mk = (section: SectionId, n: number): Item[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${section}-${i}`, section, title: `t${i}`, context: "", url: "https://x" }));
const ok = (items: Item[], delay = 0): SourceFn => () => new Promise((r) => setTimeout(() => r(items), delay));
const fail: SourceFn = () => Promise.reject(new Error("boom"));
const hang: SourceFn = () => new Promise(() => {});

const sources = (over: Partial<Record<SectionId, SourceFn>> = {}): Record<SectionId, SourceFn> => ({
  security: ok(mk("security", 2), 15),
  ai: ok(mk("ai", 2), 5),
  trending: ok(mk("trending", 2)),
  living: ok(mk("living", 2)),
  verse: ok(mk("verse", 1)),
  ...over,
});

test("MAX_ITEMS matches the spec", () => {
  assert.deepEqual(MAX_ITEMS, { security: 5, ai: 5, trending: 5, living: 9, verse: 1 });
});

test("sections come back in fixed order regardless of resolve order", async () => {
  const d = await buildDigest(sources(), [], TODAY);
  assert.equal(d.date, TODAY);
  assert.deepEqual(d.sections.map((s) => s.section), ["security", "ai", "trending", "living", "verse"]);
  assert.ok(d.sections.every((s) => s.status === "ok"));
});

test("a throwing source is unavailable, others unaffected", async () => {
  const d = await buildDigest(sources({ ai: fail }), [], TODAY);
  assert.deepEqual(d.sections[1], { section: "ai", status: "unavailable", items: [] });
  assert.equal(d.sections[0].items.length, 2);
});

test("a hanging source is unavailable after the timeout", async () => {
  const d = await buildDigest(sources({ trending: hang }), [], TODAY, 20);
  assert.equal(d.sections[2].status, "unavailable");
});

test("all items already seen gives empty", async () => {
  const seen = mk("ai", 2).map((i) => ({ id: i.id, section: i.section, date: "2026-12-01" }));
  const d = await buildDigest(sources(), seen, TODAY);
  assert.deepEqual(d.sections[1], { section: "ai", status: "empty", items: [] });
});

test("seven fresh items get capped to 5 in source order", async () => {
  const d = await buildDigest(sources({ security: ok(mk("security", 7)) }), [], TODAY);
  assert.deepEqual(d.sections[0].items.map((i) => i.id), ["security-0", "security-1", "security-2", "security-3", "security-4"]);
});

test("seen items are skipped before the cap, so later fresh ones fill in", async () => {
  const seen = [{ id: "security-0", section: "security" as const, date: "2026-12-01" }];
  const d = await buildDigest(sources({ security: ok(mk("security", 7)) }), seen, TODAY);
  assert.equal(d.sections[0].items[0].id, "security-1");
  assert.equal(d.sections[0].items.length, 5);
});

test("networkFailed only when security, ai and trending are all unavailable", () => {
  const d = (s: string[]): Digest => ({
    date: TODAY,
    sections: (["security", "ai", "trending", "verse"] as SectionId[]).map((section, i) => ({
      section,
      status: s[i] as "ok" | "empty" | "unavailable",
      items: [],
    })),
  });
  assert.equal(networkFailed(d(["unavailable", "unavailable", "unavailable", "ok"])), true);
  assert.equal(networkFailed(d(["unavailable", "empty", "unavailable", "ok"])), false);
});

test("onError hears which source failed and why", async () => {
  const heard: string[] = [];
  await buildDigest(sources({ ai: fail }), [], TODAY, 15000, (s, e) => heard.push(`${s}: ${(e as Error).message}`));
  assert.deepEqual(heard, ["ai: boom"]);
});

test("security: KEV capped at 2, stack items next, leftover KEV fills the rest", async () => {
  const kev = mk("security", 4).map((i) => ({ ...i, id: `kev-${i.id}`, source: "kev" as const }));
  const stack = mk("security", 2).map((i) => ({ ...i, id: `nvd-${i.id}`, source: "nvd" as const }));
  const d = await buildDigest(sources({ security: ok([...kev, ...stack]) }), [], TODAY);
  assert.deepEqual(d.sections[0].items.map((i) => i.id), ["kev-security-0", "kev-security-1", "nvd-security-0", "nvd-security-1", "kev-security-2"]);
});

test("security: seen KEV entries free their slots for the next KEV entries", async () => {
  const kev = mk("security", 4).map((i) => ({ ...i, id: `kev-${i.id}`, source: "kev" as const }));
  const stack = mk("security", 3).map((i) => ({ ...i, id: `nvd-${i.id}`, source: "nvd" as const }));
  const seen = ["kev-security-0", "kev-security-1"].map((id) => ({ id, section: "security" as const, date: "2026-12-01" }));
  const d = await buildDigest(sources({ security: ok([...kev, ...stack]) }), seen, TODAY);
  assert.deepEqual(d.sections[0].items.map((i) => i.id), ["kev-security-2", "kev-security-3", "nvd-security-0", "nvd-security-1", "nvd-security-2"]);
});

test("living: sticky lines first, then at most one headline per topic and 5 in all", async () => {
  const h = (id: string, topic: string): Item => ({ id, section: "living", title: id, context: "", url: "https://x", topic });
  const living: Item[] = [
    { id: "fx", section: "living", title: "fx", context: "", url: "https://x", sticky: true },
    { id: "meco:a", section: "living", title: "meco", context: "", url: "https://x" },
    h("w1", "weather"), h("w2", "weather"), h("i1", "inflation"), h("f1", "food"), h("l1", "lpg"), h("p1", "power"), h("x1", "water"),
  ];
  const seenW1 = [{ id: "w1", section: "living" as const, date: "2026-12-01" }];
  const d = await buildDigest(sources({ living: ok(living) }), seenW1, TODAY);
  assert.deepEqual(d.sections[3].items.map((i) => i.id), ["fx", "meco:a", "w2", "i1", "f1", "l1", "p1"]);
});
