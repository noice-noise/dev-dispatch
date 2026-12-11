import { arrangeLiving } from "./sources/living/news.ts";
import { arrangeSecurity } from "./sources/security.ts";
import { isFresh } from "./state.ts";
import { withTimeout } from "./timeout.ts";
import { SECTION_ORDER, type Digest, type SectionId, type SectionResult, type SeenEntry, type Item } from "./types.ts";

export type SourceFn = () => Promise<Item[]>;

export const MAX_ITEMS: Record<SectionId, number> = { security: 5, ai: 5, trending: 5, living: 9, verse: 1 };

/** Runs every source with a timeout, drops seen items, caps each section. */
export async function buildDigest(
  sources: Record<SectionId, SourceFn>,
  seen: SeenEntry[],
  today: string,
  timeoutMs = 15_000,
  onError: (section: SectionId, err: unknown) => void = () => {},
): Promise<Digest> {
  const settled = await Promise.allSettled(SECTION_ORDER.map((s) => withTimeout(sources[s](), timeoutMs)));
  const sections: SectionResult[] = SECTION_ORDER.map((section, i) => {
    const r = settled[i];
    if (r.status === "rejected") {
      onError(section, r.reason);
      return { section, status: "unavailable", items: [] };
    }
    const fresh = r.value.filter((item) => isFresh(item, seen, today));
    const arranged = section === "security" ? arrangeSecurity(fresh) : section === "living" ? arrangeLiving(fresh) : fresh;
    const items = arranged.slice(0, MAX_ITEMS[section]);
    return { section, status: items.length ? "ok" : "empty", items };
  });
  return { date: today, sections };
}

export function networkFailed(d: Digest): boolean {
  return d.sections.filter((s) => s.section !== "verse").every((s) => s.status === "unavailable");
}
