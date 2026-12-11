import { dayLabel } from "../date.ts";
import type { Digest, FetchFn, Item, SectionId, SectionResult } from "../types.ts";

export interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  footer?: { text: string };
}

export interface DiscordPayload {
  content: string;
  embeds: DiscordEmbed[];
}

export const SECTION_STYLE: Record<SectionId, { title: string; color: number }> = {
  security: { title: "🔴 Security", color: 0xd93025 },
  ai: { title: "🤖 AI", color: 0x7c4dff },
  trending: { title: "⭐ GitHub Trending", color: 0xf9ab00 },
  living: { title: "💸 Cost of Living", color: 0x00897b },
  verse: { title: "📖 Verse of the Day", color: 0x1e8e3e },
};

const MAX_DESCRIPTION = 4096;
const MAX_TOTAL = 6000;
/** Verses are never shortened by the size budget; the longest bundled one is about 200 chars. */
const VERSE_MAX = 400;
/** Crossway's standard notice, required wherever ESV text is shown. */
export const ESV_NOTICE =
  "Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.";
const STATUS_LINE = { empty: "_Nothing new today._", unavailable: "_Unavailable today._" } as const;

const escapeMd = (s: string) => s.replace(/[\\[\]*_~`|]/g, "\\$&");
const linkUrl = (u: string) => u.replace(/\(/g, "%28").replace(/\)/g, "%29");
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, Math.max(0, max - 1))}…` : s);

function line(item: Item, titleMax: number, contextMax: number): string {
  if (item.section === "verse") {
    const label = item.version ? `${item.title} (${item.version})` : item.title;
    return `[${escapeMd(label)}](${linkUrl(item.url)}) "${escapeMd(cut(item.context, VERSE_MAX))}"`;
  }
  const link = `[${escapeMd(cut(item.title, titleMax))}](${linkUrl(item.url)})`;
  const context = contextMax > 0 ? cut(item.context, contextMax) : "";
  return context ? `• ${link} · ${escapeMd(context)}` : `• ${link}`;
}

function describe(s: SectionResult, titleMax: number, contextMax: number): string {
  if (s.status !== "ok") return STATUS_LINE[s.status];
  return cut(s.items.map((i) => line(i, titleMax, contextMax)).join("\n"), MAX_DESCRIPTION);
}

export const headerDate = dayLabel;

const size = (p: DiscordPayload) =>
  p.content.length + p.embeds.reduce((n, e) => n + e.title.length + e.description.length + (e.footer?.text.length ?? 0), 0);

const hasEsv = (s: SectionResult) => s.status === "ok" && s.items.some((i) => i.version === "ESV");

/** One embed per section. Shrinks context, then titles, until the message fits Discord's 6000-char cap. */
export function renderDiscord(d: Digest): DiscordPayload {
  const content = `📰 **Dev Dispatch** · ${headerDate(d.date)}`;
  const build = (titleMax: number, contextMax: number): DiscordPayload => ({
    content,
    embeds: d.sections.map((s) => ({
      ...SECTION_STYLE[s.section],
      description: describe(s, titleMax, contextMax),
      ...(hasEsv(s) ? { footer: { text: ESV_NOTICE } } : {}),
    })),
  });
  let titleMax = 120;
  let contextMax = 140;
  let payload = build(titleMax, contextMax);
  while (size(payload) > MAX_TOTAL && (contextMax > 0 || titleMax > 20)) {
    if (contextMax > 0) contextMax = Math.max(0, contextMax - 20);
    else titleMax -= 20;
    payload = build(titleMax, contextMax);
  }
  return payload;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Posts the payload. Errors never contain the webhook URL. Retries once on 429. */
export async function postDiscord(fetchFn: FetchFn, webhookUrl: string, payload: DiscordPayload): Promise<void> {
  const url = new URL(webhookUrl);
  url.searchParams.set("wait", "true");
  const send = async () => {
    try {
      return await fetchFn(url.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Discord webhook request failed: ${msg.split(webhookUrl).join("<webhook>").split(url.toString()).join("<webhook>")}`);
    }
  };

  let res = await send();
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
    await sleep(Math.min(Number(body.retry_after ?? 1), 30) * 1000);
    res = await send();
  }
  if (!res.ok) throw new Error(`Discord webhook answered ${res.status}`);
}
