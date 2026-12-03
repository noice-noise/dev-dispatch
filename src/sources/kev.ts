import { daysBetween } from "../date.ts";
import type { Item } from "../types.ts";

export const KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
const MAX_AGE_DAYS = 7;

interface KevEntry {
  cveID: string;
  vendorProject?: string;
  product?: string;
  vulnerabilityName?: string;
  dateAdded: string;
}

export const nvdUrl = (cve: string) => `https://nvd.nist.gov/vuln/detail/${cve}`;

/** KEV entries added within the last 7 days, newest first. */
export function parseKev(json: unknown, today: string): Item[] {
  const entries = ((json as { vulnerabilities?: KevEntry[] }).vulnerabilities ?? []).filter(
    (e) => e.cveID && e.dateAdded && daysBetween(e.dateAdded, today) <= MAX_AGE_DAYS,
  );
  entries.sort((a, b) => b.dateAdded.localeCompare(a.dateAdded));
  return entries.map((e) => ({
    id: e.cveID,
    section: "security",
    title: [e.cveID, e.vulnerabilityName?.trim()].filter(Boolean).join(" "),
    context: [[e.vendorProject, e.product].map((s) => s?.trim()).filter(Boolean).join(" "), "actively exploited (KEV)"]
      .filter(Boolean)
      .join(" · "),
    url: nvdUrl(e.cveID),
    source: "kev",
  }));
}
