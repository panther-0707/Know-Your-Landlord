// Turns the renter's answers into validated context, rule-based warnings and next steps.
// All numbers come from GOV.UK (Tenant Fees Act 2019 guidance, England only; deposit protection).
import type { Advice, AreaInfo, Commute, RenterContext, Stage, UpfrontPayment, Verdict } from "./schema";
import { COMMUTE_VALUES, STAGE_VALUES, UPFRONT_VALUES, normalisePostcode } from "./options";

const FEES_SOURCE = {
  sourceName: "GOV.UK: Tenant Fees Act 2019 guidance",
  sourceUrl: "https://www.gov.uk/government/publications/tenant-fees-act-2019-guidance",
};
const DEPOSIT_SOURCE = {
  sourceName: "GOV.UK: Tenancy deposit protection",
  sourceUrl: "https://www.gov.uk/tenancy-deposit-protection",
};
const RENTING_SOURCE = {
  sourceName: "GOV.UK: Private renting",
  sourceUrl: "https://www.gov.uk/private-renting",
};

// ---------- Parsing and validation (used by the API; the form mirrors these rules) ----------

export type ContextErrors = Partial<
  Record<"q" | "address" | "stage" | "monthlyRent" | "depositAsked" | "commuteTo", string>
>;

function optionalMoney(raw: string | null): { value?: number; error?: string } {
  if (raw === null || raw.trim() === "") return {};
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return { error: "Enter an amount between £1 and £100,000." };
  return { value: n };
}

export function parseContext(
  params: URLSearchParams,
): { ok: true; subject: string; ctx: RenterContext } | { ok: false; errors: ContextErrors } {
  const errors: ContextErrors = {};

  const subject = (params.get("q") ?? "").trim();
  if (subject.length < 2) errors.q = "Enter the landlord or agent name.";
  else if (subject.length > 200) errors.q = "That name is too long.";

  const address = (params.get("address") ?? "").trim();
  if (address.length < 3) errors.address = "Enter the property address or at least its postcode.";
  else if (address.length > 200) errors.address = "That address is too long.";

  const stage = params.get("stage") as Stage | null;
  if (!stage || !STAGE_VALUES.includes(stage)) errors.stage = "Choose where you are in the process.";

  const upfrontRaw = (params.get("upfront") ?? "").split(",").filter(Boolean) as UpfrontPayment[];
  let upfront = upfrontRaw.filter((u) => UPFRONT_VALUES.includes(u));
  if (upfront.includes("none")) upfront = ["none"];

  const rent = optionalMoney(params.get("rent"));
  if (rent.error) errors.monthlyRent = rent.error;
  const deposit = optionalMoney(params.get("deposit"));
  if (deposit.error) errors.depositAsked = deposit.error;

  const commuteRaw = params.get("commute") as Commute | null;
  const commute = commuteRaw && COMMUTE_VALUES.includes(commuteRaw) ? commuteRaw : undefined;

  const commuteToRaw = (params.get("commuteTo") ?? "").trim();
  let commuteTo: string | undefined;
  if (commuteToRaw) {
    commuteTo = normalisePostcode(commuteToRaw);
    if (!commuteTo) errors.commuteTo = "Enter a full postcode for where you travel to, e.g. EC2M 7PY.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    subject,
    ctx: {
      address,
      stage: stage as Stage,
      upfront,
      monthlyRent: rent.value,
      depositAsked: deposit.value,
      commute,
      commuteTo,
    },
  };
}

// ---------- Is the property in London? (the enforcement list only covers London) ----------

const CORE_LONDON_AREAS = new Set(["E", "EC", "N", "NW", "SE", "SW", "W", "WC"]);

export function londonStatus(address: string): "london" | "outside" | "unknown" {
  const text = address.toUpperCase();
  const full = text.match(/\b([A-Z]{1,2})\d[A-Z\d]?\s*\d[A-Z]{2}\b/);
  const outwardOnly = text.trim().match(/^([A-Z]{1,2})\d[A-Z\d]?$/);
  const area = (full ?? outwardOnly)?.[1];
  if (!area) return "unknown";
  // Outer-London areas (BR, CR, EN, HA, ...) also include non-London towns, so don't guess.
  return CORE_LONDON_AREAS.has(area) ? "london" : OUTER_AREAS.has(area) ? "unknown" : "outside";
}

const OUTER_AREAS = new Set(["BR", "CR", "DA", "EN", "HA", "IG", "KT", "RM", "SM", "TW", "UB", "WD"]);

// ---------- Rule-based warnings from the answers ----------

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

export function buildWarnings(ctx: RenterContext, area?: AreaInfo): Advice[] {
  const out: Advice[] = [];

  if (ctx.monthlyRent && ctx.depositAsked) {
    const annual = ctx.monthlyRent * 12;
    const weekly = annual / 52;
    const holdingOnly = ctx.upfront.includes("holding") && !ctx.upfront.includes("deposit");
    const weeks = holdingOnly ? 1 : annual < 50000 ? 5 : 6;
    const cap = weekly * weeks;
    if (ctx.depositAsked > cap + 1) {
      out.push({
        level: "warning",
        text: `In England, the most you can be asked for as a ${holdingOnly ? "holding deposit" : "tenancy deposit"} is ${weeks} week${weeks > 1 ? "s'" : "'s"} rent, about ${gbp(cap)} at ${gbp(ctx.monthlyRent)} a month. You were asked for ${gbp(ctx.depositAsked)}.`,
        ...FEES_SOURCE,
      });
    }
  }

  if (ctx.upfront.includes("fees")) {
    out.push({
      level: "warning",
      text: "In England, most admin, referencing and similar fees charged to tenants have been banned since 1 June 2019. Only rent, a capped deposit, a capped holding deposit and a few specific payments are allowed.",
      ...FEES_SOURCE,
    });
  }

  if (ctx.upfront.includes("personal_account")) {
    out.push({
      level: "warning",
      text: "Paying cash or into a personal account makes it hard to prove who you paid. Only pay into an account you have verified, and keep a receipt.",
    });
  }

  if (ctx.upfront.includes("rent_advance")) {
    out.push({
      level: "info",
      text: "Ask for any rent in advance to be written into the tenancy agreement, and check the current rules on GOV.UK before paying.",
      ...RENTING_SOURCE,
    });
  }

  if ((ctx.stage === "paid" || ctx.stage === "living") && ctx.upfront.includes("deposit")) {
    out.push({
      level: "info",
      text: "A deposit must be put in a government-approved protection scheme within 30 days of the landlord receiving it. Check you have been told which scheme holds yours.",
      ...DEPOSIT_SOURCE,
    });
  }

  // Prefer the real region from the postcode lookup; fall back to guessing from the text.
  const where = area?.region
    ? area.region === "London"
      ? "london"
      : "outside"
    : londonStatus(ctx.address);
  if (where === "outside") {
    out.push({
      level: "warning",
      text: "This address looks to be outside London. Our enforcement-records source only covers London boroughs, so finding no records here tells you much less.",
    });
  } else if (where === "unknown") {
    out.push({
      level: "info",
      text: "We could not tell whether this address is in London. Our enforcement-records source only covers London boroughs.",
    });
  }

  return out;
}

// ---------- Tailored next steps ----------

const COMMUTE_STEP: Record<Commute, string> = {
  public_transport:
    "Check the nearest stop or station, the routes you would use, and the last services home at night.",
  car: "Ask about parking: whether a permit is needed, what it costs, and whether a space comes with the property.",
  bike: "Ask where a bike can be stored securely, and look at the route you would cycle.",
  walk: "Walk the route you would take at the times you normally go, including after dark.",
  remote: "Check broadband speed and noise levels, since you will be home all day.",
};

export function buildNextSteps(ctx: RenterContext, verdict: Verdict, area?: AreaInfo): string[] {
  const council = area?.council ? `${area.council} council` : "the local council";
  const steps: string[] = [];

  if (verdict === "red" || verdict === "amber") {
    steps.push("Ask the landlord or agent about the records above, and think twice before paying anything.");
  }

  if (ctx.stage === "paid" || ctx.stage === "living") {
    steps.push("Keep proof of every payment, and ask for your tenancy agreement in writing if you do not have it.");
    steps.push("Ask for the gas safety certificate, the EPC and the government's How to Rent guide.");
    if (ctx.stage === "living") {
      steps.push("If something is wrong with the property, report it in writing so there is a record.");
    }
  } else {
    steps.push("View the property in person before you pay anything.");
    steps.push(`Ask whether the property needs a licence (for example as an HMO), and check with ${council}.`);
    steps.push("Get the tenancy terms in writing before you pay, and pay only into a verified account.");
  }

  if (area?.commute?.minutes != null) {
    const range =
      area.commute.slowestMinutes && area.commute.slowestMinutes !== area.commute.minutes
        ? `${area.commute.minutes} to ${area.commute.slowestMinutes}`
        : `${area.commute.minutes}`;
    steps.push(
      `Your commute to ${area.commute.to} is about ${range} minutes by ${area.commute.mode} (${area.commute.when}). Check the last services home at night.`,
    );
  } else if (ctx.commute) {
    steps.push(COMMUTE_STEP[ctx.commute]);
  }

  if (area?.streetReports && area.streetReports.total > 0) {
    const top = area.streetReports.top[0];
    steps.push(
      top
        ? `Residents nearby recently reported ${top.category.toLowerCase()} and other street problems on FixMyStreet. Walk the street yourself before you decide.`
        : "Walk the street yourself: residents nearby have recently reported problems on FixMyStreet.",
    );
  }

  if (area?.flood?.alerts && area.flood.alerts.length > 0) {
    steps.push(
      `There is a live flood ${area.flood.alerts[0].severity.toLowerCase()} covering this area. Check GOV.UK flood warnings before you view or move in.`,
    );
  } else if (area?.flood?.longTerm && (area.flood.longTerm.band === "high" || area.flood.longTerm.band === "medium")) {
    steps.push(
      `This postcode has ${area.flood.longTerm.band} long-term flood risk on the Environment Agency assessment. Ask about insurance and check the GOV.UK long-term flood map.`,
    );
  }

  if (area?.planning && area.planning.total > 0) {
    steps.push(
      `${area.planning.total} planning application${area.planning.total === 1 ? "" : "s"} were filed within 400 m in the last two years. Ask about nearby building works before you sign.`,
    );
  }

  if (area?.council) steps.push(`Look up bin collection days and parking rules on the ${area.council} council website.`);

  return steps;
}
