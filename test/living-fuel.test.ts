import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveDate, fuelLine, parseFuel } from "../src/sources/living/fuel.ts";
import type { FeedItem } from "../src/sources/living/rss.ts";

const FRI_DEC_11 = new Date("2026-12-11T02:01:28Z"); // 10:01 Manila
const GMA_TITLE = "Over P3/liter diesel price rollback, up to P0.40/liter gasoline hike seen next week";
const GMA_SUMMARY = "Motorists should expect a big-time rollback on pump prices of diesel and a less than P1 per liter hike in gasoline prices in the coming week.";
const INQ_TITLE = "Diesel set for up to P3.50 rollback next week";
const INQ_SUMMARY = "MANILA, Philippines — Motorists may get a rollback of up to P3.50 per liter for diesel next week, while gasoline prices could increase again. In an advisory on Friday, Jetti Petroleum president Leo Bellas said diesel prices could drop by P3.30 to P3.50 per liter.";

const art = (title: string, summary: string, published: Date, link = "https://news/x", outlet = "GMA") => ({
  item: { title, summary, published, link } satisfies FeedItem,
  outlet,
});

test("parseFuel: GMA title, money before the product, qualifiers kept", () => {
  assert.deepEqual(parseFuel(GMA_TITLE), [
    { product: "diesel", sign: "−", amount: "over ₱3" },
    { product: "gasoline", sign: "+", amount: "up to ₱0.40" },
  ]);
});

test("parseFuel: a range keeps both ends", () => {
  assert.deepEqual(parseFuel("diesel prices could drop by P3.30 to P3.50 per liter"), [
    { product: "diesel", sign: "−", amount: "₱3.30 to ₱3.50" },
  ]);
});

test("parseFuel: the title wins over a vaguer summary for the same product", () => {
  assert.deepEqual(parseFuel(`${INQ_TITLE}. ${INQ_SUMMARY}`), [{ product: "diesel", sign: "−", amount: "up to ₱3.50" }]);
});

test("parseFuel: summary that pairs one amount with two products assigns it only to the product beside it", () => {
  assert.deepEqual(parseFuel(GMA_SUMMARY), [{ product: "gasoline", sign: "+", amount: "less than ₱1" }]);
});

test("parseFuel: no product named gives nothing", () => {
  assert.deepEqual(parseFuel("New fuel price hikes of nearly P3/L set Dec. 8"), []);
});

test("parseFuel: no direction word gives nothing", () => {
  assert.deepEqual(parseFuel("Diesel at P58.20 per liter in Cebu"), []);
});

test("effectiveDate: Friday 'next week' is the following Tuesday", () => {
  assert.equal(effectiveDate(GMA_TITLE, FRI_DEC_11), "2026-12-15");
});

test("effectiveDate: explicit date wins", () => {
  assert.equal(effectiveDate("Fuel prices go up on Tuesday, December 8", new Date("2026-12-07T08:00:00Z")), "2026-12-08");
  assert.equal(effectiveDate("price hike set Dec. 8", new Date("2026-12-06T08:00:00Z")), "2026-12-08");
});

test("effectiveDate: explicit early-January date in late December rolls into next year", () => {
  assert.equal(effectiveDate("rollback set Jan. 5", new Date("2026-12-31T08:00:00Z")), "2027-01-05");
});

test("effectiveDate: 'Tuesday' or 'this week' is the next Tuesday on or after publication", () => {
  assert.equal(effectiveDate("Diesel down on Tuesday", new Date("2026-12-13T08:00:00Z")), "2026-12-15");
  assert.equal(effectiveDate("rollback this week", new Date("2026-12-15T00:00:00Z")), "2026-12-15");
});

test("effectiveDate: no date words gives null", () => {
  assert.equal(effectiveDate("Oil prices climb on supply fears", FRI_DEC_11), null);
});

test("fuelLine: newest article leads, same-date articles fill in other products; both are used", () => {
  const { line, used } = fuelLine(
    [
      art(INQ_TITLE, INQ_SUMMARY, new Date("2026-12-11T02:13:00Z"), "https://inq/diesel", "Inquirer"),
      art(GMA_TITLE, GMA_SUMMARY, FRI_DEC_11, "https://gma/fuel", "GMA"),
    ],
    "2026-12-12",
  );
  assert.deepEqual(line, {
    id: "fuel",
    section: "living",
    sticky: true,
    title: "⛽ Tue, Dec 15: gasoline +up to ₱0.40/L, diesel −up to ₱3.50/L",
    context: "Inquirer, GMA",
    url: "https://inq/diesel",
  });
  assert.deepEqual([...used].sort(), ["https://gma/fuel", "https://inq/diesel"]);
});

test("fuelLine: products are listed gasoline, diesel, kerosene", () => {
  const { line } = fuelLine([art(GMA_TITLE, "", FRI_DEC_11)], "2026-12-12");
  assert.equal(line?.title, "⛽ Tue, Dec 15: gasoline +up to ₱0.40/L, diesel −over ₱3/L");
});

test("fuelLine: an adjustment already in effect is not shown, and the article is not used", () => {
  const { line, used } = fuelLine([art("Diesel up P1.20 on Tuesday, December 8", "", new Date("2026-12-07T08:00:00Z"))], "2026-12-09");
  assert.equal(line, null);
  assert.equal(used.size, 0);
});

test("fuelLine: articles older than 4 days are ignored", () => {
  const { line } = fuelLine([art(GMA_TITLE, "", FRI_DEC_11)], "2026-12-16");
  assert.equal(line, null);
});

// Final review fixes

test("effectiveDate: a Wednesday recap of 'Tuesday' is not an upcoming adjustment", () => {
  assert.equal(effectiveDate("Gasoline went up P0.50 on Tuesday as diesel fell", new Date("2026-12-09T03:00:00Z")), null);
});

test("fuelLine: last week's recap does not leak into next week's line", () => {
  const { line } = fuelLine(
    [art("Gasoline went up P0.50 on Tuesday as diesel fell", "", new Date("2026-12-09T03:00:00Z"), "https://a/recap"), art("Diesel to rise P1.10 next week", "", FRI_DEC_11, "https://a/next")],
    "2026-12-12",
  );
  assert.equal(line?.title, "⛽ Tue, Dec 15: diesel +₱1.10/L");
});

test("effectiveDate: a month date in the past is a reference, not a year-ahead adjustment", () => {
  assert.equal(effectiveDate("Diesel up P1.20, highest since Nov. 3", FRI_DEC_11), null);
  assert.equal(effectiveDate("Diesel up P1.20 after Dec. 30 rollback; more next week", new Date("2027-01-02T03:00:00Z")), "2027-01-05");
});

test("parseFuel: more qualifier and range phrasings keep their wording", () => {
  assert.deepEqual(parseFuel("Diesel to go up by as much as P2.50 per liter"), [{ product: "diesel", sign: "+", amount: "as much as ₱2.50" }]);
  assert.deepEqual(parseFuel("Diesel to rise between P1.20 and P1.40 per liter next week"), [{ product: "diesel", sign: "+", amount: "₱1.20 to ₱1.40" }]);
  assert.deepEqual(parseFuel("Diesel up P1.20 to 1.40 next week"), [{ product: "diesel", sign: "+", amount: "₱1.20 to ₱1.40" }]);
  assert.deepEqual(parseFuel("Gasoline up at least P1 next week"), [{ product: "gasoline", sign: "+", amount: "at least ₱1" }]);
  assert.deepEqual(parseFuel("Gasoline up roughly P1.50 next week"), [{ product: "gasoline", sign: "+", amount: "roughly ₱1.50" }]);
});

test("parseFuel: money that is not a per-liter change is ignored", () => {
  assert.deepEqual(parseFuel("Petron profit up P2.1 billion on diesel sales this week"), []);
  assert.deepEqual(parseFuel("Diesel importer revenue up P45 million"), []);
  assert.deepEqual(parseFuel("Diesel up P58.20 at Cebu pumps"), []);
});

test("parseFuel: a sentence-ending period after an amount still parses", () => {
  assert.deepEqual(parseFuel("Diesel prices could drop by P3.50."), [{ product: "diesel", sign: "−", amount: "₱3.50" }]);
});
