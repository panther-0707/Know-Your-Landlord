import type { AreaInfo, CheckedSource, Finding, RenterContext, Report, Verdict } from "./schema";
import { MATCH_THRESHOLD } from "./schema";
import { buildNextSteps, buildWarnings } from "./advice";
import { dedupeByUrl } from "./match";

function hasValidSource(f: Finding): boolean {
  try {
    const url = new URL(f.sourceUrl);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function pickVerdict(findings: Finding[]): Verdict {
  if (findings.length === 0) return "unverified";
  const negatives = findings.filter((f) => f.sentiment === "negative");
  if (negatives.some((f) => f.category === "enforcement")) return "red";
  if (negatives.length > 0) return "amber";
  return "green";
}

const SUMMARIES: Record<Verdict, string> = {
  red: "Public enforcement records were found for this name. Review the sources below before paying a deposit.",
  amber: "Some concerns were found in public sources. Check the details and ask the landlord about them.",
  green: "No concerns were found in the sources we checked. This is not a guarantee, so still view the property and get a written agreement.",
  unverified: "We could not find enough public information to say either way. Treat this as unverified.",
};

/** Drop unsourced findings, and keep one finding per page across all sources. */
export function cleanFindings(all: Finding[]): Finding[] {
  return dedupeByUrl(all.filter(hasValidSource));
}

export { pickVerdict };

/** Findings we are confident are about this landlord. Possible matches never affect the verdict. */
export function confidentFindings(findings: Finding[]): Finding[] {
  return findings.filter((f) => (f.match?.confidence ?? 1) >= MATCH_THRESHOLD);
}

/**
 * Merge source findings and the renter's answers into one report.
 * Rule: no source means no claim, so findings without a valid URL are dropped.
 * The verdict depends only on sourced findings (deterministic). The renter's answers and the
 * area data add warnings, context and next steps. `aiSummary`, when given, replaces the fixed text.
 */
export function synthesize(
  subject: string,
  all: Finding[],
  checked: CheckedSource[],
  context: RenterContext,
  isSample: boolean,
  extras: { area?: AreaInfo; aiSummary?: string } = {},
): Report {
  const findings = cleanFindings(all);
  const verdict = pickVerdict(confidentFindings(findings));
  const base = extras.aiSummary?.trim() || SUMMARIES[verdict];
  return {
    subject,
    verdict,
    summary: isSample ? `Demo data only, not real findings. ${base}` : base,
    aiSummary: !!extras.aiSummary?.trim(),
    findings,
    checked,
    warnings: buildWarnings(context, extras.area),
    nextSteps: buildNextSteps(context, verdict, extras.area),
    context,
    area: extras.area,
    isSample,
    generatedAt: new Date().toISOString(),
  };
}
