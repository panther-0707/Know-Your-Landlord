import type { SourceResult } from "@/lib/schema";
import { sampleFindings, sleep, useSampleData } from "./sample";

/**
 * Company records and linked companies via Companies House.
 * Docs: https://developer.company-information.service.gov.uk/
 * Owner: Data.
 *
 * TODO: search by name, then fetch company status, officers and their other appointments
 * to show a landlord's wider portfolio.
 */
export async function lookupCompany(subject: string): Promise<SourceResult> {
  if (useSampleData() || !process.env.COMPANIES_HOUSE_API_KEY) {
    await sleep(700);
    return { findings: sampleFindings("company") };
  }

  // TODO: live Companies House lookup using `subject`.
  void subject;
  return { findings: [] };
}
