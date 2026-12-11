import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { daysBetween } from "./date.ts";
import type { Item, SectionId, SeenEntry } from "./types.ts";

/** How long an item stays hidden after it was first shown. Verse is never deduped. */
export const WINDOW_DAYS: Record<SectionId, number> = { security: 30, ai: 30, trending: 7, living: 30, verse: 0 };

export function loadSeen(path: string): SeenEntry[] {
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, "utf8")) as SeenEntry[];
}

export function isFresh(item: Item, seen: SeenEntry[], today: string): boolean {
  if (item.section === "verse" || item.sticky) return true;
  const entry = seen.find((e) => e.id === item.id);
  if (!entry || entry.date === today) return true;
  return daysBetween(entry.date, today) > WINDOW_DAYS[item.section];
}

export function recordSeen(seen: SeenEntry[], items: Item[], today: string): SeenEntry[] {
  const out = [...seen];
  for (const item of items) {
    if (item.sticky) continue;
    const at = out.findIndex((e) => e.id === item.id);
    const fresh = { id: item.id, section: item.section, date: today };
    if (at === -1) out.push(fresh);
    // An entry past its window means the item is being shown again: restamp it.
    else if (daysBetween(out[at].date, today) > WINDOW_DAYS[item.section]) out[at] = fresh;
  }
  return out;
}

export function pruneSeen(seen: SeenEntry[], today: string): SeenEntry[] {
  return seen.filter((e) => daysBetween(e.date, today) <= WINDOW_DAYS[e.section]);
}

export function saveSeen(path: string, seen: SeenEntry[]): void {
  const sorted = [...seen].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(sorted, null, 2) + "\n");
}
