import type { SourceResult } from "@/lib/schema";
import { sampleFindings, sleep, useSampleData } from "./sample";

/**
 * London Rogue Landlord and Agent Checker (fines, prosecutions, redress scheme expulsions).
 * Page: https://www.london.gov.uk/rogue-landlord-checker
 * Owner: Data.
 *
 * TODO: first test whether the checker can be queried by name. If not, let Parallel read
 * the results pages, or load the listing and match on normalised names.
 * Phrase claims as facts: "Civil penalty issued by Camden (2025)", never "scammer".
 */
export async function checkRogueLandlordList(subject: string): Promise<SourceResult> {
  if (useSampleData()) {
    await sleep(1300);
    return { findings: sampleFindings("enforcement") };
  }

  // TODO: live lookup using `subject`.
  void subject;
  return { findings: [] };
}
