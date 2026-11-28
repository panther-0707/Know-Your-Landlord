import type { Finding, ProgressEvent, SourceName, SourceResult } from "./schema";
import { synthesize } from "./synthesize";
import { researchWithParallel } from "./sources/parallel";
import { checkRogueLandlordList } from "./sources/rogueChecker";
import { lookupCompany } from "./sources/companiesHouse";
import { useSampleData } from "./sources/sample";

type Emit = (event: ProgressEvent) => void;

const SOURCES: { name: SourceName; label: string; run: (s: string) => Promise<SourceResult> }[] = [
  { name: "parallel", label: "Searching the web", run: researchWithParallel },
  { name: "rogueChecker", label: "Checking enforcement records", run: checkRogueLandlordList },
  { name: "companiesHouse", label: "Looking up company records", run: lookupCompany },
];

/** Runs all sources in parallel, streams progress, then emits the merged report. */
export async function runCheck(subject: string, emit: Emit): Promise<void> {
  const results = await Promise.all(
    SOURCES.map(async (source): Promise<Finding[]> => {
      emit({ type: "progress", source: source.name, status: "started", message: `${source.label}...` });
      try {
        const { findings } = await source.run(subject);
        emit({
          type: "progress",
          source: source.name,
          status: "done",
          message: `${source.label}: ${findings.length} finding${findings.length === 1 ? "" : "s"}`,
        });
        return findings;
      } catch (err) {
        const reason = err instanceof Error ? err.message : "unknown error";
        emit({ type: "progress", source: source.name, status: "error", message: `${source.label} failed: ${reason}` });
        return [];
      }
    }),
  );

  emit({ type: "report", report: synthesize(subject, results.flat(), useSampleData()) });
}
