import type { Allowlist } from "../allowlist.ts";
import { digestDate } from "../date.ts";
import type { FetchFn, Item } from "../types.ts";
import { ghsaUrl, parseGhsa } from "./ghsa.ts";
import { KEV_URL, parseKev } from "./kev.ts";
import { nvdApiUrl, parseNvd } from "./nvd.ts";

export async function getJson(fetchFn: FetchFn, url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetchFn(url, { headers: { "User-Agent": "dev-dispatch", ...headers } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res.json();
}

/** KEV first, then GHSA, then NVD; a CVE seen in an earlier source is dropped from later ones. */
export async function fetchSecurity(fetchFn: FetchFn, now: Date, allow: Allowlist, githubToken?: string): Promise<Item[]> {
  const ghHeaders: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (githubToken) ghHeaders.Authorization = `Bearer ${githubToken}`;

  const results = await Promise.allSettled([
    getJson(fetchFn, KEV_URL).then((j) => parseKev(j, digestDate(now))),
    getJson(fetchFn, ghsaUrl(now), ghHeaders).then((j) => parseGhsa(j, allow)),
    getJson(fetchFn, nvdApiUrl(now)).then((j) => parseNvd(j, allow.products)),
  ]);
  if (results.every((r) => r.status === "rejected")) {
    throw new Error(`all security sources failed: ${results.map((r) => (r as PromiseRejectedResult).reason).join("; ")}`);
  }

  const seen = new Set<string>();
  const out: Item[] = [];
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const item of r.value) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}
