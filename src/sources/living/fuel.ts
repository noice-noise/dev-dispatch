import { dayLabel, daysBetween, digestDate } from "../../date.ts";
import type { Item } from "../../types.ts";
import type { FeedItem } from "./rss.ts";

export type Product = "gasoline" | "diesel" | "kerosene";

export interface FuelChange {
  product: Product;
  sign: "+" | "−";
  /** As written, normalized to ₱: "up to ₱0.40", "₱3.30 to ₱3.50". */
  amount: string;
}

const PRODUCTS: Product[] = ["gasoline", "diesel", "kerosene"];
const MAX_AGE_DAYS = 4;

const PESO = String.raw`(?:₱|Php\s?|P)(\d+(?:\.\d+)?)`;
const PER_LITER = String.raw`(?:\s*(?:/|per)\s*(?:liter|litre|L)\b)?`;
const MONEY = new RegExp(
  String.raw`(?:\b(up to|over|nearly|around|about|almost|less than|more than)\s+)?${PESO}${PER_LITER}(?:\s*(?:to|-|–)\s*${PESO}${PER_LITER})?`,
  "gi",
);
const MINUS = /\b(roll ?backs?|drops?|cuts?|decreases?|lower|down|reductions?|declines?|falls?)\b/i;
const PLUS = /\b(hikes?|increases?|rises?|rise|up|higher|raises?)\b/i;
/** Segments short enough that an amount belongs to the product beside it. */
const SEGMENT = /[.!?](?=\s|$)|[;,]|\band\b|\bwhile\b|\bbut\b/i;

/** Per-product price changes named in the text; the first mention of a product wins. */
export function parseFuel(text: string): FuelChange[] {
  const found = new Map<Product, FuelChange>();
  for (const segment of text.split(SEGMENT)) {
    const products = PRODUCTS.filter((p) => new RegExp(`\\b${p}\\b`, "i").test(segment) && !found.has(p));
    if (!products.length) continue;
    const money = [...segment.matchAll(MONEY)];
    if (!money.length) continue;
    const words = segment.replace(MONEY, " ");
    const minus = MINUS.test(words);
    const plus = PLUS.test(words);
    if (minus === plus) continue;
    const [, qualifier, from, to] = money[0];
    const amount = `${qualifier ? `${qualifier.toLowerCase()} ` : ""}₱${from}${to ? ` to ₱${to}` : ""}`;
    for (const product of products) found.set(product, { product, sign: minus ? "−" : "+", amount });
  }
  const order = (c: FuelChange) => text.toLowerCase().indexOf(c.product);
  return [...found.values()].sort((a, b) => order(a) - order(b));
}

const MONTH = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})\b/;
const MONTH_INDEX = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/** When the adjustment takes effect, as a Manila date, or null if the text does not say. */
export function effectiveDate(text: string, published: Date): string | null {
  const pub = digestDate(published);
  const m = text.match(MONTH);
  if (m) {
    const month = String(MONTH_INDEX.indexOf(m[1].slice(0, 3)) + 1).padStart(2, "0");
    const year = Number(pub.slice(0, 4));
    const date = `${year}-${month}-${m[2].padStart(2, "0")}`;
    return daysBetween(pub, date) < -7 ? `${year + 1}${date.slice(4)}` : date;
  }
  if (/\bnext week\b/i.test(text)) return addDays(pub, 8 - weekday(pub));
  if (/\b(tuesday|this week)\b/i.test(text)) return addDays(pub, (1 - weekday(pub) + 7) % 7);
  return null;
}

/**
 * The fuel line from articles the caller already classified as fuel. `used` holds the links of every
 * article the line covers (amounts parsed, adjustment not yet past) so they do not repeat as headlines.
 */
export function fuelLine(articles: { item: FeedItem; outlet: string }[], today: string): { line: Item | null; used: Set<string> } {
  const used = new Set<string>();
  let line: Item | null = null;
  const recent = articles
    .filter((a) => a.item.published && daysBetween(digestDate(a.item.published), today) <= MAX_AGE_DAYS)
    .sort((a, b) => b.item.published!.getTime() - a.item.published!.getTime());
  for (const { item, outlet } of recent) {
    const text = `${item.title}. ${item.summary}`;
    const changes = parseFuel(text);
    const when = effectiveDate(text, item.published!);
    if (!changes.length || !when || when < today) continue;
    used.add(item.link);
    if (line) continue;
    const parts = PRODUCTS.flatMap((p) => changes.filter((c) => c.product === p)).map((c) => `${c.product} ${c.sign}${c.amount}/L`);
    line = { id: "fuel", section: "living", sticky: true, title: `⛽ ${dayLabel(when)}: ${parts.join(", ")}`, context: outlet, url: item.link };
  }
  return { line, used };
}
