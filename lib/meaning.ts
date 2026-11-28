// Turns raw findings into "what this means for you": plain-English takeaways with an action,
// each backed by the sources that support it. Deterministic, so it never invents anything:
// a takeaway only appears if a sourced finding triggered it.
import type { Finding } from "./schema";

export type ThemeId =
  | "enforcement"
  | "fees"
  | "safety"
  | "licensing"
  | "repairs"
  | "deposit"
  | "bad_reviews"
  | "company_risk"
  | "company_ok"
  | "good_reviews"
  | "other";

export type Takeaway = {
  id: ThemeId;
  level: "high" | "medium" | "info" | "good";
  /** What it means, in the renter's terms. */
  title: string;
  /** What to do about it. */
  action: string;
  findings: Finding[];
};

const THEMES: Record<ThemeId, Omit<Takeaway, "id" | "findings">> = {
  enforcement: {
    level: "high",
    title: "A council, court or tribunal has taken action against them",
    action: "Ask them about it directly before you pay anything, and read the source to see how recent it is.",
  },
  fees: {
    level: "high",
    title: "They have been penalised over fees",
    action: "Question every fee you are asked to pay. In England, most tenant fees are banned and fees must be shown clearly.",
  },
  safety: {
    level: "high",
    title: "Safety paperwork has been a problem",
    action: "Before moving in, ask for the gas safety certificate, the electrical safety report and proof the smoke alarms work.",
  },
  licensing: {
    level: "high",
    title: "Property licensing has been an issue",
    action: "Ask for the property licence number and check it with the council. If a required licence is missing, you may be able to claim rent back.",
  },
  repairs: {
    level: "medium",
    title: "Tenants report slow repairs or poor conditions",
    action: "Photograph everything when you move in, and always report problems in writing so there is a record.",
  },
  deposit: {
    level: "medium",
    title: "Tenants report deposit problems",
    action: "Check your deposit is protected in a government scheme within 30 days, and keep the inventory signed by both sides.",
  },
  bad_reviews: {
    level: "medium",
    title: "Other tenants report bad experiences",
    action: "Skim a couple of the reviews and ask about the issues at your viewing. Notice how they respond.",
  },
  company_risk: {
    level: "high",
    title: "The company may have closed or be in financial trouble",
    action: "Do not pay until you are sure who you are paying and that they are still trading.",
  },
  company_ok: {
    level: "info",
    title: "It is a registered company",
    action: "Check the company name on your contract matches the one you checked here.",
  },
  good_reviews: {
    level: "good",
    title: "Some tenants report good experiences",
    action: "A good sign, but still view the property and get everything in writing.",
  },
  other: {
    level: "info",
    title: "Other mentions online",
    action: "Worth a quick look, but these did not point to a specific problem.",
  },
};

const RX = {
  fees: /\b(fees?|charg(ed|es|ing)|transparen\w*|admin(istration)? fee|holding deposit)\b/i,
  safety: /\b(gas safety|safety certificate|electrical|eicr|fire|smoke alarm|carbon monoxide|unsafe|hazard|safety documents?|safe for letting)\b/i,
  licensing: /\b(licen[cs]\w*|hmo|house in multiple occupation|selective licen)\b/i,
  repairs: /\b(repairs?|disrepair|mould|mold|damp|leak\w*|boiler|heating|broken|pests?|mice|rats|dilapidated|condition)\b/i,
  deposit: /\b(deposit)\b/i,
  companyRisk: /\b(dissolved|liquidation|insolvency|administration order|receivership)\b/i,
};

function themeOf(f: Finding): ThemeId {
  const text = `${f.claim} ${f.excerpt ?? ""}`;
  if (f.category === "company") return RX.companyRisk.test(text) || f.sentiment === "negative" ? "company_risk" : "company_ok";
  // Tribunal decisions about the address (property category) and council or court action (enforcement).
  if (f.category === "enforcement" || f.category === "property") {
    if (RX.safety.test(text)) return "safety";
    if (RX.licensing.test(text) || /\brent repayment|prohibition order|banning order\b/i.test(text)) return "licensing";
    if (RX.fees.test(text)) return "fees";
    if (f.category === "enforcement" || /\btribunal\b/i.test(text)) return "enforcement";
  }
  if (f.sentiment === "negative") {
    if (RX.repairs.test(text)) return "repairs";
    if (RX.deposit.test(text)) return "deposit";
    return "bad_reviews";
  }
  if (f.sentiment === "positive") return "good_reviews";
  return "other";
}

const ORDER: Record<Takeaway["level"], number> = { high: 0, medium: 1, info: 2, good: 3 };

/** Group findings into takeaways, most serious first. */
export function takeawaysFrom(findings: Finding[]): Takeaway[] {
  const groups = new Map<ThemeId, Finding[]>();
  for (const f of findings) {
    const id = themeOf(f);
    groups.set(id, [...(groups.get(id) ?? []), f]);
  }
  return [...groups.entries()]
    .map(([id, fs]) => ({ id, ...THEMES[id], findings: fs }))
    .sort((a, b) => ORDER[a.level] - ORDER[b.level] || b.findings.length - a.findings.length);
}
