import { getText } from "../../http.ts";
import type { FetchFn, Item } from "../../types.ts";
import { shortDate } from "./fx.ts";
import { parseRss, type FeedItem } from "./rss.ts";

export const MECO_FEED = "https://mecomactan.com/feed/";
const MAX_AGE_MS = 3 * 86_400_000;
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

/** "DECEMBER 08, 2026 OUTAGE NOTICES" → "2026-12-08"; null when the title carries no date. */
function titleDate(title: string): string | null {
  const m = title.toUpperCase().match(/([A-Z]+)\s+(\d{1,2}),\s*(\d{4})/);
  const month = m ? MONTHS.indexOf(m[1]) + 1 : 0;
  return m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

/** Outage notice posts from the last 3 days, newest first. The notices are images, so only the post is linked. */
export function parseMeco(items: FeedItem[], now: Date): Item[] {
  return items
    .filter((i) => /outage/i.test(i.title) && i.published && now.getTime() - i.published.getTime() <= MAX_AGE_MS)
    .sort((a, b) => b.published!.getTime() - a.published!.getTime())
    .map((i) => {
      const date = titleDate(i.title);
      return {
        id: `meco:${i.link}`,
        section: "living",
        title: `⚡ MECO outage notices${date ? ` (${shortDate(date)})` : ""}`,
        context: "mecomactan.com",
        url: i.link,
      };
    });
}

export async function fetchMeco(fetchFn: FetchFn, now: Date): Promise<Item[]> {
  return parseMeco(parseRss(await getText(fetchFn, MECO_FEED)), now);
}
