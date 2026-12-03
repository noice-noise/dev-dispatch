import type { Allowlist } from "../allowlist.ts";
import { digestDate } from "../date.ts";
import { getJson } from "../http.ts";
import type { FetchFn, Item } from "../types.ts";
import { ghsaUrl, parseGhsa } from "./ghsa.ts";
import { KEV_URL, parseKev } from "./kev.ts";
import { nvdApiUrl, parseNvd } from "./nvd.ts";

/** Rejects when `p` takes longer than `ms`, so one slow source cannot hold up the others. */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/** KEV first, then GHSA, then NVD; a CVE seen in an earlier source is dropped from later ones. */
export async function fetchSecurity(
  fetchFn: FetchFn,
  now: Date,
  allow: Allowlist,
  githubToken?: string,
  timeoutMs = 10_000,
): Promise<Item[]> {
  const ghHeaders: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (githubToken) ghHeaders.Authorization = `Bearer ${githubToken}`;

  const results = await Promise.allSettled([
    withTimeout(getJson(fetchFn, KEV_URL), timeoutMs, "KEV").then((j) => parseKev(j, digestDate(now))),
    withTimeout(getJson(fetchFn, ghsaUrl(now), ghHeaders), timeoutMs, "GHSA").then((j) => parseGhsa(j, allow)),
    withTimeout(getJson(fetchFn, nvdApiUrl(now)), timeoutMs, "NVD").then((j) => parseNvd(j, allow.products)),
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

/** KEV entries skip the allowlist, so they get at most this many slots ahead of stack items. */
export const KEV_SLOTS = 2;

/** First KEV_SLOTS KEV items, then everything else in order, then the remaining KEV items. */
export function arrangeSecurity(items: Item[], kevSlots = KEV_SLOTS): Item[] {
  const kev = items.filter((i) => i.source === "kev");
  const rest = items.filter((i) => i.source !== "kev");
  return [...kev.slice(0, kevSlots), ...rest, ...kev.slice(kevSlots)];
}
