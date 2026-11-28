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
  /** How sure we are this is about the same landlord. Below 0.8 is a "possible match" and never affects the verdict. */
  match?: { method: "exact_phrase" | "all_words" | "register_id"; confidence: number };
};

export const MATCH_THRESHOLD = 0.8;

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
  /** Optional. Full postcode of the place they travel to most days (work, study). */
  commuteTo?: string;
};

/** A point of advice generated from the renter's answers (not a claim about the landlord). */
export type Advice = {
  level: "warning" | "info";
  text: string;
  sourceUrl?: string;
  sourceName?: string;
};

// ---------- The report ----------

export type SourceName =
  | "parallel"
  | "rogueChecker"
  | "companiesHouse"
  | "tribunals"
  | "gazette"
  | "area"
  | "summary";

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
  /**
   * The most recent problems residents reported nearby (fly-tipping, litter, potholes).
   * A list of reports, not a score: it only covers reports made through FixMyStreet.
   */
  streetReports?: {
    /** How many reports the feed returned (it sends the most recent 20 at most). */
    total: number;
    radiusKm: number;
    /** ISO dates of the oldest and newest report in the list. */
    oldest?: string;
    newest?: string;
    top: { category: string; count: number }[];
    sourceUrl: string;
  };
  /** Door-to-door journey to the place the renter travels to most days. */
  commute?: {
    to: string;
    /** "public transport", "cycling" or "walking". */
    mode: string;
    /** Fastest option found, in minutes. Missing when the planner found no route to that postcode. */
    minutes?: number;
    /** Slowest option found, when there was more than one. */
    slowestMinutes?: number;
    /** The main legs of the fastest option, e.g. "26 bus to Liverpool Street Station". */
    route?: string;
    /** What the times are for, e.g. "arriving by 09:00 on Monday 30 November". */
    when: string;
    sourceUrl: string;
  };
  /**
   * Flood context: long-term postcode assessment plus any live alerts.
   * Long-term bands count properties in the postcode, not a prediction for this building.
   */
  flood?: {
    longTerm: {
      band: "very low" | "low" | "medium" | "high";
      high: number;
      medium: number;
      low: number;
      groundwater?: string;
      sourceUrl: string;
    };
    alerts: {
      severity: string;
      level: number;
      area: string;
      raised?: string;
      sourceUrl: string;
    }[];
    /** Named flood-warning area that covers this location, if any. */
    warningArea?: string;
    sourceUrl: string;
  };
  /** Recent planning applications near the address (London only). */
  planning?: {
    total: number;
    radiusMetres: number;
    apps: {
      ref: string;
      borough: string;
      type?: string;
      status?: string;
      decision?: string;
      description: string;
      date?: string;
      sourceUrl: string;
    }[];
    sourceUrl: string;
  };
  isSample?: boolean;
};

/**
 * Typed outcome of one source. "no_data" (we looked, nothing there) and "not_checked"
 * (we could not or chose not to look) are different statements and stay different in the report.
 */
export type CheckStatus = "ok" | "no_data" | "not_checked" | "error";

export type CheckedSource = {
  source: SourceName;
  label: string;
  count: number;
  status: CheckStatus;
  reason?: string;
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

/** What each source module returns. Throwing means "error". */
export type SourceResult = {
  findings: Finding[];
};

/** A source can decline to run, e.g. a London-only register for a Leeds address. */
export class NotChecked extends Error {}

// ---------- Source registry (sources/<city>.json) ----------

export type SourceAccess = "api" | "bulk" | "search_form" | "documents" | "foi" | "web_research" | "paid";

export type RegistryEntry = {
  id: string;
  name: string;
  category: FindingCategory | "area";
  url: string;
  access: SourceAccess;
  granularity: "address" | "postcode" | "data_zone" | "entity";
  join_keys: string[];
  refresh: string;
  terms_risk: "low" | "medium" | "high";
  status: "researched" | "known_unverified" | "user_supplied";
  enabled: boolean;
  /** Which code runs it. null = documented but not built yet. */
  connector: SourceName | null;
  /** Runs only for addresses in this region (from the postcode lookup or address text). */
  coverage?: "London" | "England" | "England and Wales" | "UK";
  /** Web research about a named person: off by default for private individuals. */
  individual_research?: boolean;
  notes?: string;
};

export type Registry = { city: string; version: number; sources: RegistryEntry[] };

/** Every landlord source has this signature. */
export type Source = (subject: string, ctx: RenterContext) => Promise<SourceResult>;
