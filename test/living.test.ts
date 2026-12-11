import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchLiving } from "../src/sources/living/index.ts";
import { fixture, livingRoutes, stubFetch } from "./helpers.ts";

const NOW = new Date("2026-12-11T21:47:00Z"); // Sat Dec 12, 05:47 Manila
const TODAY = "2026-12-12";
const NO_LOCAL = "/nonexistent/local-holidays.json";


test("fetchLiving: fixed lines in order, then headlines", async () => {
  const items = await fetchLiving(stubFetch(livingRoutes), NOW, TODAY, NO_LOCAL);
  const titles = items.map((i) => i.title);
  assert.equal(titles[0], "₱/US$ 64.06");
  assert.equal(titles[1], "⛽ Tue, Dec 15: gasoline +up to ₱0.40/L, diesel −up to ₱3.50/L");
  assert.equal(titles[2], "🗓 Thu, Dec 24: Christmas Eve");
  assert.equal(titles[3], "⚡ MECO outage notices (Dec 8)");
  assert.ok(titles.includes("Pagasa: Scattered rains across Visayas, heat index to reach 42°C Friday"));
  assert.ok(!titles.some((t) => /Meralco|BPI BanKo|Over P3\/liter/.test(t)), "filtered, unrelated or fuel-covered stories stay out");
});

test("fetchLiving: every source down throws", async () => {
  const down = Object.fromEntries(Object.keys(livingRoutes).map((h) => [h, 500]));
  await assert.rejects(fetchLiving(stubFetch(down), NOW, TODAY, NO_LOCAL), /cost of living/);
});

test("fetchLiving: only the peso source up still gives the peso line", async () => {
  const down: Record<string, unknown> = Object.fromEntries(Object.keys(livingRoutes).map((h) => [h, 500]));
  down["api.frankfurter.dev"] = fixture("living/fx.json");
  const items = await fetchLiving(stubFetch(down), NOW, TODAY, NO_LOCAL);
  assert.deepEqual(items.map((i) => i.id), ["fx"]);
});

test("fetchLiving: a feed that serves HTML just contributes nothing", async () => {
  const items = await fetchLiving(stubFetch({ ...livingRoutes, "cebudailynews.inquirer.net": "<html>maintenance</html>" }), NOW, TODAY, NO_LOCAL);
  assert.equal(items[0].id, "fx");
  assert.ok(!items.some((i) => i.title.startsWith("Pagasa")));
});

test("fetchLiving: a hanging source is cut off and the rest still arrive", async () => {
  const items = await fetchLiving(stubFetch({ ...livingRoutes, "mecomactan.com": () => new Promise<Response>(() => {}) }), NOW, TODAY, NO_LOCAL, 50);
  assert.ok(items.some((i) => i.id === "fx"));
  assert.ok(!items.some((i) => i.id.startsWith("meco:")));
});
