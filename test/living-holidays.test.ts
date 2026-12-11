import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchHolidays, nagerUrl, nextHoliday, parseNager, type Holiday } from "../src/sources/living/holidays.ts";
import { fixture, stubFetch } from "./helpers.ts";

const ph2026 = parseNager(fixture("living/nager-2026.json"));

test("nagerUrl", () => {
  assert.equal(nagerUrl(2027), "https://date.nager.at/api/v3/PublicHolidays/2027/PH");
});

test("parseNager keeps date and English name", () => {
  assert.equal(ph2026.length, 18);
  assert.deepEqual(ph2026.find((h) => h.date === "2026-12-30"), { date: "2026-12-30", name: "Rizal Day" });
});

test("nextHoliday: Dec 11 shows Christmas Eve in 13 days", () => {
  assert.deepEqual(nextHoliday(ph2026, "2026-12-11"), {
    id: "holiday",
    section: "living",
    sticky: true,
    title: "🗓 Thu, Dec 24: Christmas Eve",
    context: "in 13 days",
    url: "https://www.officialgazette.gov.ph/nationwide-holidays/",
  });
});

test("nextHoliday: today and tomorrow wording", () => {
  assert.equal(nextHoliday(ph2026, "2026-12-24")?.context, "today");
  assert.equal(nextHoliday(ph2026, "2026-12-23")?.context, "tomorrow");
});

test("nextHoliday: picks the earliest even when next year is in the list", () => {
  const list: Holiday[] = [{ date: "2027-01-01", name: "New Year's Day" }, ...ph2026];
  assert.equal(nextHoliday(list, "2026-12-20")?.title, "🗓 Thu, Dec 24: Christmas Eve");
  assert.equal(nextHoliday(list, "2026-12-31")?.title, "🗓 Thu, Dec 31: Last Day of The Year");
  assert.equal(nextHoliday(list, "2026-12-28")?.title, "🗓 Wed, Dec 30: Rizal Day");
});

test("nextHoliday: nothing within 14 days gives null", () => {
  assert.equal(nextHoliday(ph2026, "2026-10-01"), null);
});

test("fetchHolidays: December also asks for next year and adds local MM-DD dates", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hol-"));
  const local = join(dir, "local.json");
  writeFileSync(local, JSON.stringify([{ date: "12-15", name: "Test Local Day" }]));
  const calls: { url: string }[] = [];
  const fetchFn = stubFetch({ "date.nager.at": (u: string) => Response.json(u.includes("/2027/") ? [{ date: "2027-01-01", name: "New Year's Day" }] : fixture("living/nager-2026.json")) }, calls as never);
  const items = await fetchHolidays(fetchFn, "2026-12-11", local);
  assert.deepEqual(calls.map((c) => c.url), [nagerUrl(2026), nagerUrl(2027)]);
  assert.equal(items[0].title, "🗓 Tue, Dec 15: Test Local Day");
});

test("fetchHolidays: outside December asks only this year; missing local file is fine", async () => {
  const calls: { url: string }[] = [];
  const fetchFn = stubFetch({ "date.nager.at": fixture("living/nager-2026.json") }, calls as never);
  const items = await fetchHolidays(fetchFn, "2026-11-20", "/nonexistent/local.json");
  assert.equal(calls.length, 1);
  assert.equal(items[0].title, "🗓 Mon, Nov 30: Bonifacio Day");
});

test("fetchHolidays: a missing next-year list in December keeps this year's holidays", async () => {
  const fetchFn = stubFetch({ "date.nager.at": (u: string) => (u.includes("/2027/") ? new Response("nope", { status: 404 }) : Response.json(fixture("living/nager-2026.json"))) });
  const items = await fetchHolidays(fetchFn, "2026-12-20", "/nonexistent/local.json");
  assert.equal(items[0]?.title, "🗓 Thu, Dec 24: Christmas Eve");
});

test("fetchHolidays: this year's list failing still fails the source", async () => {
  await assert.rejects(fetchHolidays(stubFetch({ "date.nager.at": 500 }), "2026-12-20", "/nonexistent/local.json"));
});

test("config/local-holidays.json: valid dates, names, and the Lapu-Lapu and Cebu days", () => {
  const local = JSON.parse(readFileSync(new URL("../config/local-holidays.json", import.meta.url), "utf8")) as Holiday[];
  assert.ok(local.every((h) => /^(\d{4}-)?\d{2}-\d{2}$/.test(h.date) && h.name.trim()));
  assert.deepEqual(local.map((h) => h.date).sort(), ["04-27", "06-17", "08-06"]);
});
