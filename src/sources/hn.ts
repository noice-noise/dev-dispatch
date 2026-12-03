import { getJson } from "../http.ts";
import type { FetchFn, Item } from "../types.ts";

export const AI_KEYWORDS = [
  "AI", "LLM", "LLMs", "GPT", "OpenAI", "Claude", "Anthropic", "Gemini", "Gemma", "Llama", "Mistral", "DeepSeek", "Qwen",
  "model", "models", "agent", "agents", "agentic", "inference", "transformer", "diffusion", "RAG", "fine-tuning",
  "MCP", "Copilot", "chatbot", "neural",
];

const KEYWORD_RE = new RegExp(`\\b(${AI_KEYWORDS.map((k) => k.replace(/-/g, "\\-")).join("|")})\\b`, "i");

interface Hit {
  objectID: string;
  title: string;
  url?: string | null;
  points: number;
  num_comments?: number;
}

export function hnSearchUrl(now: Date): string {
  const since = Math.floor(now.getTime() / 1000) - 86_400;
  const params = new URLSearchParams({ tags: "story", numericFilters: `points>50,created_at_i>${since}`, hitsPerPage: "100" });
  return `https://hn.algolia.com/api/v1/search?${params}`;
}

/** Stories whose title names an AI keyword, highest points first. */
export function parseHn(json: unknown): Item[] {
  const hits = ((json as { hits?: Hit[] }).hits ?? []).filter((h) => h.title && KEYWORD_RE.test(h.title));
  hits.sort((a, b) => b.points - a.points);
  return hits.map((h) => {
    const url = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
    const host = new URL(url).hostname.replace(/^www\./, "");
    return {
      id: `hn:${h.objectID}`,
      section: "ai",
      title: h.title,
      context: `${h.points} points · ${h.num_comments ?? 0} comments · ${host}`,
      url,
    };
  });
}

export async function fetchAi(fetchFn: FetchFn, now: Date): Promise<Item[]> {
  return parseHn(await getJson(fetchFn, hnSearchUrl(now)));
}
