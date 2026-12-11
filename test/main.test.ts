import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run, type RunOptions } from "../src/main.ts";
import { fixture, fixtureText, livingRoutes, stubFetch } from "./helpers.ts";

const NOW = new Date("2026-12-02T22:47:00Z");
const HOOK = "https://discord.com/api/webhooks/1/SECRET-TOKEN";
const repo = new URL("..", import.meta.url).pathname;

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "dispatch-"));
  cpSync(join(repo, "config"), join(root, "config"), { recursive: true });
  cpSync(join(repo, "data"), join(root, "data"), { recursive: true });
  mkdirSync(join(root, "state"));
  writeFileSync(join(root, "state/seen.json"), "[]\n");
  writeFileSync(join(root, "state/history.json"), "[]\n");
  return root;
}

const sources = {
  "www.cisa.gov": fixture("kev.json"),
  "api.github.com": fixture("ghsa.json"),
  "services.nvd.nist.gov": fixture("nvd.json"),
  "hn.algolia.com": fixture("hn.json"),
  "github.com": fixtureText("trending.html"),
  ...livingRoutes,
};

function opts(root: string, discord: unknown, over: Partial<RunOptions> = {}) {
  const calls: Parameters<typeof stubFetch>[1] = [];
  const logs: string[] = [];
  const o: RunOptions = {
    now: NOW,
    root,
    dryRun: false,
    fetchFn: stubFetch({ ...sources, "discord.com": discord }, calls),
    env: { DISCORD_WEBHOOK_URL: HOOK, SITE_URL: "https://example.github.io/dev-dispatch/" },
    log: (s) => logs.push(s),
    ...over,
  };
  return { o, calls: calls!, logs };
}

const ok204 = () => new Response(null, { status: 204 });
const read = (root: string, f: string) => readFileSync(join(root, f), "utf8");
const posts = (calls: NonNullable<Parameters<typeof stubFetch>[1]>) => calls.filter((c) => c.url.includes("discord.com"));

test("happy path posts, records seen ids and writes the feed", async () => {
  const root = makeRoot();
  const { o, calls, logs } = opts(root, ok204);
  assert.equal(await run(o), 0);
  assert.equal(posts(calls).length, 1);
  const seen = JSON.parse(read(root, "state/seen.json")) as { id: string; date: string }[];
  assert.ok(seen.some((e) => e.id === "CVE-2026-125160" && e.date === "2026-12-03"));
  assert.ok(seen.some((e) => e.id === "hn:50726701"));
  assert.equal((read(root, "docs/feed.xml").match(/<item>/g) ?? []).length, 1);
  assert.ok(read(root, "docs/index.html").includes('<section id="2026-12-03">'));
  assert.ok(logs.every((l) => !l.includes("SECRET-TOKEN")));
});

test("Discord failure returns 1 and leaves state untouched", async () => {
  const root = makeRoot();
  const { o, logs } = opts(root, 500);
  assert.equal(await run(o), 1);
  assert.equal(read(root, "state/seen.json"), "[]\n");
  assert.equal(read(root, "state/history.json"), "[]\n");
  assert.equal(existsSync(join(root, "docs/feed.xml")), false);
  assert.ok(logs.some((l) => l.includes("500")));
  assert.ok(logs.every((l) => !l.includes("SECRET-TOKEN")));
});

test("all network sources failing returns 1 without posting", async () => {
  const root = makeRoot();
  const calls: Parameters<typeof stubFetch>[1] = [];
  const dead = stubFetch({ "www.cisa.gov": 500, "api.github.com": 500, "services.nvd.nist.gov": 500, "hn.algolia.com": 500, "github.com": 500, "discord.com": ok204 }, calls);
  const { o } = opts(root, ok204, { fetchFn: dead });
  assert.equal(await run(o), 1);
  assert.equal(posts(calls!).length, 0);
});

test("dry run posts nothing, keeps state, writes the feed", async () => {
  const root = makeRoot();
  const { o, calls, logs } = opts(root, ok204, { dryRun: true });
  assert.equal(await run(o), 0);
  assert.equal(posts(calls).length, 0);
  assert.equal(read(root, "state/seen.json"), "[]\n");
  assert.ok(existsSync(join(root, "docs/feed.xml")));
  assert.ok(logs.some((l) => l.includes('"embeds"')));
});

test("missing webhook returns 1 before writing anything", async () => {
  const root = makeRoot();
  const { o } = opts(root, ok204, { env: { SITE_URL: "https://x/" } });
  assert.equal(await run(o), 1);
  assert.equal(read(root, "state/seen.json"), "[]\n");
});

test("same-day re-run skips without posting or touching state", async () => {
  const root = makeRoot();
  await run(opts(root, ok204).o);
  const before = read(root, "state/history.json");
  const second = opts(root, ok204);
  assert.equal(await run(second.o), 0);
  assert.equal(second.calls.length, 0);
  assert.equal(read(root, "state/history.json"), before);
  assert.ok(second.logs.some((l) => l.includes("already posted")));
});

test("forced same-day re-run reposts the same digest and keeps one history entry", async () => {
  const root = makeRoot();
  const first = opts(root, ok204);
  await run(first.o);
  const second = opts(root, ok204, { force: true });
  assert.equal(await run(second.o), 0);
  assert.equal(posts(second.calls)[0].body, posts(first.calls)[0].body);
  assert.equal((JSON.parse(read(root, "state/history.json")) as unknown[]).length, 1);
});

test("dry run still builds on a day already posted", async () => {
  const root = makeRoot();
  await run(opts(root, ok204).o);
  const dry = opts(root, ok204, { dryRun: true });
  assert.equal(await run(dry.o), 0);
  assert.ok(dry.calls.length > 0);
  assert.equal(posts(dry.calls).length, 0);
});

test("next-day run hides yesterday's items", async () => {
  const root = makeRoot();
  await run(opts(root, ok204).o);
  const next = opts(root, ok204, { now: new Date("2026-12-03T22:47:00Z") });
  await run(next.o);
  const body = JSON.parse(posts(next.calls)[0].body!) as { embeds: { description: string }[] };
  assert.ok(!body.embeds[0].description.includes("CVE-2026-125160"));
});

test("KEV takes at most 2 slots; stack items get the rest, leftover KEV shows the next day", async () => {
  const root = makeRoot();
  const kev5 = {
    vulnerabilities: Array.from({ length: 5 }, (_, i) => ({
      cveID: `CVE-2026-00000${i}`, vendorProject: "Acme", product: "Widget", vulnerabilityName: "Bug", dateAdded: "2026-12-02",
    })),
  };
  const day = async (now: Date) => {
    const calls: Parameters<typeof stubFetch>[1] = [];
    const { o } = opts(root, ok204, { now, fetchFn: stubFetch({ ...sources, "www.cisa.gov": kev5, "discord.com": ok204 }, calls) });
    await run(o);
    return JSON.parse(posts(calls!)[0].body!).embeds[0].description as string;
  };
  const sec1 = await day(NOW);
  assert.equal(new Set(sec1.match(/CVE-2026-00000\d/g)).size, 2, sec1);
  assert.ok(sec1.includes("CVE-2026-990001"), sec1);
  const sec2 = await day(new Date("2026-12-03T22:47:00Z"));
  assert.ok(sec2.includes("CVE-2026-000002") && sec2.includes("CVE-2026-000003"), sec2);
});

test("the Cost of Living section posts between trending and verse", async () => {
  const root = makeRoot();
  const { o, calls } = opts(root, ok204);
  assert.equal(await run(o), 0);
  const body = JSON.parse(posts(calls)[0].body!) as { embeds: { title: string; description: string }[] };
  assert.deepEqual(body.embeds.map((e) => e.title), ["🔴 Security", "🤖 AI", "⭐ GitHub Trending", "💸 Cost of Living", "📖 Verse of the Day"]);
  assert.ok(body.embeds[3].description.includes("₱/US$ 64.06"));
});

test("with an ESV key the verse text reaches Discord only, never the repo files or the dry-run log", async () => {
  const esv = { "api.esv.org": () => Response.json({ passages: ["ESV PLACEHOLDER TEXT"] }) };
  const root = makeRoot();
  const calls: Parameters<typeof stubFetch>[1] = [];
  const { o } = opts(root, ok204, { fetchFn: stubFetch({ ...sources, ...esv, "discord.com": ok204 }, calls) });
  o.env = { ...o.env, ESV_API_KEY: "k" };
  assert.equal(await run(o), 0);
  assert.ok(posts(calls!)[0].body!.includes("ESV PLACEHOLDER TEXT"));
  for (const f of ["state/history.json", "docs/feed.xml", "docs/index.html"]) assert.ok(!read(root, f).includes("ESV PLACEHOLDER TEXT"), f);

  const dry = opts(makeRoot(), ok204, { dryRun: true, fetchFn: stubFetch({ ...sources, ...esv }) });
  dry.o.env = { ...dry.o.env, ESV_API_KEY: "k" };
  assert.equal(await run(dry.o), 0);
  assert.ok(dry.logs.join("\n").includes("(ESV text hidden in dry run)"));
  assert.ok(!dry.logs.join("\n").includes("ESV PLACEHOLDER TEXT"));
});
