import type { Finding, Report, Verdict } from "./schema";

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

/**
 * Merge source findings into one report.
 * Rule: no source means no claim, so findings without a valid URL are dropped.
 *
 * TODO (optional): use an LLM here to write a nicer plain-English summary,
 * but keep the verdict rules above deterministic.
 */
export function synthesize(subject: string, all: Finding[], isSample: boolean): Report {
  const findings = all.filter(hasValidSource);
  const verdict = pickVerdict(findings);
  return {
    subject,
    verdict,
    summary: isSample ? `Demo data only, not real findings. ${SUMMARIES[verdict]}` : SUMMARIES[verdict],
    findings,
    isSample,
    generatedAt: new Date().toISOString(),
  };
}
