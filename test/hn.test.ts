import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchAi, hnSearchUrl, parseHn } from "../src/sources/hn.ts";
import { fixture, stubFetch } from "./helpers.ts";

const hn = fixture("hn.json");

test("hnSearchUrl encodes the numeric filters", () => {
  const url = hnSearchUrl(new Date(1796313600000));
  assert.ok(url.startsWith("https://hn.algolia.com/api/v1/search?"), url);
  assert.ok(url.includes("numericFilters=points%3E50%2Ccreated_at_i%3E1796227200"), url);
  assert.ok(url.includes("tags=story"));
  assert.ok(url.includes("hitsPerPage=100"));
});

test("parseHn keeps AI titles only, highest points first", () => {
  assert.deepEqual(
    parseHn(hn).map((i) => i.id),
    ["hn:50726701", "hn:50729515", "hn:50735572", "hn:50732125", "hn:50733838", "hn:99000001"],
  );
});

test("parseHn: 'agent' does not match inside 'Magenta'", () => {
  assert.equal(parseHn(hn).some((i) => i.id === "hn:99000002"), false);
});

test("parseHn builds the item line", () => {
  assert.deepEqual(parseHn(hn)[2], {
    id: "hn:50735572",
    section: "ai",
    title: "Anthropic and OpenAI should release their secret internal models",
    context: "462 points · 300 comments · dwarkesh.com",
    url: "https://www.dwarkesh.com/p/no-internal-external-gap",
  });
});

test("parseHn: a story without a url links to the HN thread", () => {
  const ask = parseHn(hn).find((i) => i.id === "hn:99000001")!;
  assert.equal(ask.url, "https://news.ycombinator.com/item?id=99000001");
  assert.equal(ask.context, "77 points · 120 comments · news.ycombinator.com");
});

test("fetchAi fetches the search url and parses it", async () => {
  const calls: Parameters<typeof stubFetch>[1] = [];
  const items = await fetchAi(stubFetch({ "hn.algolia.com": hn }, calls), new Date(1796313600000));
  assert.equal(items.length, 6);
  assert.equal(calls![0].url, hnSearchUrl(new Date(1796313600000)));
});

test("fetchAi throws on a non-JSON error page", async () => {
  await assert.rejects(fetchAi(stubFetch({ "hn.algolia.com": 503 }), new Date()));
});
