const MS_PER_DAY = 86_400_000;

const manila = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar date in Asia/Manila as YYYY-MM-DD. */
export function digestDate(now: Date): string {
  return manila.format(now);
}

function utcMs(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** 1-based day of the year for a YYYY-MM-DD date. */
export function dayOfYear(date: string): number {
  const year = Number(date.slice(0, 4));
  return (utcMs(date) - Date.UTC(year, 0, 1)) / MS_PER_DAY + 1;
}

/** Whole days from a to b (b minus a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcMs(b) - utcMs(a)) / MS_PER_DAY);
}

/** "Thu, Dec 24" for a YYYY-MM-DD date. */
export function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}
