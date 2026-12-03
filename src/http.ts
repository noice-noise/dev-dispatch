import type { FetchFn } from "./types.ts";

export const USER_AGENT = "dev-dispatch/0.1";

async function get(fetchFn: FetchFn, url: string, headers: Record<string, string>): Promise<Response> {
  const res = await fetchFn(url, { headers: { "User-Agent": USER_AGENT, ...headers } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res;
}

export async function getJson(fetchFn: FetchFn, url: string, headers: Record<string, string> = {}): Promise<unknown> {
  return (await get(fetchFn, url, headers)).json();
}

export async function getText(fetchFn: FetchFn, url: string, headers: Record<string, string> = {}): Promise<string> {
  return (await get(fetchFn, url, headers)).text();
}
