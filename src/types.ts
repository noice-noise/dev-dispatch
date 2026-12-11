export type SectionId = "security" | "ai" | "trending" | "living" | "verse";

export const SECTION_ORDER: readonly SectionId[] = ["security", "ai", "trending", "living", "verse"];

export interface Item {
  id: string;
  section: SectionId;
  title: string;
  context: string;
  url: string;
  /** Which security feed produced the item; used to cap KEV slots. */
  source?: "kev" | "ghsa" | "nvd";
  /** Rebuilt every run (peso, fuel, holiday lines): skips the seen check and is never recorded. */
  sticky?: boolean;
  /** Cost-of-living headline topic; the digest keeps one headline per topic. */
  topic?: string;
  /** Bible version of a verse item. */
  version?: "ESV" | "KJV";
}

export interface SectionResult {
  section: SectionId;
  status: "ok" | "empty" | "unavailable";
  items: Item[];
}

export interface Digest {
  date: string;
  sections: SectionResult[];
}

export interface SeenEntry {
  id: string;
  section: SectionId;
  date: string;
}

export interface HistoryEntry {
  date: string;
  html: string;
}

export type FetchFn = typeof fetch;
