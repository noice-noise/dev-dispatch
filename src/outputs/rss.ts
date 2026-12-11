import type { Digest, HistoryEntry, Item } from "../types.ts";
import { SECTION_STYLE } from "./discord.ts";

const KEEP = 30;

export const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Verse text never goes into the repo (ESV terms bar AI access), so the archive shows a labeled link only. */
const li = (i: Item) =>
  i.section === "verse"
    ? `<li><a href="${escapeXml(i.url)}">${escapeXml(i.version ? `${i.title} (${i.version})` : i.title)}</a></li>`
    : `<li><a href="${escapeXml(i.url)}">${escapeXml(i.title)}</a>${i.context ? ` · ${escapeXml(i.context)}` : ""}</li>`;
const STATUS = { empty: "Nothing new today.", unavailable: "Unavailable today." } as const;

export function renderDigestHtml(d: Digest): string {
  return d.sections
    .map((s) => {
      const body = s.status === "ok" ? s.items.map(li).join("") : `<li><em>${STATUS[s.status]}</em></li>`;
      return `<h3>${SECTION_STYLE[s.section].title}</h3><ul>${body}</ul>`;
    })
    .join("\n");
}

/** Replaces an entry with the same date, otherwise adds it; newest first, last 30 kept. */
export function upsertHistory(h: HistoryEntry[], entry: HistoryEntry, keep = KEEP): HistoryEntry[] {
  return [entry, ...h.filter((e) => e.date !== entry.date)].sort((a, b) => b.date.localeCompare(a.date)).slice(0, keep);
}

/** RFC 822 date at the digest's 05:47 Manila send time. */
export function pubDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const wd = d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
  const mon = d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short" });
  return `${wd}, ${date.slice(8, 10)} ${mon} ${date.slice(0, 4)} 05:47:00 +0800`;
}

export function renderFeed(h: HistoryEntry[], siteUrl: string): string {
  const items = h
    .map(
      (e) => `    <item>
      <title>Dev Dispatch · ${e.date}</title>
      <link>${escapeXml(siteUrl)}#${e.date}</link>
      <guid isPermaLink="false">dev-dispatch-${e.date}</guid>
      <pubDate>${pubDate(e.date)}</pubDate>
      <description>${escapeXml(e.html)}</description>
    </item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Dev Dispatch</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>Daily digest: security, AI, GitHub trending, cost of living, verse</description>
    <language>en-us</language>
${items}
  </channel>
</rss>
`;
}

/** Static page with every kept digest, one anchored section per day (RSS item links point here). */
export function renderIndex(h: HistoryEntry[]): string {
  const sections = h.map((e) => `<section id="${e.date}">\n<h2>Dev Dispatch · ${e.date}</h2>\n${e.html}\n</section>`).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dev Dispatch</title>
<link rel="alternate" type="application/rss+xml" title="Dev Dispatch" href="feed.xml">
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}section{margin-bottom:3rem}li{margin:.4rem 0}</style>
</head>
<body>
<h1>Dev Dispatch</h1>
<p><a href="feed.xml">RSS feed</a></p>
${sections}
</body>
</html>
`;
}
