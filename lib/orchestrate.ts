import type {
  AreaInfo,
  CheckStatus,
  CheckedSource,
  RegistryEntry,
  Finding,
  ProgressEvent,
  RenterContext,
  Source,
  SourceName,
} from "./schema";
import { NotChecked } from "./schema";
import { cleanFindings, confidentFindings, pickVerdict, synthesize } from "./synthesize";
import { enabledSources, skipReason } from "./registry";
import { hasParallelKey, parallelAnswer } from "./parallel";
import { researchWithParallel } from "./sources/parallel";
import { checkRogueLandlordList } from "./sources/rogueChecker";
import { lookupCompany } from "./sources/companiesHouse";
import { findTribunalDecisions } from "./sources/tribunals";
import { findInsolvencyNotices } from "./sources/gazette";
import { lookupArea } from "./sources/area";
import { useSampleData } from "./sources/sample";

type Emit = (event: ProgressEvent) => void;

/** Connector code by id. The registry (sources/<city>.json) decides which ones run. */
const CONNECTORS: Partial<Record<SourceName, Source>> = {
  parallel: researchWithParallel,
  rogueChecker: checkRogueLandlordList,
  companiesHouse: lookupCompany,
  tribunals: findTribunalDecisions,
  gazette: findInsolvencyNotices,
};

const LABELS: Partial<Record<SourceName, string>> = {
  parallel: "Searching reviews and news",
  rogueChecker: "Checking enforcement records",
  companiesHouse: "Looking up company records",
  tribunals: "Checking property tribunal decisions",
  gazette: "Checking insolvency notices",
  area: "Looking up the area",
};

type SourceOutcome = { findings: Finding[]; checked: CheckedSource };

/** Keep error text short enough for the report. Never contains the key (only status + response body). */
const short = (text: string) => (text.length > 140 ? `${text.slice(0, 139)}…` : text);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function runSource(
  entry: RegistryEntry,
  run: Source,
  subject: string,
  ctx: RenterContext,
  emit: Emit,
): Promise<SourceOutcome> {
  const name = entry.connector as SourceName;
  const label = LABELS[name] ?? entry.name;
  const done = (status: CheckStatus, count: number, message: string, reason?: string): SourceOutcome["checked"] => {
    emit({ type: "progress", source: name, status: status === "error" ? "error" : "done", message });
    return { source: name, label, count, status, reason };
  };

  const skip = skipReason(entry, subject, ctx);
  if (skip) return { findings: [], checked: done("not_checked", 0, `${label}: skipped (${skip.toLowerCase()})`, skip) };

  emit({ type: "progress", source: name, status: "started", message: `${label}...` });
  try {
    const { findings } = await run(subject, ctx);
    const status: CheckStatus = findings.length > 0 ? "ok" : "no_data";
    return { findings, checked: done(status, findings.length, `${label}: ${plural(findings.length, "finding")}`) };
  } catch (err) {
    if (err instanceof NotChecked) return { findings: [], checked: done("not_checked", 0, `${label}: skipped`, err.message) };
    const reason = err instanceof Error ? err.message : "unknown error";
    console.warn(`[${name}] failed:`, reason);
    return { findings: [], checked: done("error", 0, `${label}: could not check (${short(reason)})`, short(reason)) };
  }
}

async function runArea(ctx: RenterContext, emit: Emit): Promise<{ area?: AreaInfo; checked: CheckedSource }> {
  const label = LABELS.area as string;
  emit({ type: "progress", source: "area", status: "started", message: `${label}...` });
  try {
    const area = await lookupArea(ctx);
    if (!area) {
      emit({ type: "progress", source: "area", status: "done", message: `${label}: no postcode found in the address` });
      return { checked: { source: "area", label, count: 0, status: "not_checked", reason: "No postcode in the address" } };
    }
    const where = [area.ward, area.council].filter(Boolean).join(", ") || area.postcode;
    emit({ type: "progress", source: "area", status: "done", message: `${label}: ${where}` });
    return { area, checked: { source: "area", label, count: 1, status: "ok" } };
  } catch (err) {
    console.warn("[area] failed:", err instanceof Error ? err.message : err);
    emit({ type: "progress", source: "area", status: "error", message: `${label}: could not check` });
    return { checked: { source: "area", label, count: 0, status: "error", reason: "The source did not respond" } };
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

/** Runs every enabled registry source in parallel, streams progress, then emits the report. */
export async function runCheck(subject: string, ctx: RenterContext, emit: Emit): Promise<void> {
  const entries = enabledSources();
  const landlordSources = entries.filter((e) => e.connector && CONNECTORS[e.connector]);
  const wantArea = entries.some((e) => e.connector === "area");

  const [outcomes, areaOutcome] = await Promise.all([
    Promise.all(landlordSources.map((e) => runSource(e, CONNECTORS[e.connector as SourceName]!, subject, ctx, emit))),
    wantArea ? runArea(ctx, emit) : Promise.resolve(undefined),
  ]);

  const findings = outcomes.flatMap((o) => o.findings);
  const checked = [...outcomes.map((o) => o.checked), ...(areaOutcome ? [areaOutcome.checked] : [])];
  const sample = useSampleData();

  let aiSummary = "";
  const confident = confidentFindings(cleanFindings(findings));
  if (!sample && hasParallelKey() && confident.length > 0) {
    emit({ type: "progress", source: "summary", status: "started", message: "Writing a plain-English summary..." });
    aiSummary = await writeSummary(subject, confident);
    emit({
      type: "progress",
      source: "summary",
      status: "done",
      message: aiSummary ? "Summary written" : "Summary skipped, using the standard wording",
    });
  }

  emit({
    type: "report",
    report: synthesize(subject, findings, checked, ctx, sample, { area: areaOutcome?.area, aiSummary }),
  });
}
