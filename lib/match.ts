// Name matching and turning raw search results into cautious, sourced findings.
import type { Finding, FindingCategory } from "./schema";
import type { SearchResult } from "./parallel";

// Only legal suffixes and filler words are ignored. Words like "Lettings" stay, so
// "Acme Lettings" does not match "Acme Anvils".
const STOP = new Set(["limited", "ltd", "llp", "plc", "the", "and", "of", "co", "uk"]);

export function normalise(text: string): string {
  return text.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

/** The distinctive words in a name, e.g. "Smith & Co Lettings Ltd" -> ["smith"]. */
export function keyTokens(name: string): string[] {
  const all = normalise(name).split(" ").filter((t) => t.length >= 2);
  const key = all.filter((t) => !STOP.has(t));
  return key.length > 0 ? key : all;
}

/** Light stemming so "Letting" matches "Lettings" and "Estate" matches "Estates". */
function stem(token: string): string {
  return token.length > 4 && token.endsWith("s") ? token.slice(0, -1) : token;
}

/** True when every distinctive word of the name appears in the text (plural-insensitive). */
export function mentions(text: string, name: string): boolean {
  const words = new Set(normalise(text).split(" ").map(stem));
  return keyTokens(name).every((t) => words.has(stem(t)));
}

/** Confidence that the text is about this name: whole name as a phrase, or only all its words. */
export function matchOf(text: string, name: string): Finding["match"] {
  const strip = (t: string) =>
    normalise(t)
      .split(" ")
      .filter((w) => w && !STOP.has(w))
      .map(stem)
      .join(" ");
  const phrase = strip(name);
  if (phrase && ` ${strip(text)} `.includes(` ${phrase} `)) return { method: "exact_phrase", confidence: 0.95 };
  return { method: "all_words", confidence: 0.6 };
}

/** Stricter than sentiment: words that describe actual enforcement action. */
export const ENFORCEMENT =
  /\b(fined|fine of|prosecut\w*|convicted|conviction|civil penalt\w*|banning order|rent repayment order|tribunal|rogue landlord|enforcement action|improvement notice|expelled|expulsion)\b/i;

const NEGATIVE =
  /\b(fined|fine of|prosecut\w*|convicted|conviction|civil penalty|banning order|banned|rogue|tribunal|rent repayment order|court|enforcement|complain\w*|scam\w*|fraud\w*|disrepair|mould|damp|eviction|illegal(ly)?|unlicen[cs]ed|refused to return|deposit (dispute|not returned)|warning)\b/i;
const POSITIVE = /\b(award|recommended|excellent|5 stars?|five star|accredited)\b/i;

export function sentimentOf(text: string): Finding["sentiment"] {
  if (NEGATIVE.test(text)) return "negative";
  if (POSITIVE.test(text)) return "positive";
  return "neutral";
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function clean(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").replace(/^[#>*\-\s]+/, "").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Pick the excerpt that actually mentions the name, falling back to the first one. */
function bestExcerpt(r: SearchResult, name: string): string {
  const excerpts = (r.excerpts ?? []).filter((e) => typeof e === "string" && e.trim());
  const hit = excerpts.find((e) => mentions(e, name));
  return hit ?? excerpts[0] ?? "";
}

/**
 * Keep only results that mention the name, and turn each into a Finding.
 * The claim says what the source reports; it never asserts it as our own conclusion.
 */
export function resultsToFindings(
  results: SearchResult[],
  name: string,
  category: FindingCategory,
  opts: { requireMention?: boolean; sourceName?: string; forceSentiment?: Finding["sentiment"] } = {},
): Finding[] {
  const requireMention = opts.requireMention ?? true;
  const out: Finding[] = [];
  let dropped = 0;
  for (const r of results) {
    const title = clean(r.title ?? "", 140);
    const excerpt = bestExcerpt(r, name);
    const text = `${title} ${excerpt}`;
    if (requireMention && !mentions(text, name)) {
      dropped++;
      continue;
    }
    out.push({
      category,
      claim: title || clean(excerpt, 140) || domainOf(r.url),
      excerpt: excerpt ? clean(excerpt, 280) : undefined,
      sourceUrl: r.url,
      sourceName: opts.sourceName ?? domainOf(r.url),
      date: r.publish_date ?? undefined,
      sentiment: opts.forceSentiment ?? sentimentOf(text),
      match: matchOf(text, name),
    });
  }
  if (results.length > 0) {
    console.info(`[match] ${category}: ${results.length} results, ${out.length} kept, ${dropped} dropped (name "${name}" not found in them)`);
  }
  return out;
}

const PRIORITY: Record<FindingCategory, number> = { enforcement: 0, company: 1, property: 2, reputation: 3 };

/**
 * One finding per page. When the same page was found by two sources, keep the more specific
 * category (enforcement over company over property over reputation).
 * The query string is kept, because paginated lists put the page number there.
 */
export function dedupeByUrl(findings: Finding[]): Finding[] {
  const best = new Map<string, Finding>();
  for (const f of findings) {
    const key = f.sourceUrl.replace(/#.*$/, "").replace(/\/$/, "");
    const prev = best.get(key);
    if (!prev || PRIORITY[f.category] < PRIORITY[prev.category]) best.set(key, f);
  }
  return [...best.values()];
}
