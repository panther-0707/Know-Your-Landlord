// The contract every part of the app is built around.
// Rule: no source means no claim. A Finding without a sourceUrl is dropped in synthesize.ts.

export type Verdict = "green" | "amber" | "red" | "unverified";

export type FindingCategory = "enforcement" | "company" | "reputation";

export type Finding = {
  category: FindingCategory;
  /** A fact, not an accusation. e.g. "Civil penalty issued by Camden (2025)". */
  claim: string;
  /** Required. Findings without a source are discarded. */
  sourceUrl: string;
  sourceName?: string;
  date?: string;
  /** "negative" findings push the verdict toward amber/red. */
  sentiment?: "negative" | "neutral" | "positive";
};

export type Report = {
  subject: string;
  verdict: Verdict;
  /** Two cautious sentences. */
  summary: string;
  findings: Finding[];
  /** True when the data came from data/sample.json rather than live sources. */
  isSample: boolean;
  generatedAt: string;
};

export type SourceName = "parallel" | "rogueChecker" | "companiesHouse";

export type ProgressEvent =
  | { type: "progress"; source: SourceName; status: "started" | "done" | "error"; message: string }
  | { type: "report"; report: Report }
  | { type: "error"; message: string };

/** What each source module returns. */
export type SourceResult = {
  findings: Finding[];
};
