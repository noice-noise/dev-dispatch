import { readFileSync } from "node:fs";

export interface Allowlist {
  products: string[];
  npmPackages: string[];
}

export function loadAllowlist(path: string): Allowlist {
  const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<Allowlist>;
  return { products: raw.products ?? [], npmPackages: raw.npmPackages ?? [] };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Returns the longest product named in `text` as a whole word (case-insensitive),
 * or null. Letters, digits, `_` and `-` on either side break the match, so
 * "Git" does not hit "GitHub" and "npm" does not hit "pnpm".
 */
export function matchesProduct(text: string, products: string[]): string | null {
  let best: string | null = null;
  for (const product of products) {
    if (best && product.length <= best.length) continue;
    if (new RegExp(`(?<![\\w-])${escape(product)}(?![\\w-])`, "i").test(text)) best = product;
  }
  return best;
}
