# Dev Dispatch

A daily morning digest for developers (plus cost-of-living news for Mactan, Cebu), posted to a Discord channel and published as an RSS feed. It runs on GitHub Actions at 05:47 Philippine time (21:47 UTC). GitHub often starts scheduled runs hours late, so an optional Mac agent (below) starts the run on time, or as soon as the Mac is back on.

## Sections

| Section | Source | What gets in |
|---|---|---|
| 🔴 Security | [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog), [GitHub Advisory Database](https://github.com/advisories), [NVD](https://nvd.nist.gov/) | Up to 2 new KEV entries (last 7 days, any vendor), then critical npm advisories for allowlisted packages or products, then NVD CVEs with CVSS 9.0+ that name an allowlisted product. Leftover KEV entries fill any empty slots or show on a later day |
| 🤖 AI | [Hacker News](https://news.ycombinator.com/) via the Algolia API | Stories from the last 24 hours with 50+ points whose title names an AI keyword |
| ⭐ GitHub Trending | [github.com/trending](https://github.com/trending) | Top repos by stars gained today |
| 💸 Cost of Living | [Frankfurter](https://frankfurter.dev/) (ECB rates), [Nager.Date](https://date.nager.at/), [MECO](https://mecomactan.com/), and the GMA Money, Inquirer Business, Philstar Business, The Freeman and Cebu Daily News feeds | ₱ per US$ every day; next week's fuel adjustment per product once the news reports it; the next holiday within 14 days; new MECO outage notices; then up to 5 headlines, one per topic (fuel, power, weather and suspensions, inflation and BSP, LPG, food, water) from the last 24 hours. Power, weather and water headlines only count from a Cebu outlet or when they name Cebu, Mactan, Lapu-Lapu or the Visayas |
| 📖 Verse of the Day | [ESV API](https://api.esv.org/) when `ESV_API_KEY` is set, else `data/verses.json` (KJV) | One verse, rotating by day of year |

Each section shows at most 5 items (the Cost of Living section adds its fixed lines on top). An item shown once stays hidden for 30 days (7 days for trending repos). A source that fails or times out shows "Unavailable today" and the rest of the digest still posts.

## Run locally

Requires Node 24 or newer.

```bash
npm ci
npm run check            # typecheck + tests
node src/main.ts --dry-run
```

A dry run prints the Discord payload and writes `docs/feed.xml`. It posts nothing and leaves `state/` alone.

## Local holidays

Nager.Date carries the national holidays only. Add Cebu or Lapu-Lapu City dates to `config/local-holidays.json`:

```json
[{ "date": "04-27", "name": "Kadaugan sa Mactan" }]
```

`MM-DD` repeats every year; `YYYY-MM-DD` is a single day. Check each date against the current proclamation.

## ESV verse

The verse is ESV when the repository secret `ESV_API_KEY` is set, and KJV otherwise or whenever the ESV API fails. Get a key by creating an application at [api.esv.org](https://api.esv.org/account/create-application/) (approval can take a few weeks), then:

```bash
pbpaste | gh secret set ESV_API_KEY
```

ESV text goes to Discord only, with Crossway's copyright notice in the embed footer. It is never written to `state/`, `docs/` or any other file in this repo: Crossway's terms bar ESV text from AI processing, and this repo is maintained with AI tools. The RSS feed and archive page show the verse as a labeled link. Do not put this repo under a Creative Commons license; the ESV terms forbid ESV text in CC-licensed works.

## Allowlist

`config/allowlist.json` decides which security items count:

- `products`: for NVD, matched against each CVE's affected vendor/product entries (the product field, or "vendor product", must equal the name); a CVE with no affected entries is matched on its description instead. Also matched as whole words against GitHub advisory summaries.
- `nvdAliases`: for products whose NVD entries go by another name, the lowercase `vendor/product` pairs that count, such as `"Node.js": ["nodejs/node"]`. A product listed here matches only these pairs, which also keeps out look-alikes such as `chrome-php/chrome`.
- `npmPackages`: npm package names matched against GitHub advisories.

Edit `products` and `nvdAliases` by hand. Refresh `npmPackages` from your local projects with:

```bash
npm run sync-allowlist            # reads ~/dev/*/package.json
npm run sync-allowlist -- ../src  # or another folder
```

Commit the result; the workflow only sees what is in the repo.

## Setup

1. Push this repo to GitHub.
2. Settings → Pages: deploy from branch `main`, folder `/docs`.
3. Create a webhook in the Discord channel (Channel settings → Integrations → Webhooks) and store it as a repository secret:

   ```bash
   gh secret set DISCORD_WEBHOOK_URL
   ```

4. Run it once by hand: `gh workflow run dispatch.yml`.

The feed is served at `https://<owner>.github.io/dev-dispatch/feed.xml`.

## How a run works

1. Build the digest from all sources (15 s timeout each), skipping items already shown.
2. Post to Discord.
3. Only if the post succeeded: update `state/seen.json`, `state/history.json` and `docs/feed.xml`, and commit them.

If the post fails, nothing is committed and the run fails, so GitHub emails the repo owner.

A run on a day that is already posted does nothing, so a late scheduled run after an on-time one never posts twice. To repost on purpose (same digest, same RSS item), force it:

```bash
gh workflow run dispatch.yml -f force=true
```

## Mac catch-up agent

`scripts/mac/catchup.sh` starts today's run with `gh workflow run` once it is past 05:47 and no run has succeeded today. A launchd agent calls it at 05:47, at login and every 30 minutes, so:

- Mac awake at 05:47: the digest goes out at 05:47.
- Mac asleep: launchd runs the job on wake.
- Mac off: the job runs at login; without network yet, the next 30-minute check retries.

It stops after 3 failed runs in a day. Once a run has succeeded it remembers that in `~/Library/Caches/dev-dispatch/done` and makes no more API calls that day. GitHub's own schedule stays on as a backup for days the Mac stays off.

Install (uses your existing `gh` login, no new token):

```bash
scripts/mac/install.sh
```

Log: `~/Library/Logs/dev-dispatch-catchup.log`. Remove with `scripts/mac/install.sh --uninstall`.
