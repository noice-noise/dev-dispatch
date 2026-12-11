import { test } from "node:test";
import assert from "node:assert/strict";
import { fxUrl, parseFx } from "../src/sources/living/fx.ts";
import { fixture } from "./helpers.ts";

test("fxUrl asks for the last 7 days of USD to PHP", () => {
  assert.equal(fxUrl("2026-12-11"), "https://api.frankfurter.dev/v1/2026-12-04..?base=USD&symbols=PHP");
});

test("parseFx: latest rate with a fall from the day before", () => {
  const item = parseFx(fixture("living/fx.json"));
  assert.deepEqual(item, {
    id: "fx",
    section: "living",
    sticky: true,
    title: "₱/US$ 64.06",
    context: "▼0.2% · ECB Dec 10",
    url: "https://www.frankfurter.app/",
  });
});

test("parseFx: a rise shows an up arrow", () => {
  const item = parseFx({ rates: { "2026-12-09": { PHP: 64 }, "2026-12-10": { PHP: 64.2 } } });
  assert.equal(item?.context, "▲0.3% · ECB Dec 10");
});

test("parseFx: unchanged rate shows a flat marker", () => {
  const item = parseFx({ rates: { "2026-12-09": { PHP: 64 }, "2026-12-10": { PHP: 64 } } });
  assert.equal(item?.context, "▬0.0% · ECB Dec 10");
});

test("parseFx: a single day has no change part", () => {
  assert.equal(parseFx({ rates: { "2026-12-10": { PHP: 64.2 } } })?.context, "ECB Dec 10");
});

test("parseFx: no rates gives null", () => {
  assert.equal(parseFx({ rates: {} }), null);
  assert.equal(parseFx({}), null);
});
