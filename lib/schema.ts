// The contract every part of the app is built around.
// Rule: no source means no claim. A Finding without a sourceUrl is dropped in synthesize.ts.
// Owner: Person C. Tell A and B before changing anything here.

export type Verdict = "green" | "amber" | "red" | "unverified";

export type FindingCategory = "enforcement" | "company" | "reputation" | "property";

export type Finding = {
  category: FindingCategory;
  /** A fact, not an accusation. e.g. "Civil penalty issued by Camden (2025)". */
  claim: string;
  /** Short passage from the source that the claim is based on. */
  excerpt?: string;
  /** Required. Findings without a source are discarded. */
  sourceUrl: string;
  sourceName?: string;
  date?: string;
  /** "negative" findings push the verdict toward amber/red. */
  sentiment?: "negative" | "neutral" | "positive";
};

// ---------- What the renter tells us (the intake questions) ----------

export type Stage = "browsing" | "viewing" | "offer" | "paid" | "living";

export type UpfrontPayment =
  | "holding"
  | "deposit"
  | "rent_advance"
  | "fees"
  | "personal_account"
  | "none";

export type Commute = "public_transport" | "car" | "bike" | "walk" | "remote";

export type RenterContext = {
  /** Required. Address or postcode of the property. */
  address: string;
  /** Required. Where the renter is in the process. */
  stage: Stage;
  /** Optional. What they have been asked to pay. */
  upfront: UpfrontPayment[];
  /** Optional. £ per month. */
  monthlyRent?: number;
  /** Optional. £ deposit or holding deposit being asked for. */
  depositAsked?: number;
  /** Optional. How they travel day to day. */
  commute?: Commute;
};

/** A point of advice generated from the renter's answers (not a claim about the landlord). */
export type Advice = {
  level: "warning" | "info";
  text: string;
  sourceUrl?: string;
  sourceName?: string;
};

// ---------- The report ----------

export type SourceName = "parallel" | "rogueChecker" | "companiesHouse" | "area" | "summary";

/** Facts about the property's location (context only, never affects the verdict). */
export type AreaInfo = {
  postcode: string;
  lat: number;
  lng: number;
  council?: string;
  ward?: string;
  region?: string;
  crime?: {
    /** "YYYY-MM" of the latest month police.uk has published. */
    month?: string;
    total: number;
    top: { category: string; count: number }[];
    sourceUrl: string;
  };
  isSample?: boolean;
};

export type CheckedSource = {
  source: SourceName;
  label: string;
  count: number;
  status: "done" | "error";
};

export type Report = {
  subject: string;
  verdict: Verdict;
  /** Two cautious sentences. */
  summary: string;
  findings: Finding[];
  /** Every source we searched, including ones with zero results. */
  checked: CheckedSource[];
  /** Rule-based flags from the renter's answers. */
  warnings: Advice[];
  /** Practical next steps, tailored to the renter's answers. */
  nextSteps: string[];
  context: RenterContext;
  /** Location facts for the address, when the postcode could be found. */
  area?: AreaInfo;
  /** True when the summary was written by Parallel from the findings. */
  aiSummary?: boolean;
  /** True when the data came from data/sample.json rather than live sources. */
  isSample: boolean;
  generatedAt: string;
};

export type ProgressEvent =
  | { type: "progress"; source: SourceName; status: "started" | "done" | "error"; message: string }
  | { type: "report"; report: Report }
  | { type: "error"; message: string };

/** What each source module returns. */
export type SourceResult = {
  findings: Finding[];
};

/** Every landlord source has this signature. */
export type Source = (subject: string, ctx: RenterContext) => Promise<SourceResult>;
