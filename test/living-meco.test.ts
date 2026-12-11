import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMeco } from "../src/sources/living/meco.ts";
import { parseRss } from "../src/sources/living/rss.ts";
import { fixtureText } from "./helpers.ts";

const feed = parseRss(fixtureText("living/meco.xml"));

test("parseMeco: notices from the last 3 days, newest first, dated from the title", () => {
  const items = parseMeco(feed, new Date("2026-12-09T21:47:00Z"));
  assert.deepEqual(items, [
    {
      id: "meco:https://mecomactan.com/2026/12/08/december-08-2026-outage-notices/",
      section: "living",
      title: "⚡ MECO outage notices (Dec 8)",
      context: "mecomactan.com",
      url: "https://mecomactan.com/2026/12/08/december-08-2026-outage-notices/",
    },
    {
      id: "meco:https://mecomactan.com/2026/12/06/december-06-2026-outage-notices/",
      section: "living",
      title: "⚡ MECO outage notices (Dec 6)",
      context: "mecomactan.com",
      url: "https://mecomactan.com/2026/12/06/december-06-2026-outage-notices/",
    },
  ]);
});

test("parseMeco: notices older than 3 days are dropped", () => {
  const items = parseMeco(feed, new Date("2026-12-11T21:47:00Z"));
  assert.deepEqual(items.map((i) => i.title), ["⚡ MECO outage notices (Dec 8)"]);
});

test("parseMeco: posts that are not outage notices are dropped", () => {
  const other = [{ title: "Holiday office hours", link: "https://mecomactan.com/x/", published: new Date("2026-12-09T00:00:00Z"), summary: "" }];
  assert.deepEqual(parseMeco(other, new Date("2026-12-09T21:47:00Z")), []);
});
