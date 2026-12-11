import { getJson } from "../../http.ts";
import type { FetchFn, Item } from "../../types.ts";

/** Short "Mon D" label for a YYYY-MM-DD date. */
export function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

function minusDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** ECB reference rates via Frankfurter, last 7 days (ECB skips weekends and holidays). */
export function fxUrl(today: string): string {
  return `https://api.frankfurter.dev/v1/${minusDays(today, 7)}..?base=USD&symbols=PHP`;
}

/** Latest ₱ per US$ and its change from the previous published rate. */
export function parseFx(json: unknown): Item | null {
  const rates = (json as { rates?: Record<string, { PHP?: number }> }).rates ?? {};
  const days = Object.keys(rates).filter((d) => typeof rates[d]?.PHP === "number").sort();
  if (!days.length) return null;
  const last = days[days.length - 1];
  const rate = rates[last].PHP!;
  let change = "";
  if (days.length > 1) {
    const prev = rates[days[days.length - 2]].PHP!;
    const pct = ((rate - prev) / prev) * 100;
    const arrow = Math.abs(pct) < 0.05 ? "▬" : pct > 0 ? "▲" : "▼";
    change = `${arrow}${Math.abs(pct).toFixed(1)}% · `;
  }
  return {
    id: "fx",
    section: "living",
    sticky: true,
    title: `₱/US$ ${rate.toFixed(2)}`,
    context: `${change}ECB ${shortDate(last)}`,
    url: "https://www.frankfurter.app/",
  };
}

export async function fetchFx(fetchFn: FetchFn, today: string): Promise<Item[]> {
  const item = parseFx(await getJson(fetchFn, fxUrl(today)));
  return item ? [item] : [];
}
