import { getText } from "../http.ts";
import type { FetchFn, Item } from "../types.ts";

export const TRENDING_URL = "https://github.com/trending?since=daily";
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Strip tags, decode entities, collapse whitespace. */
export function htmlText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") return String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** Repos from the daily trending page, ranked by stars gained today (page order breaks ties). */
export function parseTrending(html: string): Item[] {
  const rows = html.split(/<article class="Box-row">/).slice(1).map((r) => r.split("</article>")[0]);
  const repos = rows.flatMap((row) => {
    const repo = row.match(/<h2[^>]*>[\s\S]*?href="\/([^"/]+\/[^"/]+)"/)?.[1];
    if (!repo) return [];
    const desc = htmlText(row.match(/<p class="col-9[^"]*">([\s\S]*?)<\/p>/)?.[1] ?? "");
    const lang = htmlText(row.match(/itemprop="programmingLanguage">([^<]*)</)?.[1] ?? "");
    const starsText = row.match(/([\d,]+) stars today/)?.[1];
    const stars = starsText ? Number(starsText.replace(/,/g, "")) : 0;
    const context = [starsText ? `★ +${starsText} today` : "", lang, desc].filter(Boolean).join(" · ");
    const item: Item = { id: repo, section: "trending", title: repo, context, url: `https://github.com/${repo}` };
    return [{ item, stars }];
  });
  return repos.sort((a, b) => b.stars - a.stars).map((r) => r.item);
}

export async function fetchTrending(fetchFn: FetchFn): Promise<Item[]> {
  const items = parseTrending(await getText(fetchFn, TRENDING_URL, { "User-Agent": BROWSER_UA }));
  if (items.length === 0) throw new Error("trending page had no repos (layout change?)");
  return items;
}
