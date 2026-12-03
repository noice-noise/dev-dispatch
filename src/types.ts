export type SectionId = "security" | "ai" | "trending" | "verse";

export const SECTION_ORDER: readonly SectionId[] = ["security", "ai", "trending", "verse"];

export interface Item {
  id: string;
  section: SectionId;
  title: string;
  context: string;
  url: string;
  /** Which security feed produced the item; used to cap KEV slots. */
  source?: "kev" | "ghsa" | "nvd";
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
