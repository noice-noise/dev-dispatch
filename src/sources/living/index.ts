import { getText } from "../../http.ts";
import { withTimeout } from "../../timeout.ts";
import type { FetchFn, Item } from "../../types.ts";
import { fuelLine } from "./fuel.ts";
import { fetchFx } from "./fx.ts";
import { fetchHolidays } from "./holidays.ts";
import { fetchMeco } from "./meco.ts";
import { classify, FEEDS, pickHeadlines, type Article } from "./news.ts";
import { parseRss } from "./rss.ts";

/**
 * The Cost of Living section: peso, fuel, holiday and MECO lines, then headline candidates. Each source has
 * its own timeout and fails alone; the section fails only when every source does.
 */
export async function fetchLiving(fetchFn: FetchFn, now: Date, today: string, localHolidaysPath: string, timeoutMs = 10_000): Promise<Item[]> {
  const t = <T>(p: Promise<T>) => withTimeout(p, timeoutMs);
  const [fx, holidays, meco, ...feeds] = await Promise.allSettled([
    t(fetchFx(fetchFn, today)),
    t(fetchHolidays(fetchFn, today, localHolidaysPath)),
    t(fetchMeco(fetchFn, now)),
    ...FEEDS.map((f) => t(getText(fetchFn, f.url)).then((xml) => parseRss(xml).map((item): Article => ({ item, outlet: f.outlet, cebu: f.cebu })))),
  ]);
  const all = [fx, holidays, meco, ...feeds];
  if (all.every((r) => r.status === "rejected")) throw new Error("every cost of living source failed");
  const ok = <T>(r: PromiseSettledResult<T[]>): T[] => (r.status === "fulfilled" ? r.value : []);

  const articles = feeds.flatMap(ok);
  const fuel = fuelLine(articles.filter((a) => classify(a.item.title, a.item.summary) === "fuel"), today);
  return [...ok(fx), ...(fuel.line ? [fuel.line] : []), ...ok(holidays), ...ok(meco), ...pickHeadlines(articles, now, fuel.used)];
}
