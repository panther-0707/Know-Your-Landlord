import sample from "@/data/sample.json";
import type { Finding, FindingCategory } from "@/lib/schema";

export function useSampleData(): boolean {
  return process.env.USE_SAMPLE_DATA === "true";
}

/** Demo fallback so the app always works, even with no keys or no Wi-Fi. */
export function sampleFindings(category: FindingCategory): Finding[] {
  return (sample.findings as Finding[]).filter((f) => f.category === category);
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
