import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadAllowlist, matchesProduct, type Allowlist } from "../src/allowlist.ts";
import { parseKev } from "../src/sources/kev.ts";
import { parseGhsa } from "../src/sources/ghsa.ts";
import { nvdRecentUrl, parseNvd } from "../src/sources/nvd.ts";
import { fetchSecurity } from "../src/sources/security.ts";
import { fixture, stubFetch } from "./helpers.ts";

const TODAY = "2026-12-03";
const NOW = new Date("2026-12-02T22:47:00Z");
const allow = loadAllowlist(new URL("../config/allowlist.json", import.meta.url).pathname);
const kev = fixture("kev.json");
const ghsa = fixture("ghsa.json");
const nvd = fixture("nvd.json");
const nvdRecent = fixture("nvd-recent.json");
/** NVD stub: the severity-filtered week query gets `filtered`, the unfiltered recent query gets `recent`. */
const nvdRoute = (filtered: unknown, recent: unknown) => (u: string) => {
  const body = u.includes("cvssV3Severity") ? filtered : recent;
  return typeof body === "number" ? new Response("error", { status: body }) : Response.json(body);
};

test("allowlist config lists the spec's products", () => {
  assert.equal(allow.products.length, 43);
  assert.ok(allow.products.includes("FortiClient"));
});

test("matchesProduct: word boundary, case-insensitive", () => {
  assert.equal(matchesProduct("Google Chrome before 140 allows remote code execution", allow.products), "Chrome");
  assert.equal(matchesProduct("GitLab CE 17.1 allows takeover", allow.products), null);
  assert.equal(matchesProduct("a flaw in pnpm lockfile parsing", allow.products), null);
  assert.equal(matchesProduct("JavaScript engine bug", allow.products), null);
  assert.equal(matchesProduct("bug in node.js http parser", allow.products), "Node.js");
});

test("matchesProduct: longest product wins", () => {
  assert.equal(matchesProduct("React Native bridge allows injection", allow.products), "React Native");
  assert.equal(matchesProduct("Chrome Remote Desktop host flaw", allow.products), "Chrome Remote Desktop");
});

test("parseKev keeps entries added within 7 days, newest first", () => {
  const items = parseKev(kev, TODAY);
  assert.deepEqual(items.map((i) => i.id), ["CVE-2026-125160", "CVE-2026-61500", "CVE-2026-120705"]);
  assert.deepEqual(items[0], {
    id: "CVE-2026-125160",
    section: "security",
    title: "CVE-2026-125160 TYPO3 CMS Information Disclosure Vulnerability",
    context: "TYPO3 TYPO3 CMS · actively exploited (KEV)",
    url: "https://nvd.nist.gov/vuln/detail/CVE-2026-125160",
    source: "kev",
  });
});

test("parseKev on first run never floods with old entries", () => {
  assert.equal(parseKev(kev, TODAY).some((i) => i.id === "CVE-2026-118527"), false);
});

test("parseGhsa keeps allowlisted packages and product-named advisories", () => {
  const items = parseGhsa(ghsa, { products: allow.products, npmPackages: ["websocket-driver"] });
  assert.deepEqual(items.map((i) => i.id), ["CVE-2026-140004", "CVE-2026-126187"]);
  assert.deepEqual(items[0], {
    id: "CVE-2026-140004",
    section: "security",
    title: "websocket-driver: Message corruption and denial of service triggered by crafted client message",
    context: "CVSS 9.1 · fix 0.8.0",
    url: "https://github.com/advisories/GHSA-v36f-rjg3-3v46",
    source: "ghsa",
  });
  assert.equal(items[1].title, "React: Unauthenticated Remote Code Execution in React Server Components");
  assert.equal(items[1].context, "CVSS n/a · fix 19.0.9");
});

test("parseGhsa prefixes the package when the summary does not name it", () => {
  const [item] = parseGhsa([{ ...(ghsa as any[])[0], summary: "Crash on crafted frame" }], {
    products: [],
    npmPackages: ["websocket-driver"],
  });
  assert.equal(item.title, "websocket-driver: Crash on crafted frame");
});

test("parseGhsa falls back to the GHSA id and 'none yet' fix", () => {
  const raw = [{ ...(ghsa as any[])[0], cve_id: null, vulnerabilities: [{ package: { name: "websocket-driver" }, first_patched_version: null }] }];
  const [item] = parseGhsa(raw, { products: [], npmPackages: ["websocket-driver"] });
  assert.equal(item.id, "GHSA-v36f-rjg3-3v46");
  assert.equal(item.context, "CVSS 9.1 · fix none yet");
});

test("parseNvd keeps CVSS >= 9 CVEs matching a product, highest score first", () => {
  const items = parseNvd(nvd, allow.products, allow.nvdAliases);
  assert.deepEqual(items.map((i) => i.id), ["CVE-2026-125160", "CVE-2026-990001"]);
  const chrome = items[1];
  assert.equal(chrome.context, "CVSS 9.6 · Chrome");
  assert.equal(chrome.url, "https://nvd.nist.gov/vuln/detail/CVE-2026-990001");
  assert.ok(chrome.title.startsWith("CVE-2026-990001 Use after free in V8 in Google Chrome"));
  assert.ok(chrome.title.endsWith("…"));
  assert.equal(chrome.title.length, "CVE-2026-990001 ".length + 111);
});

test("parseNvd drops CVEs below 9.0", () => {
  const low = structuredClone(nvd) as any;
  for (const v of low.vulnerabilities) for (const m of v.cve.metrics.cvssMetricV31) m.cvssData.baseScore = 8.9;
  assert.deepEqual(parseNvd(low, allow.products, allow.nvdAliases), []);
});

test("fetchSecurity orders KEV, GHSA, NVD and counts a CVE once", async () => {
  const fetchFn = stubFetch({
    "www.cisa.gov": kev,
    "api.github.com": ghsa,
    "services.nvd.nist.gov": nvd,
  });
  const items = await fetchSecurity(fetchFn, NOW, { products: allow.products, npmPackages: ["websocket-driver"] });
  assert.deepEqual(items.map((i) => i.id), [
    "CVE-2026-125160",
    "CVE-2026-61500",
    "CVE-2026-120705",
    "CVE-2026-140004",
    "CVE-2026-126187",
    "CVE-2026-990001",
  ]);
  assert.equal(items[0].context, "TYPO3 TYPO3 CMS · actively exploited (KEV)");
});

test("fetchSecurity sends a token and an encoded published filter to GHSA", async () => {
  const calls: Parameters<typeof stubFetch>[1] = [];
  const fetchFn = stubFetch({ "www.cisa.gov": kev, "api.github.com": ghsa, "services.nvd.nist.gov": nvd }, calls);
  await fetchSecurity(fetchFn, NOW, allow, "tok123");
  const gh = calls!.find((c) => c.url.includes("api.github.com"))!;
  assert.ok(gh.url.includes("published=%3E%3D2026-11-25"), gh.url);
  assert.equal(gh.headers.get("authorization"), "Bearer tok123");
  const nv = calls!.find((c) => c.url.includes("nvd.nist.gov"))!;
  assert.ok(nv.url.includes("pubStartDate=2026-11-25T22%3A47%3A00.000Z"), nv.url);
});

test("fetchSecurity survives one failing source, throws when all fail", async () => {
  const one = stubFetch({ "www.cisa.gov": kev, "api.github.com": 500, "services.nvd.nist.gov": nvd });
  assert.equal((await fetchSecurity(one, NOW, allow)).length > 0, true);
  const none = stubFetch({ "www.cisa.gov": 500, "api.github.com": 500, "services.nvd.nist.gov": 500 });
  await assert.rejects(fetchSecurity(none, NOW, allow));
});

test("fixtures are valid JSON files", () => {
  for (const f of ["kev.json", "ghsa.json", "nvd.json"]) {
    JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8"));
  }
});

test("fetchSecurity keeps KEV and GHSA when NVD hangs", async () => {
  const hang = () => new Promise<Response>(() => {});
  const fetchFn = stubFetch({ "www.cisa.gov": kev, "api.github.com": ghsa, "services.nvd.nist.gov": hang });
  const items = await fetchSecurity(fetchFn, NOW, { products: allow.products, npmPackages: ["websocket-driver"] }, undefined, 30);
  assert.deepEqual(items.map((i) => i.id), ["CVE-2026-125160", "CVE-2026-61500", "CVE-2026-120705", "CVE-2026-140004", "CVE-2026-126187"]);
});

test("security items carry their source", async () => {
  const fetchFn = stubFetch({ "www.cisa.gov": kev, "api.github.com": ghsa, "services.nvd.nist.gov": nvd });
  const items = await fetchSecurity(fetchFn, NOW, { products: allow.products, npmPackages: ["websocket-driver"] });
  assert.deepEqual(items.map((i) => i.source), ["kev", "kev", "kev", "ghsa", "ghsa", "nvd"]);
});

test("nvdRecentUrl asks for every CVE of the last 30 hours, unfiltered, in one page", () => {
  const url = new URL(nvdRecentUrl(NOW));
  assert.equal(url.searchParams.get("pubStartDate"), "2026-12-01T16:47:00.000Z");
  assert.equal(url.searchParams.get("pubEndDate"), "2026-12-02T22:47:00.000Z");
  assert.equal(url.searchParams.get("resultsPerPage"), "2000");
  assert.equal(url.searchParams.has("cvssV3Severity"), false);
});

test("parseNvd keeps a critical CVE scored only by its CNA (CVSS 3.0, Secondary)", () => {
  assert.deepEqual(parseNvd(nvdRecent, allow.products, allow.nvdAliases).map((i) => [i.id, i.context]), [
    ["CVE-2026-990002", "CVSS 9.8 · Node.js"],
    ["CVE-2026-125160", "CVSS 9.8 · Tailscale"],
  ]);
});

test("fetchSecurity adds CNA-scored CVEs NVD has not analyzed yet, counted once, highest score first", async () => {
  const fetchFn = stubFetch({ "www.cisa.gov": 500, "api.github.com": 500, "services.nvd.nist.gov": nvdRoute(nvd, nvdRecent) });
  const items = await fetchSecurity(fetchFn, NOW, allow);
  assert.deepEqual(items.map((i) => i.id), ["CVE-2026-125160", "CVE-2026-990002", "CVE-2026-990001"]);
});

test("fetchSecurity keeps NVD items when only one of the two NVD queries fails", async () => {
  const recentOnly = stubFetch({ "www.cisa.gov": 500, "api.github.com": 500, "services.nvd.nist.gov": nvdRoute(500, nvdRecent) });
  assert.deepEqual((await fetchSecurity(recentOnly, NOW, allow)).map((i) => i.id), ["CVE-2026-990002", "CVE-2026-125160"]);
  const weekOnly = stubFetch({ "www.cisa.gov": 500, "api.github.com": 500, "services.nvd.nist.gov": nvdRoute(nvd, 500) });
  assert.deepEqual((await fetchSecurity(weekOnly, NOW, allow)).map((i) => i.id), ["CVE-2026-125160", "CVE-2026-990001"]);
});

/** One NVD record: a critical CVE with the given affected vendor/product pairs and description. */
const cveRecord = (id: string, affected: [string, string][], desc: string) => ({
  cve: {
    id,
    descriptions: [{ lang: "en", value: desc }],
    ...(affected.length ? { affected: [{ affectedData: affected.map(([vendor, product]) => ({ vendor, product })) }] } : {}),
    metrics: { cvssMetricV31: [{ type: "Secondary", cvssData: { baseScore: 9.8 } }] },
  },
});
const page = (...records: ReturnType<typeof cveRecord>[]) => ({ vulnerabilities: records });

test("parseNvd ignores a stack name the description only mentions when the affected product is something else", () => {
  const loose = page(
    cveRecord("CVE-2026-900001", [["Apache Software Foundation", "Apache Pinot"]], "The decoder allowed a table config to load a Java JAR from a writable location."),
    cveRecord("CVE-2026-900002", [["shibing624", "agentica"]], "Attackers escape the sandbox by planting a nested git repository with core.fsmonitor set."),
    cveRecord("CVE-2026-900003", [["OpenStack", "Manila"]], "Only deployments running Python 3.9 or later are affected."),
    cveRecord("CVE-2026-900004", [["Govee", "Govee Home"]], "The Govee Home Android application embeds a shared key."),
    cveRecord("CVE-2026-900005", [["jedrichards", "rsyncwrapper"]], "Attackers run commands with the privileges of the Node.js process."),
    cveRecord("CVE-2026-900006", [["Google", "gRPC Python (grpcio)"]], "A use after free in gRPC Python lets a remote attacker crash the server."),
    cveRecord("CVE-2026-900007", [["chrome-php", "chrome"]], "chrome-php lets a crafted page run code in Chrome."),
  );
  assert.deepEqual(parseNvd(loose, allow.products, allow.nvdAliases).map((i) => i.id), []);
});

test("parseNvd matches the affected product by name or by the vendor/product alias in the allowlist", () => {
  const hits = page(
    cveRecord("CVE-2026-900011", [["nodejs", "node"]], "A use-after-free in the JSON parser of V8."),
    cveRecord("CVE-2026-900012", [["Google", "Chrome"]], "Use after free in FileAPI."),
    cveRecord("CVE-2026-900013", [["FFmpeg", "FFmpeg"]], "Heap overflow in a demuxer."),
    cveRecord("CVE-2026-900014", [["Apple", "macOS"]], "A kernel issue."),
    cveRecord("CVE-2026-900015", [["Microsoft", "Microsoft Teams"]], "Remote code execution."),
  );
  assert.deepEqual(parseNvd(hits, allow.products, allow.nvdAliases).map((i) => i.context), [
    "CVSS 9.8 · Node.js",
    "CVSS 9.8 · Chrome",
    "CVSS 9.8 · FFmpeg",
    "CVSS 9.8 · macOS",
    "CVSS 9.8 · Microsoft Teams",
  ]);
});

test("parseNvd falls back to the description only when a CVE lists no affected product", () => {
  const bare = page(cveRecord("CVE-2026-900021", [], "Use after free in V8 in Google Chrome allows code execution."));
  assert.deepEqual(parseNvd(bare, allow.products, allow.nvdAliases).map((i) => i.context), ["CVSS 9.8 · Chrome"]);
});

test("loadAllowlist reads nvdAliases, keyed by allowlisted products, as lowercase vendor/product pairs", () => {
  assert.deepEqual(allow.nvdAliases["Node.js"], ["nodejs/node", "nodejs/node.js"]);
  for (const [product, pairs] of Object.entries(allow.nvdAliases)) {
    assert.ok(allow.products.includes(product), product);
    for (const p of pairs) assert.match(p, /^[^/A-Z]+\/[^/A-Z]+$/, `${product}: ${p}`);
  }
});
