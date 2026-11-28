// Parallel API client. Docs: https://docs.parallel.ai
// - Search API:    POST /v1/search     (header x-api-key)        fast web search with excerpts
// - Responses API: POST /v1/responses  (Authorization: Bearer)   grounded text answers
//
// Built to survive a live demo: it trims the key, limits concurrency, retries rate limits and
// timeouts, and falls back to simpler request shapes if the API rejects the full one.
import { HttpError, fetchJson } from "./http";

const BASE = (process.env.PARALLEL_BASE_URL || "https://api.parallel.ai").replace(/\/$/, "");

export type SearchResult = {
  url: string;
  title?: string | null;
  publish_date?: string | null;
  excerpts?: string[] | null;
};

type SearchResponse = { results?: SearchResult[]; warnings?: unknown };

/** The key as typed into .env.local, with stray spaces or quotes removed. */
function apiKey(): string {
  const key = (process.env.PARALLEL_API_KEY ?? "").trim().replace(/^["']|["']$/g, "").trim();
  if (!key) throw new Error("PARALLEL_API_KEY is not set in .env.local (restart npm run dev after editing it)");
  return key;
}

export function hasParallelKey(): boolean {
  return !!(process.env.PARALLEL_API_KEY ?? "").trim();
}

// ---------- concurrency limit (avoid 429s when 7 searches start at once) ----------

const MAX_CONCURRENT = Number(process.env.PARALLEL_MAX_CONCURRENT || 3);
let active = 0;
const queue: (() => void)[] = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => queue.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    queue.shift()?.();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- request variants, most capable first ----------

type SearchOpts = {
  objective: string;
  queries: string[];
  includeDomains?: string[];
  maxResults?: number;
  mode?: "fast" | "advanced" | "turbo";
  timeoutMs?: number;
};

type Variant = { name: string; path: string; body: (o: SearchOpts) => Record<string, unknown> };

const VARIANTS: Variant[] = [
  {
    name: "v1-full",
    path: "/v1/search",
    body: (o) => {
      const advanced: Record<string, unknown> = { max_results: o.maxResults ?? 8 };
      if (o.includeDomains?.length) advanced.source_policy = { include_domains: o.includeDomains };
      return {
        objective: o.objective,
        search_queries: o.queries.slice(0, 3),
        mode: o.mode ?? "fast",
        advanced_settings: advanced,
      };
    },
  },
  {
    name: "v1-minimal",
    path: "/v1/search",
    body: (o) => ({ objective: o.objective, search_queries: o.queries.slice(0, 3) }),
  },
  {
    name: "v1beta",
    path: "/v1beta/search",
    body: (o) => ({
      objective: o.objective,
      search_queries: o.queries.slice(0, 3),
      max_results: o.maxResults ?? 8,
      ...(o.includeDomains?.length ? { source_policy: { include_domains: o.includeDomains } } : {}),
    }),
  },
];

/** Index of the first variant that worked, so later calls skip the ones that failed. */
let workingVariant = 0;

function postSearch(variant: Variant, opts: SearchOpts, key: string) {
  return fetchJson<SearchResponse>(`${BASE}${variant.path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify(variant.body(opts)),
    timeoutMs: opts.timeoutMs ?? 25000,
  });
}

export async function parallelSearch(opts: SearchOpts): Promise<SearchResult[]> {
  const key = apiKey();
  return withSlot(async () => {
    let lastError: unknown;
    for (let v = workingVariant; v < VARIANTS.length; v++) {
      const variant = VARIANTS[v];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await postSearch(variant, opts, key);
          if (v !== workingVariant) {
            console.info(`[parallel] using request shape "${variant.name}" from now on`);
            workingVariant = v;
          }
          return Array.isArray(res.results) ? res.results.filter((r) => typeof r?.url === "string") : [];
        } catch (err) {
          lastError = err;
          const status = err instanceof HttpError ? err.status : undefined;
          console.warn(`[parallel] ${variant.name} attempt ${attempt + 1} failed: ${err instanceof Error ? err.message : err}`);
          if (status === 401 || status === 403) {
            throw new Error(`Parallel rejected the API key (${status}). Check PARALLEL_API_KEY in .env.local.`);
          }
          if (status === 429 || status === undefined || (status >= 500 && status < 600)) {
            // Rate limit, timeout, network or server error: wait and retry the same shape once.
            if (attempt < 2) await sleep(1000 * (attempt + 1) + Math.random() * 500);
            continue;
          }
          break; // 400/404/422 etc: try the next, simpler request shape.
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Parallel search failed");
  });
}

/**
 * Run several searches for one source. If some fail, keep the others' results;
 * only throw when every search failed, so one bad call never empties a whole source.
 */
export async function searchSettled(searches: Promise<SearchResult[]>[]): Promise<SearchResult[][]> {
  const settled = await Promise.allSettled(searches);
  const ok = settled.filter((s): s is PromiseFulfilledResult<SearchResult[]> => s.status === "fulfilled");
  if (ok.length === 0 && settled.length > 0) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }
  return settled.map((s) => (s.status === "fulfilled" ? s.value : []));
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

/** Used by /api/health: one tiny search per request shape, reporting exactly what happened. */
export async function diagnoseParallel() {
  const raw = process.env.PARALLEL_API_KEY ?? "";
  const key = raw.trim().replace(/^["']|["']$/g, "").trim();
  const report: Record<string, unknown> = {
    base_url: BASE,
    key_present: key.length > 0,
    key_length: key.length,
    key_had_spaces_or_quotes: raw !== key,
    variants: [] as unknown[],
  };
  if (!key) return report;
  const opts: SearchOpts = {
    objective: "Find the Wikipedia page for London.",
    queries: ["London Wikipedia"],
    maxResults: 2,
    timeoutMs: 20000,
  };
  for (const v of VARIANTS) {
    const started = Date.now();
    try {
      const res = await postSearch(v, opts, key);
      (report.variants as unknown[]).push({ variant: v.name, ok: true, ms: Date.now() - started, results: res.results?.length ?? 0 });
    } catch (err) {
      (report.variants as unknown[]).push({
        variant: v.name,
        ok: false,
        ms: Date.now() - started,
        status: err instanceof HttpError ? err.status : undefined,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return report;
}
