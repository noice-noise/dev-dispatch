import { matchesProduct, type Allowlist } from "../allowlist.ts";
import type { Item } from "../types.ts";

interface Advisory {
  ghsa_id: string;
  cve_id?: string | null;
  summary: string;
  html_url: string;
  cvss?: { score?: number | null } | null;
  vulnerabilities?: { package?: { name?: string }; first_patched_version?: string | null }[];
}

/** Seen-state dedup lets items capped out today, or missed by a failed run, appear on a later day. */
export const LOOKBACK_DAYS = 7;

export function ghsaUrl(now: Date): string {
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const params = new URLSearchParams({ ecosystem: "npm", severity: "critical", per_page: "100", published: `>=${since}` });
  return `https://api.github.com/advisories?${params}`;
}

/**
 * Critical npm advisories that hit an allowlisted package, or whose summary names
 * an allowlisted product (catches transitive packages such as react-server-dom-*).
 */
export function parseGhsa(json: unknown, allow: Allowlist): Item[] {
  const out: Item[] = [];
  for (const a of (json as Advisory[]) ?? []) {
    const vulns = a.vulnerabilities ?? [];
    const hit = vulns.find((v) => v.package?.name && allow.npmPackages.includes(v.package.name));
    const byProduct = !hit && matchesProduct(a.summary, allow.products);
    if (!hit && !byProduct) continue;
    const vuln = hit ?? vulns[0];
    const pkg = vuln?.package?.name ?? "";
    const named = byProduct || !pkg || a.summary.toLowerCase().startsWith(pkg.toLowerCase());
    out.push({
      id: a.cve_id ?? a.ghsa_id,
      section: "security",
      title: named ? a.summary : `${pkg}: ${a.summary}`,
      context: `CVSS ${a.cvss?.score ?? "n/a"} · fix ${vuln?.first_patched_version ?? "none yet"}`,
      url: a.html_url,
      source: "ghsa",
    });
  }
  return out;
}
