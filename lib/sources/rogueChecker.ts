import type { Finding, RenterContext, SourceResult } from "@/lib/schema";
import { parallelSearch, searchSettled } from "@/lib/parallel";
import { ENFORCEMENT, dedupeByUrl, resultsToFindings } from "@/lib/match";
import { individualResearchAllowed, looksLikeIndividual } from "@/lib/registry";
import { sampleFindings, sleep, useSampleData } from "./sample";

/**
 * Enforcement records: the London Rogue Landlord and Agent Checker, plus fines, prosecutions,
 * banning orders and tribunal decisions reported elsewhere. Via Parallel Search.
 * Owner: Data (B).
 */
export async function checkRogueLandlordList(subject: string, _ctx: RenterContext): Promise<SourceResult> {
  // Public registers are always searched. The wider web search is skipped for private individuals.
  const webResearch = !looksLikeIndividual(subject) || individualResearchAllowed();
  if (useSampleData()) {
    await sleep(1300);
    return { findings: sampleFindings("enforcement") };
  }

  const [checker, tribunals, wider] = await searchSettled([
    parallelSearch({
      objective: `Entries for "${subject}" on the Mayor of London's Rogue Landlord and Agent Checker (fines, prosecutions, redress scheme expulsions).`,
      queries: [`${subject} rogue landlord checker`, `${subject} civil penalty`],
      includeDomains: ["london.gov.uk"],
      maxResults: 6,
    }),
    parallelSearch({
      objective: `First-tier Tribunal (Property Chamber) decisions, rent repayment orders or banning orders involving "${subject}".`,
      queries: [`${subject} tribunal decision`, `${subject} rent repayment order`],
      includeDomains: ["gov.uk"],
      maxResults: 6,
    }),
    !webResearch ? Promise.resolve([]) : parallelSearch({
      objective: `Reports of "${subject}" being fined, prosecuted or subject to council enforcement as a landlord or letting agent in the UK.`,
      queries: [`${subject} landlord fined`, `${subject} prosecuted council housing`],
      maxResults: 6,
    }),
  ]);

  const findings: Finding[] = [
    ...resultsToFindings(checker, subject, "enforcement", { sourceName: "London Rogue Landlord Checker" }),
    ...resultsToFindings(tribunals, subject, "enforcement"),
    ...resultsToFindings(wider, subject, "enforcement"),
  ];

  // Only keep items that actually describe enforcement; other mentions of the name are dropped.
  const real = findings
    .filter((f) => ENFORCEMENT.test(`${f.claim} ${f.excerpt ?? ""}`))
    .map((f) =>
      f.sourceName === "London Rogue Landlord Checker"
        ? { ...f, claim: "Listed on the London Rogue Landlord and Agent Checker", sentiment: "negative" as const }
        : { ...f, sentiment: "negative" as const },
    );
  return { findings: dedupeByUrl(real).slice(0, 6) };
}
