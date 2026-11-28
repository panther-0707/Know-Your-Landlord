import type { Finding, RenterContext, SourceResult } from "@/lib/schema";
import { NotChecked } from "@/lib/schema";
import { fetchJson } from "@/lib/http";
import { extractPostcode } from "./area";
import { sleep, useSampleData } from "./sample";

/**
 * First-tier Tribunal (Property Chamber) decisions about the property's address:
 * rent repayment orders, prohibition orders, rent and fee disputes. England, December 2018 onwards.
 * Free, no key: the GOV.UK Search API (Open Government Licence).
 *
 * Decisions are titled by property address and the parties are named only inside the PDF, so this
 * source joins on the postcode and house number, never on the landlord's name.
 */
const GOVUK = "https://www.gov.uk";
const DOC_TYPE = "residential_property_tribunal_decision";
const FIELDS = [
  "title",
  "link",
  "description",
  "tribunal_decision_category",
  "tribunal_decision_sub_category",
  "tribunal_decision_decision_date",
];

type Decision = {
  title?: string;
  link?: string;
  description?: string;
  tribunal_decision_category?: string;
  tribunal_decision_sub_category?: string;
  tribunal_decision_decision_date?: string;
};

/** Decisions under the housing-standards Acts (rent repayment, prohibition and banning orders, penalties). */
const HOUSING_STANDARDS = /^housing-act-2004/;

/** House, flat and unit numbers in an address: "Flat 31a, 12-14 High St" gives 31a, 12 and 14. */
function numbersIn(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/\b\d+[a-z]?\b/g) ?? []);
}

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));
const overlaps = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

/** "housing-act-2004-...---rent-repayment-orders" becomes "rent repayment orders". */
function topicOf(d: Decision): string {
  const sub = d.tribunal_decision_sub_category ?? "";
  const raw = sub.includes("---") ? (sub.split("---").pop() ?? "") : sub || (d.tribunal_decision_category ?? "");
  return raw.replace(/-/g, " ").trim() || "residential property";
}

export async function findTribunalDecisions(_subject: string, ctx: RenterContext): Promise<SourceResult> {
  if (useSampleData()) {
    await sleep(500);
    return { findings: [] };
  }

  const postcode = extractPostcode(ctx.address).full;
  if (!postcode) throw new NotChecked("Needs a full postcode in the address");

  const [outward, inward] = postcode.split(" ");
  const postcodeIn = new RegExp(`${outward}\\s*${inward}`, "i");
  const wanted = numbersIn(ctx.address.replace(postcodeIn, " "));

  const params = new URLSearchParams({
    filter_content_store_document_type: DOC_TYPE,
    q: `"${postcode}"`,
    count: "20",
    fields: FIELDS.join(","),
  });
  const res = await fetchJson<{ results?: Decision[] }>(`${GOVUK}/api/search.json?${params}`, { timeoutMs: 12000 });

  const exact: Finding[] = [];
  const nearby: Finding[] = [];
  for (const d of res.results ?? []) {
    const title = (d.title ?? "").replace(/\s+/g, " ").trim();
    const at = title.search(postcodeIn);
    // The search is full-text, so only keep decisions whose title carries this postcode.
    if (!d.link || at < 0) continue;

    // Numbers before the postcode are the address; anything after it is the case reference.
    const found = numbersIn(title.slice(0, at));
    const isThisAddress = wanted.size > 0 && sameSet(wanted, found);
    // A different house number in the same postcode is a different property: leave it out.
    if (!isThisAddress && wanted.size > 0 && found.size > 0 && !overlaps(wanted, found)) continue;

    const where = isThisAddress ? "this address" : "a property in this postcode";
    const finding: Finding = {
      category: "property",
      claim: `A property tribunal decided a case about ${where} (topic: ${topicOf(d)}). The landlord at the time may not be the landlord now.`,
      excerpt: [title, d.description?.trim()].filter(Boolean).join(". "),
      sourceUrl: `${GOVUK}${d.link}`,
      sourceName: "First-tier Tribunal (Property Chamber) decisions, GOV.UK",
      date: d.tribunal_decision_decision_date,
      sentiment: HOUSING_STANDARDS.test(d.tribunal_decision_category ?? "") ? "negative" : "neutral",
      // Only an exact house-number match counts towards the rating.
      match: isThisAddress
        ? { method: "exact_phrase", confidence: 0.9 }
        : { method: "all_words", confidence: 0.5 },
    };
    (isThisAddress ? exact : nearby).push(finding);
  }

  const newestFirst = (a: Finding, b: Finding) => (b.date ?? "").localeCompare(a.date ?? "");
  return { findings: [...exact.sort(newestFirst).slice(0, 5), ...nearby.sort(newestFirst).slice(0, 3)] };
}
