import { readFileSync } from "node:fs";

export interface Allowlist {
  products: string[];
  npmPackages: string[];
  /**
   * NVD affected entries that count as a product, as lowercase "vendor/product" pairs.
   * A product listed here matches only these pairs; others match an affected entry
   * whose product (or "vendor product") equals the product name.
   */
  nvdAliases?: Record<string, string[]>;
}

export function loadAllowlist(path: string): Required<Allowlist> {
  const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<Allowlist>;
  return { products: raw.products ?? [], npmPackages: raw.npmPackages ?? [], nvdAliases: raw.nvdAliases ?? {} };
}

export interface Affected {
  vendor?: string;
  product?: string;
}

const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** The longest product whose NVD affected entry is listed, by alias pair or exact name, or null. */
export function matchesAffected(affected: Affected[], products: string[], aliases: Record<string, string[]> = {}): string | null {
  let best: string | null = null;
  for (const product of products) {
    if (best && product.length <= best.length) continue;
    const name = norm(product);
    const pairs = aliases[product];
    const hit = affected.some((a) => {
      const [vendor, prod] = [norm(a.vendor), norm(a.product)];
      return pairs ? pairs.includes(`${vendor}/${prod}`) : prod === name || `${vendor} ${prod}` === name;
    });
    if (hit) best = product;
  }
  return best;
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
