import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadAllowlist } from "./allowlist.ts";
import { digestDate } from "./date.ts";
import { buildDigest, networkFailed } from "./digest.ts";
import { postDiscord, renderDiscord } from "./outputs/discord.ts";
import { renderDigestHtml, renderFeed, renderIndex, upsertHistory } from "./outputs/rss.ts";
import { fetchAi } from "./sources/hn.ts";
import { fetchLiving } from "./sources/living/index.ts";
import { fetchSecurity } from "./sources/security.ts";
import { fetchTrending } from "./sources/trending.ts";
import { fetchVerse } from "./sources/verse.ts";
import { loadSeen, pruneSeen, recordSeen, saveSeen } from "./state.ts";
import type { FetchFn, HistoryEntry } from "./types.ts";

export interface RunOptions {
  now: Date;
  root: string;
  dryRun: boolean;
  /** Post again even if today's digest is already in history. */
  force?: boolean;
  fetchFn: FetchFn;
  env: { DISCORD_WEBHOOK_URL?: string; GITHUB_TOKEN?: string; SITE_URL?: string; ESV_API_KEY?: string };
  log: (s: string) => void;
}

const DEFAULT_SITE_URL = "https://noice-noise.github.io/dev-dispatch/";

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function loadHistory(path: string): HistoryEntry[] {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as HistoryEntry[]) : [];
}

/**
 * One dispatch run. Order: build, post, then write state. Nothing is written
 * unless the post succeeded (dry run writes only the feed). A day already in
 * history is skipped unless forced, so a late or repeated trigger never posts
 * twice. Returns the exit code.
 */
export async function run(opts: RunOptions): Promise<number> {
  const { now, root, fetchFn, env, log } = opts;
  const today = digestDate(now);
  const paths = {
    allowlist: join(root, "config/allowlist.json"),
    verses: join(root, "data/verses.json"),
    localHolidays: join(root, "config/local-holidays.json"),
    seen: join(root, "state/seen.json"),
    history: join(root, "state/history.json"),
    feed: join(root, "docs/feed.xml"),
    index: join(root, "docs/index.html"),
  };
  const allow = loadAllowlist(paths.allowlist);
  const seen = loadSeen(paths.seen);
  const history = loadHistory(paths.history);

  if (!opts.dryRun && !opts.force && history.some((h) => h.date === today)) {
    log(`digest ${today} already posted; skipping (force to repost)`);
    return 0;
  }

  const digest = await buildDigest(
    {
      security: () => fetchSecurity(fetchFn, now, allow, env.GITHUB_TOKEN),
      ai: () => fetchAi(fetchFn, now),
      trending: () => fetchTrending(fetchFn),
      living: () => fetchLiving(fetchFn, now, today, paths.localHolidays),
      verse: () => fetchVerse(today, { fetchFn, key: env.ESV_API_KEY, path: paths.verses, onFallback: (r) => log(`ESV unavailable, KJV shown: ${r}`) }),
    },
    seen,
    today,
    15_000,
    (section, err) => log(`${section} unavailable: ${err instanceof Error ? err.message : String(err)}`),
  );
  log(`digest ${today}: ${digest.sections.map((s) => `${s.section}=${s.status}(${s.items.length})`).join(" ")}`);

  if (networkFailed(digest)) {
    log("every network source failed; nothing posted");
    return 1;
  }

  const payload = renderDiscord(digest);
  const nextHistory = upsertHistory(history, { date: today, html: renderDigestHtml(digest) });
  const feed = renderFeed(nextHistory, env.SITE_URL || DEFAULT_SITE_URL);

  if (opts.dryRun) {
    const hidden = { ...digest, sections: digest.sections.map((s) => ({ ...s, items: s.items.map((i) => (i.version === "ESV" ? { ...i, context: "(ESV text hidden in dry run)" } : i)) })) };
    log(JSON.stringify(renderDiscord(hidden), null, 2));
    write(paths.feed, feed);
    write(paths.index, renderIndex(nextHistory));
    log(`dry run: wrote ${paths.feed}, posted nothing, state unchanged`);
    return 0;
  }

  if (!env.DISCORD_WEBHOOK_URL) {
    log("DISCORD_WEBHOOK_URL is not set");
    return 1;
  }

  try {
    await postDiscord(fetchFn, env.DISCORD_WEBHOOK_URL, payload);
  } catch (err) {
    log(`post failed, state unchanged: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }

  const shown = digest.sections.flatMap((s) => s.items);
  saveSeen(paths.seen, pruneSeen(recordSeen(seen, shown, today), today));
  write(paths.history, JSON.stringify(nextHistory, null, 2) + "\n");
  write(paths.feed, feed);
  write(paths.index, renderIndex(nextHistory));
  log(`posted ${shown.length} items, state saved`);
  return 0;
}

if (import.meta.main) {
  const code = await run({
    now: new Date(),
    root: fileURLToPath(new URL("..", import.meta.url)),
    dryRun: process.argv.includes("--dry-run"),
    force: process.argv.includes("--force") || process.env.FORCE === "true",
    fetchFn: fetch,
    env: {
      DISCORD_WEBHOOK_URL: process.env.DISCORD_WEBHOOK_URL,
      GITHUB_TOKEN: process.env.GITHUB_TOKEN,
      SITE_URL: process.env.SITE_URL,
      ESV_API_KEY: process.env.ESV_API_KEY,
    },
    log: (s) => console.log(s),
  });
  process.exit(code);
}
