import type { SourceResult } from "@/lib/schema";
import { sampleFindings, sleep, useSampleData } from "./sample";

/**
 * Web research with citations via Parallel.
 * Owner: Research.
 *
 * TODO: replace the body with a real Parallel call (see the Build Circuit partner pack
 * for endpoints and key). Ask for structured output shaped like Finding[]
 * (category "reputation", claim, sourceUrl, date) and keep the citation URL on every item.
 */
export async function researchWithParallel(subject: string): Promise<SourceResult> {
  if (useSampleData() || !process.env.PARALLEL_API_KEY) {
    await sleep(900);
    return { findings: sampleFindings("reputation") };
  }

  // TODO: live Parallel call using `subject`.
  void subject;
  return { findings: [] };
}
