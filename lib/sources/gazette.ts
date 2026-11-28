import type { Finding, RenterContext, SourceResult } from "@/lib/schema";
import { USER_AGENT, fetchJson } from "@/lib/http";
import { keyTokens, mentions } from "@/lib/match";
import { sleep, useSampleData } from "./sample";

/**
 * Corporate insolvency notices in The Gazette, the official public record: winding-up petitions,
 * liquidations, administrations. Free, no key. Company notices only (category 24), never
 * personal insolvency. The registry skips this source for private individuals.
 */
const GAZETTE = "https://www.thegazette.co.uk";

type Entry = {
  id?: string;
  title?: string;
  published?: string;
  category?: { "@term"?: string };
};

type Feed = { entry?: Entry[] | Entry };

/** The search is a phrase match, so drop the legal suffix: notices spell it "LTD" or "LIMITED". */
function searchPhrase(name: string): string {
  return name.replace(/[,.]?\s*\b(ltd|limited|llp|plc)\b\.?\s*$/i, "").trim() || name.trim();
}

/** The same distinctive words in the same order: "Acme Lettings Ltd" equals "ACME LETTINGS LIMITED". */
function sameName(a: string, b: string): boolean {
  return keyTokens(a).join(" ") === keyTokens(b).join(" ");
}

export async function findInsolvencyNotices(subject: string, _ctx: RenterContext): Promise<SourceResult> {
  if (useSampleData()) {
    await sleep(500);
    return { findings: [] };
  }

  const params = new URLSearchParams({
    categorycode: "24",
    text: `"${searchPhrase(subject)}"`,
    "results-page-size": "20",
  });
  const feed = await fetchJson<Feed>(`${GAZETTE}/insolvency/notice/data.json?${params}`, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    timeoutMs: 12000,
  });
  const entries = Array.isArray(feed.entry) ? feed.entry : feed.entry ? [feed.entry] : [];

  const findings: Finding[] = [];
  for (const e of entries) {
    const title = (e.title ?? "").trim();
    const id = e.id?.match(/\/notice\/(\d+)/)?.[1];
    if (!id || !title) continue;
    // The search also matches the notice body, so the company in the title must be this one.
    const exact = sameName(title, subject);
    if (!exact && !mentions(title, subject)) continue;

    const kind = e.category?.["@term"]?.trim() || "Insolvency notice";
    findings.push({
      category: "company",
      claim: `The Gazette published an insolvency notice for ${title}: ${kind}. Check the company number in the notice.`,
      sourceUrl: `${GAZETTE}/notice/${id}`,
      sourceName: "The Gazette (official public record)",
      date: e.published?.slice(0, 10),
      sentiment: "negative",
      match: exact
        ? { method: "register_id", confidence: 0.95 }
        : { method: "all_words", confidence: 0.6 },
    });
  }

  findings.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return { findings: findings.slice(0, 3) };
}
