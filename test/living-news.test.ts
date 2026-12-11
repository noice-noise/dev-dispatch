import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, localOk, pickHeadlines, type Article } from "../src/sources/living/news.ts";

test("classify: real headlines", () => {
  assert.equal(classify("Pagasa: Scattered rains across Visayas, heat index to reach 42°C Friday", ""), "weather");
  assert.equal(classify("PH rice imports may rise to 6 million MT in 2026 amid El Niño -- DA", ""), "food");
  assert.equal(classify("More BSP rate hikes seen despite softer Nov inflation", ""), "inflation");
  assert.equal(classify("Diesel set for up to P3.50 rollback next week", ""), "fuel");
});

test("classify: near misses stay out", () => {
  assert.equal(classify("BSP coordinating with BPI BanKo to address customer concerns", ""), null);
  assert.equal(classify("ICC witness: Duterte killings turned on and off 'like water'", ""), null);
  assert.equal(classify("Cebu to deploy 10 electric buses by February 2027", ""), null);
  assert.equal(classify("Meralco subsidiary primed to win in power supply auction", ""), null);
});

test("classify: local topics also read the summary, national ones do not", () => {
  assert.equal(classify("Council meets on heat", "MCWD warns of a water interruption in Lapu-Lapu"), "water");
  assert.equal(classify("Jobless Filipinos breach 3M anew", "high inflation continued to temper hiring"), null);
});

test("localOk: Cebu outlets always, national outlets only with a local place name", () => {
  assert.equal(localOk("NCR classes suspended due to typhoon", true), true);
  assert.equal(localOk("NCR classes suspended due to typhoon", false), false);
  assert.equal(localOk("Typhoon to cross Central Visayas Saturday", false), true);
  assert.equal(localOk("Brownouts hit Lapu-Lapu City", false), true);
});

const NOW = new Date("2026-12-11T21:47:00Z");
const a = (title: string, outlet: string, cebu: boolean, hoursAgo: number, link = `https://${outlet}/${title.length}`): Article => ({
  item: { title, summary: "", link, published: new Date(NOW.getTime() - hoursAgo * 3_600_000) },
  outlet,
  cebu,
});

test("pickHeadlines: local filter, 24-hour window, skip list, priority order, topic tag", () => {
  const items = pickHeadlines(
    [
      a("SM Group sees tough 2027 as inflation rises", "Inquirer", false, 3),
      a("NCR classes suspended due to typhoon", "GMA", false, 2),
      a("Pagasa: Scattered rains across Visayas", "CDN", true, 5),
      a("PH rice imports may rise", "GMA", false, 30),
      a("Diesel set for up to P3.50 rollback next week", "Inquirer", false, 1, "https://inq/fuel"),
    ],
    NOW,
    new Set(["https://inq/fuel"]),
  );
  assert.deepEqual(
    items.map((i) => [i.title, i.context, i.topic]),
    [
      ["Pagasa: Scattered rains across Visayas", "CDN", "weather"],
      ["SM Group sees tough 2027 as inflation rises", "Inquirer", "inflation"],
    ],
  );
  assert.equal(items[0].section, "living");
  assert.ok(items[0].id.startsWith("news:https://CDN/"));
});

test("pickHeadlines: within a local topic the Cebu outlet comes first, otherwise newest first", () => {
  const items = pickHeadlines(
    [
      a("Typhoon signal no. 2 up over Cebu", "GMA", false, 1),
      a("Typhoon to hit Cebu tonight", "Freeman", true, 4),
      a("Rice prices up in Visayas markets", "GMA", false, 6),
      a("Rice SRP set this week", "Inquirer", false, 2),
    ],
    NOW,
    new Set(),
  );
  assert.deepEqual(items.map((i) => i.title), ["Typhoon to hit Cebu tonight", "Typhoon signal no. 2 up over Cebu", "Rice SRP set this week", "Rice prices up in Visayas markets"]);
});

test("classify: generic hike and rollback words are not fuel without a fuel word", () => {
  assert.equal(classify("Meralco price hike looms", ""), null);
  assert.equal(classify("LPG price hike of P2/kg set", ""), "lpg");
  assert.equal(classify("MRT fare price hike", ""), null);
  assert.equal(classify("Toll rollback on SLEX", ""), null);
  assert.equal(classify("Trump tariff rollback", ""), null);
  assert.equal(classify("Oil firms to implement P2 rollback on diesel Tuesday", ""), "fuel");
  assert.equal(classify("New fuel price hikes of nearly P3/L set Dec. 8", ""), "fuel");
});

test("classify: pork barrel is politics, not food", () => {
  assert.equal(classify("Pork barrel scandal widens", ""), null);
  assert.equal(classify("Pork prices up in Cebu markets", ""), "food");
});
