import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectPackages, syncAllowlist } from "../scripts/sync-allowlist.ts";

function devDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "devdir-"));
  const pkg = (path: string, deps: object, devDeps: object = {}) => {
    mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, path, "package.json"), JSON.stringify({ dependencies: deps, devDependencies: devDeps }));
  };
  pkg("app-a", { next: "1", react: "1" }, { typescript: "1" });
  pkg("app-b", { react: "1", zod: "1" });
  pkg("app-a/.next", { "should-not-appear": "1" });
  pkg("app-b/node_modules/dep", { "nor-this": "1" });
  mkdirSync(join(dir, "not-a-project"));
  return dir;
}

test("collectPackages unions direct deps of depth-1 projects, sorted", () => {
  assert.deepEqual(collectPackages(devDir()), ["next", "react", "typescript", "zod"]);
});

test("syncAllowlist rewrites npmPackages only and reports the diff", () => {
  const dir = devDir();
  const file = join(mkdtempSync(join(tmpdir(), "allow-")), "allowlist.json");
  writeFileSync(file, JSON.stringify({ products: ["Chrome"], npmPackages: ["old-pkg", "react"] }));
  const diff = syncAllowlist(dir, file);
  assert.deepEqual(diff, { added: ["next", "typescript", "zod"], removed: ["old-pkg"] });
  const out = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(out, { products: ["Chrome"], npmPackages: ["next", "react", "typescript", "zod"] });
});

test("syncAllowlist keeps keys it does not own, such as nvdAliases", () => {
  const file = join(mkdtempSync(join(tmpdir(), "allow-")), "allowlist.json");
  writeFileSync(file, JSON.stringify({ products: ["Node.js"], npmPackages: [], nvdAliases: { "Node.js": ["nodejs/node"] } }));
  syncAllowlist(devDir(), file);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).nvdAliases, { "Node.js": ["nodejs/node"] });
});
