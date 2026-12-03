import { test } from "node:test";
import assert from "node:assert/strict";
import { digestDate, dayOfYear, daysBetween } from "../src/date.ts";

test("digestDate: 22:47 UTC run is the next day in Manila", () => {
  assert.equal(digestDate(new Date("2026-12-02T22:47:00Z")), "2026-12-03");
});

test("digestDate: Manila midnight boundary", () => {
  assert.equal(digestDate(new Date("2026-12-03T15:59:00Z")), "2026-12-03");
  assert.equal(digestDate(new Date("2026-12-03T16:00:00Z")), "2026-12-04");
});

test("dayOfYear: first day and leap-year last day", () => {
  assert.equal(dayOfYear("2026-01-01"), 1);
  assert.equal(dayOfYear("2028-12-31"), 366);
});

test("daysBetween: whole days from a to b", () => {
  assert.equal(daysBetween("2026-11-03", "2026-12-03"), 30);
  assert.equal(daysBetween("2026-12-03", "2026-12-01"), -2);
});
