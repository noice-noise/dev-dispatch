import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchTrending, parseTrending } from "../src/sources/trending.ts";
import { fixtureText, stubFetch } from "./helpers.ts";

const html = fixtureText("trending.html");

test("parseTrending returns repos ranked by stars today", () => {
  assert.deepEqual(
    parseTrending(html).map((i) => i.id),
    ["elementalsouls/Claude-BugHunter", "obra/superpowers", "HKUDS/CLI-Anything", "jingyaogong/minimind", "fixture/bare-repo"],
  );
});

test("parseTrending ranks by stars even when page order differs", () => {
  const parts = html.split(/(?=<article class="Box-row">)/);
  const head = parts.shift()!;
  const reversed = head + parts.reverse().join("");
  assert.equal(parseTrending(reversed)[0].id, "elementalsouls/Claude-BugHunter");
});

test("parseTrending builds the item line and decodes entities", () => {
  const items = parseTrending(html);
  assert.deepEqual(items[1], {
    id: "obra/superpowers",
    section: "trending",
    title: "obra/superpowers",
    context: "★ +973 today · Shell · An agentic skills framework & software development methodology that works.",
    url: "https://github.com/obra/superpowers",
  });
});

test("parseTrending strips inner tags from descriptions", () => {
  const cli = parseTrending(html).find((i) => i.id === "HKUDS/CLI-Anything")!;
  assert.equal(cli.context, '★ +577 today · Python · "CLI-Anything: Making ALL Software Agent-Native" -- CLI-Hub: https://clianything.cc/');
});

test("parseTrending omits missing language and description cleanly", () => {
  const bare = parseTrending(html).find((i) => i.id === "fixture/bare-repo")!;
  assert.equal(bare.context, "★ +12 today");
});

test("parseTrending on a page without repo rows returns []", () => {
  assert.deepEqual(parseTrending("<html><body>layout changed</body></html>"), []);
});

test("fetchTrending throws when the page has no repo rows", async () => {
  await assert.rejects(fetchTrending(stubFetch({ "github.com": "<html></html>" })), /no repos/);
});

test("fetchTrending sends a browser-like User-Agent", async () => {
  const calls: Parameters<typeof stubFetch>[1] = [];
  await fetchTrending(stubFetch({ "github.com": html }, calls));
  assert.equal(calls![0].url, "https://github.com/trending?since=daily");
  assert.match(calls![0].headers.get("user-agent") ?? "", /Mozilla/);
});
