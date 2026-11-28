import type { Finding, RenterContext, SourceResult } from "@/lib/schema";
import { fetchJson } from "@/lib/http";
import { parallelSearch } from "@/lib/parallel";
import { dedupeByUrl, keyTokens, mentions, normalise, resultsToFindings } from "@/lib/match";
import { sampleFindings, sleep, useSampleData } from "./sample";

/**
 * Company records. Uses the Companies House API when COMPANIES_HOUSE_API_KEY is set
 * (free: https://developer.company-information.service.gov.uk/), otherwise Parallel Search
 * restricted to the Companies House website.
 * Owner: Data (B).
 */
const CH_WEB = "https://find-and-update.company-information.service.gov.uk";

type ChSearch = {
  items?: {
    title: string;
    company_number: string;
    company_status?: string;
    date_of_creation?: string;
    date_of_cessation?: string;
    address_snippet?: string;
  }[];
};

const BAD_STATUS = /dissolved|liquidation|insolvency|administration|receivership/i;

async function viaApi(subject: string, key: string): Promise<Finding[]> {
  const auth = Buffer.from(`${key}:`).toString("base64");
  const res = await fetchJson<ChSearch>(
    `https://api.company-information.service.gov.uk/search/companies?q=${encodeURIComponent(subject)}&items_per_page=10`,
    { headers: { Authorization: `Basic ${auth}` }, timeoutMs: 10000 },
  );
  const wanted = normalise(subject);
  const items = (res.items ?? []).filter((i) => mentions(i.title, subject));
  // Prefer an exact name match; otherwise show at most two close matches.
  const exact = items.filter((i) => normalise(i.title) === wanted);
  const isExact = exact.length > 0;
  return (isExact ? exact : items.slice(0, 2)).map((i) => {
    const status = i.company_status ?? "unknown";
    const since = i.date_of_creation ? `, incorporated ${i.date_of_creation.slice(0, 4)}` : "";
    return {
      category: "company" as const,
      claim: `${i.title} (${i.company_number}): ${status}${since}`,
      excerpt: i.address_snippet ? `Registered office: ${i.address_snippet}` : undefined,
      sourceUrl: `${CH_WEB}/company/${i.company_number}`,
      sourceName: "Companies House",
      date: i.date_of_cessation ?? i.date_of_creation,
      sentiment: BAD_STATUS.test(status) ? ("negative" as const) : ("neutral" as const),
      match: isExact
        ? { method: "register_id" as const, confidence: 0.95 }
        : { method: "all_words" as const, confidence: 0.6 },
    };
  });
}

async function viaParallel(subject: string): Promise<Finding[]> {
  // Single-word personal names produce noise on Companies House, so require a distinctive name.
  if (keyTokens(subject).length === 0) return [];
  const results = await parallelSearch({
    objective: `The Companies House record for the UK company "${subject}": company number, status (active, dissolved, in liquidation), incorporation date and officers.`,
    queries: [`${subject} Companies House`, `${subject} company number`],
    includeDomains: ["find-and-update.company-information.service.gov.uk"],
    maxResults: 5,
  });
  return resultsToFindings(results, subject, "company", { sourceName: "Companies House" }).map((f) => ({
    ...f,
    sentiment: BAD_STATUS.test(`${f.claim} ${f.excerpt ?? ""}`) ? "negative" : "neutral",
  }));
}

export async function lookupCompany(subject: string, _ctx: RenterContext): Promise<SourceResult> {
  if (useSampleData()) {
    await sleep(700);
    return { findings: sampleFindings("company") };
  }
  const key = process.env.COMPANIES_HOUSE_API_KEY;
  const findings = key ? await viaApi(subject, key) : await viaParallel(subject);
  return { findings: dedupeByUrl(findings).slice(0, 3) };
}
