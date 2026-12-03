import { readFile } from "node:fs/promises";
import { dayOfYear } from "../date.ts";
import type { Item } from "../types.ts";

export interface Verse {
  ref: string;
  text: string;
}

const DEFAULT_PATH = new URL("../../data/verses.json", import.meta.url);

/** One verse per day, rotating through the list by day of year. */
export function pickVerse(verses: Verse[], date: string): Item {
  const v = verses[(dayOfYear(date) - 1) % verses.length];
  return {
    id: `verse:${v.ref}`,
    section: "verse",
    title: v.ref,
    context: v.text,
    url: `https://www.biblegateway.com/passage/?search=${encodeURIComponent(v.ref)}&version=KJV`,
  };
}

export async function fetchVerse(date: string, path: string | URL = DEFAULT_PATH): Promise<Item[]> {
  const verses = JSON.parse(await readFile(path, "utf8")) as Verse[];
  return [pickVerse(verses, date)];
}
