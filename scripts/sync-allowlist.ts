import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Direct dependencies and devDependencies of every `<devDir>/*\/package.json`, sorted and unique. */
export function collectPackages(devDir: string): string[] {
  const names = new Set<string>();
  for (const entry of readdirSync(devDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const file = join(devDir, entry.name, "package.json");
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, "utf8")) as { dependencies?: object; devDependencies?: object };
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) names.add(name);
  }
  return [...names].sort();
}

/** Rewrites `npmPackages` in the allowlist file from devDir; `products` is left untouched. */
export function syncAllowlist(devDir: string, allowlistPath: string): { added: string[]; removed: string[] } {
  const allow = JSON.parse(readFileSync(allowlistPath, "utf8")) as { products: string[]; npmPackages: string[] };
  const next = collectPackages(devDir);
  const before = new Set(allow.npmPackages);
  const diff = { added: next.filter((n) => !before.has(n)), removed: allow.npmPackages.filter((n) => !next.includes(n)) };
  writeFileSync(allowlistPath, JSON.stringify({ ...allow, npmPackages: next }, null, 2) + "\n");
  return diff;
}

if (import.meta.main) {
  const devDir = process.argv[2] ?? join(homedir(), "dev");
  const file = fileURLToPath(new URL("../config/allowlist.json", import.meta.url));
  const { added, removed } = syncAllowlist(devDir, file);
  console.log(`added (${added.length}): ${added.join(", ") || "none"}`);
  console.log(`removed (${removed.length}): ${removed.join(", ") || "none"}`);
}
