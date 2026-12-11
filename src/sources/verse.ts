import { readFile } from "node:fs/promises";
import { dayOfYear } from "../date.ts";
import { getJson } from "../http.ts";
import { withTimeout } from "../timeout.ts";
import type { FetchFn, Item } from "../types.ts";

export interface Verse {
  ref: string;
  /** KJV text (public domain), the fallback when the ESV is unavailable. */
  text: string;
}

export interface VerseOptions {
  fetchFn?: FetchFn;
  /** ESV API key; without one the KJV is used. */
  key?: string;
  path?: string | URL;
  timeoutMs?: number;
  /** Told why the ESV was skipped. Never includes the key. */
  onFallback?: (reason: string) => void;
}

const DEFAULT_PATH = new URL("../../data/verses.json", import.meta.url);
const ESV_API = "https://api.esv.org/v3/passage/text/";
const ESV_FLAGS = [
  "include-passage-references",
  "include-verse-numbers",
  "include-first-verse-numbers",
  "include-footnotes",
  "include-headings",
  "include-short-copyright",
];

/** One verse per day, rotating through the list by day of year, as the KJV item. */
export function pickVerse(verses: Verse[], date: string): Item {
  const v = verses[(dayOfYear(date) - 1) % verses.length];
  return {
    id: `verse:${v.ref}`,
    section: "verse",
    title: v.ref,
    context: v.text,
    url: `https://www.biblegateway.com/passage/?search=${encodeURIComponent(v.ref)}&version=KJV`,
    version: "KJV",
  };
}

export function esvUrl(ref: string): string {
  const params = new URLSearchParams({ q: ref });
  for (const flag of ESV_FLAGS) params.set(flag, "false");
  return `${ESV_API}?${params}`;
}

async function esvText(fetchFn: FetchFn, key: string, ref: string): Promise<string> {
  const json = (await getJson(fetchFn, esvUrl(ref), { Authorization: `Token ${key}` })) as { passages?: string[] };
  const text = (json.passages ?? []).join(" ").trim();
  if (!text) throw new Error("ESV API returned no passage");
  return text;
}

/**
 * Today's verse: ESV from the API when a key is set, else (or on any ESV failure) the bundled KJV.
 * ESV text is for Discord only; the renderers keep it out of the repo.
 */
export async function fetchVerse(date: string, opts: VerseOptions = {}): Promise<Item[]> {
  const verses = JSON.parse(await readFile(opts.path ?? DEFAULT_PATH, "utf8")) as Verse[];
  const kjv = pickVerse(verses, date);
  if (!opts.key || !opts.fetchFn) return [kjv];
  try {
    const text = await withTimeout(esvText(opts.fetchFn, opts.key, kjv.title), opts.timeoutMs ?? 8_000);
    return [{ ...kjv, context: text, url: `https://www.esv.org/${kjv.title.replace(/ /g, "+")}/`, version: "ESV" }];
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    opts.onFallback?.(reason.split(opts.key).join("<key>"));
    return [kjv];
  }
}
