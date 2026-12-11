import type { Item } from "../../types.ts";
import type { FeedItem } from "./rss.ts";

export type Topic = "fuel" | "power" | "weather" | "inflation" | "lpg" | "food" | "water";

export interface Article {
  item: FeedItem;
  outlet: string;
  /** Cebu outlet (The Freeman, CDN): local topics need no place name. */
  cebu: boolean;
}

export const FEEDS: { outlet: string; url: string; cebu: boolean }[] = [
  { outlet: "The Freeman", url: "https://www.philstar.com/rss/the-freeman", cebu: true },
  { outlet: "CDN", url: "https://cebudailynews.inquirer.net/feed", cebu: true },
  { outlet: "GMA", url: "https://data.gmanetwork.com/gno/rss/money/feed.xml", cebu: false },
  { outlet: "Inquirer", url: "https://business.inquirer.net/feed", cebu: false },
  { outlet: "Philstar", url: "https://www.philstar.com/rss/business", cebu: false },
];

/** In priority order. Local topics only count with a Cebu outlet or a local place name. */
export const TOPICS: { topic: Topic; local: boolean; keywords: string[] }[] = [
  { topic: "fuel", local: false, keywords: ["fuel price", "fuel prices", "oil price", "oil prices", "oil firms", "pump price", "pump prices", "petroleum", "gasoline", "diesel", "kerosene"] },
  { topic: "power", local: true, keywords: ["power rate", "power rates", "electricity rate", "electricity rates", "MECO", "VECO", "ERC", "brownout", "brownouts", "power interruption", "power interruptions", "power outage", "power outages"] },
  { topic: "weather", local: true, keywords: ["PAGASA", "typhoon", "tropical storm", "tropical depression", "signal no.", "low pressure area", "habagat", "amihan", "class suspension", "classes suspended", "suspension of classes", "work suspension", "walang pasok"] },
  { topic: "inflation", local: false, keywords: ["inflation", "policy rate", "Monetary Board"] },
  { topic: "lpg", local: false, keywords: ["LPG", "cooking gas"] },
  { topic: "food", local: false, keywords: ["rice", "sugar", "pork", "chicken", "egg prices", "onion", "onions", "SRP", "price watch"] },
  { topic: "water", local: true, keywords: ["MCWD", "water interruption", "water supply", "water shortage"] },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MATCHERS = TOPICS.map((t) => ({ ...t, re: new RegExp(`(?<![\\w-])(${t.keywords.map(escape).join("|")})(?![\\w-])`, "i") }));
const PLACES = /(?<![\w-])(Cebu|Mactan|Lapu-Lapu|Visayas)(?![\w-])/i;
/** Phrases that contain a food keyword but are not about food. */
const NOT_FOOD = /\bpork barrel\b/gi;
const WINDOW_MS = 24 * 3_600_000;
const MAX_HEADLINES = 5;

/** First topic by priority whose keyword is in the title; local topics may also match the summary. */
export function classify(rawTitle: string, rawSummary: string): Topic | null {
  const [title, summary] = [rawTitle, rawSummary].map((s) => s.replace(NOT_FOOD, " "));
  return (MATCHERS.find((m) => m.re.test(title)) ?? MATCHERS.find((m) => m.local && m.re.test(summary)))?.topic ?? null;
}

export function localOk(text: string, cebuOutlet: boolean): boolean {
  return cebuOutlet || PLACES.test(text);
}

const PRIORITY = new Map(TOPICS.map((t, i) => [t.topic, i]));
const LOCAL = new Set(TOPICS.filter((t) => t.local).map((t) => t.topic));

/**
 * Candidate headlines from the last 24 hours, ranked by topic priority; within a topic the Cebu outlet
 * leads for local topics, then newest first. The digest keeps one per topic after the seen check.
 */
export function pickHeadlines(articles: Article[], now: Date, skip: Set<string>): Item[] {
  return articles
    .filter((a) => a.item.published && now.getTime() - a.item.published.getTime() <= WINDOW_MS && !skip.has(a.item.link))
    .map((a) => ({ a, topic: classify(a.item.title, a.item.summary) }))
    .filter((x): x is { a: Article; topic: Topic } => x.topic !== null && (!LOCAL.has(x.topic) || localOk(`${x.a.item.title} ${x.a.item.summary}`, x.a.cebu)))
    .sort(
      (x, y) =>
        PRIORITY.get(x.topic)! - PRIORITY.get(y.topic)! ||
        (LOCAL.has(x.topic) ? Number(y.a.cebu) - Number(x.a.cebu) : 0) ||
        y.a.item.published!.getTime() - x.a.item.published!.getTime(),
    )
    .map(({ a, topic }) => ({ id: `news:${a.item.link}`, section: "living", title: a.item.title, context: a.outlet, url: a.item.link, topic }));
}

/** After the seen check: every non-headline line, then the first headline of each topic, at most 5. */
export function arrangeLiving(items: Item[]): Item[] {
  const lines = items.filter((i) => !i.topic);
  const topics = new Set<string>();
  const headlines = items.filter((i) => i.topic && !topics.has(i.topic) && topics.add(i.topic)).slice(0, MAX_HEADLINES);
  return [...lines, ...headlines];
}
