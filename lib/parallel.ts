// Parallel API client. Docs: https://docs.parallel.ai
// - Search API:    POST /v1/search     (header x-api-key)        fast web search with excerpts
// - Responses API: POST /v1/responses  (Authorization: Bearer)   grounded text answers
import { fetchJson } from "./http";

const BASE = process.env.PARALLEL_BASE_URL || "https://api.parallel.ai";

export type SearchResult = {
  url: string;
  title?: string | null;
  publish_date?: string | null;
  excerpts?: string[] | null;
};

type SearchResponse = { results?: SearchResult[]; warnings?: unknown };

function apiKey(): string {
  const key = process.env.PARALLEL_API_KEY;
  if (!key) throw new Error("PARALLEL_API_KEY is not set");
  return key;
}

export function hasParallelKey(): boolean {
  return !!process.env.PARALLEL_API_KEY;
}

export async function parallelSearch(opts: {
  objective: string;
  queries: string[];
  includeDomains?: string[];
  maxResults?: number;
  mode?: "fast" | "advanced" | "turbo";
  timeoutMs?: number;
}): Promise<SearchResult[]> {
  const advanced: Record<string, unknown> = { max_results: opts.maxResults ?? 8 };
  if (opts.includeDomains?.length) advanced.source_policy = { include_domains: opts.includeDomains };

  const body = {
    objective: opts.objective,
    search_queries: opts.queries.slice(0, 3),
    mode: opts.mode ?? "fast",
    advanced_settings: advanced,
    max_chars_total: 6000,
  };

  const res = await fetchJson<SearchResponse>(`${BASE}/v1/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey() },
    body: JSON.stringify(body),
    timeoutMs: opts.timeoutMs ?? 20000,
  });
  return Array.isArray(res.results) ? res.results.filter((r) => typeof r?.url === "string") : [];
}

/** Pulls the answer text out of a Responses API reply, whatever exact shape it has. */
function extractText(res: unknown): string {
  if (!res || typeof res !== "object") return "";
  const r = res as Record<string, unknown>;
  if (typeof r.output_text === "string") return r.output_text;
  const parts: string[] = [];
  const output = Array.isArray(r.output) ? r.output : [];
  for (const item of output) {
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      const text = (c as { text?: unknown }).text;
      if (typeof text === "string") parts.push(text);
    }
  }
  return parts.join("\n").trim();
}

/** A short, low-effort grounded answer. Returns "" on any failure so callers can fall back. */
export async function parallelAnswer(prompt: string, timeoutMs = 20000): Promise<string> {
  try {
    const res = await fetchJson<unknown>(`${BASE}/v1/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey()}` },
      body: JSON.stringify({ model: "parallel", input: prompt, reasoning: { effort: "low" } }),
      timeoutMs,
    });
    return extractText(res);
  } catch (err) {
    console.warn("[parallel] summary failed:", err instanceof Error ? err.message : err);
    return "";
  }
}
