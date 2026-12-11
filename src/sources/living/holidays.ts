import { existsSync, readFileSync } from "node:fs";
import { dayLabel, daysBetween } from "../../date.ts";
import { getJson } from "../../http.ts";
import type { FetchFn, Item } from "../../types.ts";

export interface Holiday {
  date: string;
  name: string;
}

const WINDOW_DAYS = 14;
const SOURCE_URL = "https://www.officialgazette.gov.ph/nationwide-holidays/";

export function nagerUrl(year: number): string {
  return `https://date.nager.at/api/v3/PublicHolidays/${year}/PH`;
}

export function parseNager(json: unknown): Holiday[] {
  return Array.isArray(json) ? json.filter((h) => h?.date && h?.name).map((h) => ({ date: String(h.date), name: String(h.name) })) : [];
}

/** Local dates from config: "MM-DD" repeats every year, "YYYY-MM-DD" is one day. */
function loadLocal(path: string, years: number[]): Holiday[] {
  if (!existsSync(path)) return [];
  const entries = JSON.parse(readFileSync(path, "utf8")) as Holiday[];
  return entries.flatMap((h) => (/^\d{2}-\d{2}$/.test(h.date) ? years.map((y) => ({ date: `${y}-${h.date}`, name: h.name })) : [h]));
}

/** The earliest holiday from today through the next 14 days. */
export function nextHoliday(list: Holiday[], today: string, days = WINDOW_DAYS): Item | null {
  const next = list
    .map((h) => ({ ...h, in: daysBetween(today, h.date) }))
    .filter((h) => h.in >= 0 && h.in <= days)
    .sort((a, b) => a.in - b.in)[0];
  if (!next) return null;
  return {
    id: "holiday",
    section: "living",
    sticky: true,
    title: `🗓 ${dayLabel(next.date)}: ${next.name}`,
    context: next.in === 0 ? "today" : next.in === 1 ? "tomorrow" : `in ${next.in} days`,
    url: SOURCE_URL,
  };
}

/** This year's PH holidays (and next year's in December) plus local dates. */
export async function fetchHolidays(fetchFn: FetchFn, today: string, localPath: string): Promise<Item[]> {
  const year = Number(today.slice(0, 4));
  const years = today.slice(5, 7) === "12" ? [year, year + 1] : [year];
  const lists = await Promise.allSettled(years.map(async (y) => parseNager(await getJson(fetchFn, nagerUrl(y)))));
  // This year's list is required; next year's (December only) is a bonus that may not be published yet.
  if (lists[0].status === "rejected") throw lists[0].reason;
  const national = lists.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const item = nextHoliday([...national, ...loadLocal(localPath, years)], today);
  return item ? [item] : [];
}
