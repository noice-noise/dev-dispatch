import { matchesAffected, matchesProduct } from "../allowlist.ts";
import type { Item } from "../types.ts";
import { LOOKBACK_DAYS } from "./ghsa.ts";
import { nvdUrl } from "./kev.ts";

const MIN_SCORE = 9.0;
const TITLE_CHARS = 110;

interface Cve {
  id: string;
  descriptions?: { lang: string; value: string }[];
  affected?: { affectedData?: { vendor?: string; product?: string }[] }[];
  metrics?: Record<string, { cvssData?: { baseScore?: number } }[]>;
}

export function nvdApiUrl(now: Date): string {
  const params = new URLSearchParams({
    pubStartDate: new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString(),
    pubEndDate: now.toISOString(),
    cvssV3Severity: "CRITICAL",
  });
  return `https://services.nvd.nist.gov/rest/json/cves/2.0?${params}`;
}

/**
 * NVD's cvssV3Severity filter only matches NVD's own (Primary) score, so a critical CVE
 * scored only by its CNA, still waiting for NVD analysis, never matches it. This second
 * query takes every CVE of the last RECENT_HOURS unfiltered and scores them locally.
 * 30 hours covers one daily run plus slack and fits one page (a week is about 4,600 CVEs).
 */
export const RECENT_HOURS = 30;

export function nvdRecentUrl(now: Date): string {
  const params = new URLSearchParams({
    pubStartDate: new Date(now.getTime() - RECENT_HOURS * 3_600_000).toISOString(),
    pubEndDate: now.toISOString(),
    resultsPerPage: "2000",
  });
  return `https://services.nvd.nist.gov/rest/json/cves/2.0?${params}`;
}

/** Highest base score across every CVSS metric and source (NVD or CNA). */
const maxScore = (cve: Cve) =>
  Math.max(0, ...Object.values(cve.metrics ?? {}).flat().map((m) => m.cvssData?.baseScore ?? 0));

/**
 * Critical CVEs that affect an allowlisted product, highest score first. The affected
 * vendor/product entries decide; a stack name the description merely mentions ("a Java
 * JAR", "the Node.js process") does not count. CVEs with no affected entries fall back
 * to the description.
 */
export function parseNvd(json: unknown, products: string[], aliases: Record<string, string[]> = {}): Item[] {
  const scored: { item: Item; score: number }[] = [];
  for (const { cve } of (json as { vulnerabilities?: { cve: Cve }[] }).vulnerabilities ?? []) {
    const score = maxScore(cve);
    if (score < MIN_SCORE) continue;
    const desc = cve.descriptions?.find((d) => d.lang === "en")?.value ?? "";
    const affected = (cve.affected ?? []).flatMap((a) => a.affectedData ?? []);
    const product = affected.length ? matchesAffected(affected, products, aliases) : matchesProduct(desc, products);
    if (!product) continue;
    const short = desc.length > TITLE_CHARS ? `${desc.slice(0, TITLE_CHARS)}…` : desc;
    scored.push({
      score,
      item: { id: cve.id, section: "security", title: `${cve.id} ${short}`, context: `CVSS ${score} · ${product}`, url: nvdUrl(cve.id), source: "nvd" },
    });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.item);
}
