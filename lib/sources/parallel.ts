import type { RenterContext, SourceResult } from "@/lib/schema";
import { parallelSearch, searchSettled } from "@/lib/parallel";
import { dedupeByUrl, resultsToFindings } from "@/lib/match";
import { sampleFindings, sleep, useSampleData } from "./sample";

/**
 * Reviews, tenant complaints and news about the landlord or agent, via Parallel Search.
 * Owner: Research (A).
 */
export async function researchWithParallel(subject: string, ctx: RenterContext): Promise<SourceResult> {
  if (useSampleData()) {
    await sleep(900);
    return { findings: sampleFindings("reputation") };
  }

  const place = ctx.address ? ` near ${ctx.address}` : " in the UK";
  const [reviews, news] = await searchSettled([
    parallelSearch({
      objective: `Tenant reviews and complaints about the UK landlord or letting agent "${subject}"${place}. Prefer review sites, forums and tenant experiences.`,
      queries: [`${subject} reviews tenants`, `${subject} letting agent complaints`],
      maxResults: 8,
    }),
    parallelSearch({
      objective: `News coverage or public scandals involving the UK landlord or letting agent "${subject}".`,
      queries: [`${subject} landlord news`, `${subject} lettings UK`],
      maxResults: 6,
    }),
  ]);

  const findings = resultsToFindings([...reviews, ...news], subject, "reputation");
  return { findings: dedupeByUrl(findings).slice(0, 6) };
}
