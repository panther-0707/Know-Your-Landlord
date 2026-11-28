import type {
  AreaInfo,
  CheckedSource,
  Finding,
  ProgressEvent,
  RenterContext,
  Source,
  SourceName,
} from "./schema";
import { cleanFindings, pickVerdict, synthesize } from "./synthesize";
import { hasParallelKey, parallelAnswer } from "./parallel";
import { researchWithParallel } from "./sources/parallel";
import { checkRogueLandlordList } from "./sources/rogueChecker";
import { lookupCompany } from "./sources/companiesHouse";
import { lookupArea } from "./sources/area";
import { useSampleData } from "./sources/sample";

type Emit = (event: ProgressEvent) => void;

const SOURCES: { name: SourceName; label: string; run: Source }[] = [
  { name: "parallel", label: "Searching reviews and news", run: researchWithParallel },
  { name: "rogueChecker", label: "Checking enforcement records", run: checkRogueLandlordList },
  { name: "companiesHouse", label: "Looking up company records", run: lookupCompany },
];

type SourceOutcome = { findings: Finding[]; checked: CheckedSource };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function runSource(
  source: (typeof SOURCES)[number],
  subject: string,
  ctx: RenterContext,
  emit: Emit,
): Promise<SourceOutcome> {
  emit({ type: "progress", source: source.name, status: "started", message: `${source.label}...` });
  try {
    const { findings } = await source.run(subject, ctx);
    emit({
      type: "progress",
      source: source.name,
      status: "done",
      message: `${source.label}: ${plural(findings.length, "finding")}`,
    });
    return { findings, checked: { source: source.name, label: source.label, count: findings.length, status: "done" } };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "unknown error";
    console.warn(`[${source.name}] failed:`, reason);
    emit({ type: "progress", source: source.name, status: "error", message: `${source.label}: could not check` });
    return { findings: [], checked: { source: source.name, label: source.label, count: 0, status: "error" } };
  }
}

async function runArea(ctx: RenterContext, emit: Emit): Promise<{ area?: AreaInfo; checked: CheckedSource }> {
  const label = "Looking up the area";
  emit({ type: "progress", source: "area", status: "started", message: `${label}...` });
  try {
    const area = await lookupArea(ctx);
    const msg = area
      ? `${label}: ${[area.ward, area.council].filter(Boolean).join(", ") || area.postcode}`
      : `${label}: no postcode found in the address`;
    emit({ type: "progress", source: "area", status: "done", message: msg });
    return { area, checked: { source: "area", label, count: area ? 1 : 0, status: "done" } };
  } catch (err) {
    console.warn("[area] failed:", err instanceof Error ? err.message : err);
    emit({ type: "progress", source: "area", status: "error", message: `${label}: could not check` });
    return { checked: { source: "area", label, count: 0, status: "error" } };
  }
}

/** Ask Parallel for two cautious sentences based ONLY on the sourced findings. */
async function writeSummary(subject: string, findings: Finding[]): Promise<string> {
  const verdict = pickVerdict(findings);
  const lines = findings
    .slice(0, 12)
    .map((f, i) => `${i + 1}. [${f.category}] ${f.claim}${f.excerpt ? ` — "${f.excerpt}"` : ""} (${f.sourceName ?? f.sourceUrl})`)
    .join("\n");
  const prompt = [
    `You are helping a UK renter decide whether to rent from "${subject}".`,
    `Below are the ONLY facts you may use, each found in a public source. Do not search for or add anything else.`,
    `Write exactly two short plain-English sentences summarising what they show, for a renter.`,
    `Be cautious and factual: say what sources report, never call anyone a scammer or criminal, and say if results may be about a different business with a similar name.`,
    `The overall rating is "${verdict}". No markdown, no lists, no citations.`,
    ``,
    lines,
  ].join("\n");
  const text = await parallelAnswer(prompt, 25000);
  // Guard against an empty or runaway answer.
  return text && text.length < 600 ? text.replace(/\s+/g, " ").trim() : "";
}

/** Runs everything in parallel, streams progress, then emits the merged report. */
export async function runCheck(subject: string, ctx: RenterContext, emit: Emit): Promise<void> {
  const [outcomes, areaOutcome] = await Promise.all([
    Promise.all(SOURCES.map((s) => runSource(s, subject, ctx, emit))),
    runArea(ctx, emit),
  ]);

  const findings = outcomes.flatMap((o) => o.findings);
  const checked = [...outcomes.map((o) => o.checked), areaOutcome.checked];
  const sample = useSampleData();

  let aiSummary = "";
  const usable = cleanFindings(findings);
  if (!sample && hasParallelKey() && usable.length > 0) {
    emit({ type: "progress", source: "summary", status: "started", message: "Writing a plain-English summary..." });
    aiSummary = await writeSummary(subject, usable);
    emit({
      type: "progress",
      source: "summary",
      status: "done",
      message: aiSummary ? "Summary written" : "Summary skipped, using the standard wording",
    });
  }

  emit({
    type: "report",
    report: synthesize(subject, findings, checked, ctx, sample, { area: areaOutcome.area, aiSummary }),
  });
}
