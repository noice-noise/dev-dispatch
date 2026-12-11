import { readFileSync } from "node:fs";
import type { FetchFn } from "../src/types.ts";

export const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));

export const fixtureText = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

/**
 * Fake fetch routed by hostname. A number value answers with that status,
 * a string answers as text, anything else as JSON. Unknown hosts reject.
 */
export function stubFetch(
  routes: Record<string, unknown>,
  calls: { url: string; method: string; headers: Headers; body?: string }[] = [],
): FetchFn {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, method: init?.method ?? "GET", headers: new Headers(init?.headers), body: init?.body as string | undefined });
    const host = new URL(url).hostname;
    if (!(host in routes)) throw new Error(`no route for ${host}`);
    const value = routes[host];
    if (typeof value === "number") return new Response("error", { status: value });
    if (typeof value === "function") return (value as (u: string, i?: RequestInit) => Response | Promise<Response>)(url, init);
    if (typeof value === "string") return new Response(value, { status: 200 });
    return Response.json(value);
  }) as FetchFn;
}

/** Routes for every Cost of Living source, served from the living fixtures. */
export const livingRoutes = {
  "api.frankfurter.dev": fixture("living/fx.json"),
  "date.nager.at": (u: string) => Response.json(u.includes("/2027/") ? [] : fixture("living/nager-2026.json")),
  "mecomactan.com": fixtureText("living/meco.xml"),
  "www.philstar.com": (u: string) => new Response(fixtureText(u.includes("the-freeman") ? "living/freeman.xml" : "living/philstar.xml")),
  "cebudailynews.inquirer.net": fixtureText("living/cdn.xml"),
  "data.gmanetwork.com": fixtureText("living/gma.xml"),
  "business.inquirer.net": fixtureText("living/inquirer.xml"),
};
