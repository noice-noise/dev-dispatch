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

/** A peso amount; not part of a word, not "billion"/"million", not the start of a longer number. */
const NUMBER = String.raw`(\d+(?:\.\d+)?)(?!\d|\.\d|\s*(?:billion|million|trillion|[bmk]\b))`;
const PESO = String.raw`(?<!\w)(?:₱|Php\s?|P)${NUMBER}`;
const PER_LITER = String.raw`(?:\s*(?:/|per)\s*(?:liter|litre|L)\b)?`;
const QUALIFIER = String.raw`up to|as much as|at least|over|more than|less than|nearly|almost|around|about|roughly|approximately|some`;
const MONEY = new RegExp(
  String.raw`(?:\b(${QUALIFIER})\s+)?${PESO}${PER_LITER}(?:\s*(?:to|-|–)\s*(?:₱|Php\s?|P)?${NUMBER}${PER_LITER})?`,
  "gi",
);
/** Per-liter moves above this are prices or totals, not adjustments. */
const MAX_PER_LITER = 30;
const BETWEEN = /\bbetween\s+((?:₱|Php\s?|P)\d+(?:\.\d+)?)\s+and\s+((?:₱|Php\s?|P)?\d+(?:\.\d+)?)/gi;
const MINUS = /\b(roll ?backs?|drops?|cuts?|decreases?|lower|down|reductions?|declines?|falls?)\b/i;
const PLUS = /\b(hikes?|increases?|rises?|rise|up|higher|raises?)\b/i;
/** Segments short enough that an amount belongs to the product beside it. */
const SEGMENT = /[.!?](?=\s|$)|[;,]|\band\b|\bwhile\b|\bbut\b/i;

/** Per-product price changes named in the text; the first mention of a product wins. */
export function parseFuel(text: string): FuelChange[] {
  const found = new Map<Product, FuelChange>();
  for (const segment of text.replace(BETWEEN, "$1 to $2").split(SEGMENT)) {
    const products = PRODUCTS.filter((p) => new RegExp(`\\b${p}\\b`, "i").test(segment) && !found.has(p));
    if (!products.length) continue;
    const money = [...segment.matchAll(MONEY)].filter((m) => Number(m[2]) <= MAX_PER_LITER);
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

const MONTH = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})\b/g;
const MONTH_INDEX = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Adjustments are announced at most this many days ahead; other dates are references. */
const MAX_LEAD_DAYS = 10;
/** Weekdays (0 = Monday) on which "Tuesday" still means the coming one: Friday through Tuesday. */
const TUESDAY_AHEAD = new Set([4, 5, 6, 0, 1]);

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/** When the adjustment takes effect, as a Manila date, or null if the text names no upcoming date. */
export function effectiveDate(text: string, published: Date): string | null {
  const pub = digestDate(published);
  const year = Number(pub.slice(0, 4));
  for (const m of text.matchAll(MONTH)) {
    const md = `${String(MONTH_INDEX.indexOf(m[1].slice(0, 3)) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    const date = [year - 1, year, year + 1].map((y) => `${y}-${md}`).sort((a, b) => Math.abs(daysBetween(pub, a)) - Math.abs(daysBetween(pub, b)))[0];
    const lead = daysBetween(pub, date);
    if (lead >= 0 && lead <= MAX_LEAD_DAYS) return date;
  }
  if (/\bnext week\b/i.test(text)) return addDays(pub, 8 - weekday(pub));
  if (/\b(tuesday|this week)\b/i.test(text) && TUESDAY_AHEAD.has(weekday(pub))) return addDays(pub, (1 - weekday(pub) + 7) % 7);
  return null;
}

/**
 * The fuel line from articles the caller already classified as fuel. The newest article sets the date and
 * link; older articles for the same date fill in products it does not name. `used` holds the links of every
 * article the line covers (amounts parsed, adjustment not yet past) so they do not repeat as headlines.
 */
export function fuelLine(articles: { item: FeedItem; outlet: string }[], today: string): { line: Item | null; used: Set<string> } {
  const used = new Set<string>();
  const recent = articles
    .filter((a) => a.item.published && daysBetween(digestDate(a.item.published), today) <= MAX_AGE_DAYS)
    .sort((a, b) => b.item.published!.getTime() - a.item.published!.getTime());
  let lead: { when: string; link: string } | null = null;
  const byProduct = new Map<Product, FuelChange>();
  const outlets: string[] = [];
  for (const { item, outlet } of recent) {
    const text = `${item.title}. ${item.summary}`;
    const changes = parseFuel(text);
    const when = effectiveDate(text, item.published!);
    if (!changes.length || !when || when < today) continue;
    used.add(item.link);
    lead ??= { when, link: item.link };
    if (when !== lead.when) continue;
    let added = false;
    for (const c of changes) if (!byProduct.has(c.product)) byProduct.set(c.product, c), (added = true);
    if (added && !outlets.includes(outlet)) outlets.push(outlet);
  }
  if (!lead) return { line: null, used };
  const parts = PRODUCTS.filter((p) => byProduct.has(p)).map((p) => {
    const c = byProduct.get(p)!;
    return `${p} ${c.sign}${c.amount}/L`;
  });
  const line: Item = { id: "fuel", section: "living", sticky: true, title: `⛽ ${dayLabel(lead.when)}: ${parts.join(", ")}`, context: outlets.join(", "), url: lead.link };
  return { line, used };
}
