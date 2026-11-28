import { readFileSync } from "fs";
import { join } from "path";
import type { AreaInfo } from "@/lib/schema";
import { fetchJson } from "@/lib/http";

/**
 * Flood context for the property: long-term risk for the postcode (Environment Agency
 * postcode assessment snapshot) plus any live flood alerts covering the area.
 * Free, no key. Long-term figures are counts of properties in the postcode at each band,
 * not a guarantee the individual building will flood.
 */
const EA = "https://environment.data.gov.uk/flood-monitoring";
const LONG_TERM_URL = "https://www.gov.uk/check-long-term-flood-risk";
const SNAPSHOT = "data/flood-london.json";

type Snapshot = Record<string, string>;
type FloodArea = { notation?: string; label?: string; description?: string; riverOrSea?: string };
type ActiveFlood = {
  floodAreaID?: string;
  severity?: string;
  severityLevel?: number;
  description?: string;
  timeRaised?: string;
};

let snapshot: Snapshot | null = null;

function loadSnapshot(): Snapshot {
  if (snapshot) return snapshot;
  try {
    snapshot = JSON.parse(readFileSync(join(process.cwd(), SNAPSHOT), "utf8")) as Snapshot;
  } catch (err) {
    console.warn("[flood] snapshot missing:", err instanceof Error ? err.message : err);
    snapshot = {};
  }
  return snapshot;
}

/** "m4|h1|g:Possible" -> structured bands. Missing postcode = very low in our London extract. */
function longTermFor(postcode: string): NonNullable<AreaInfo["flood"]>["longTerm"] {
  const raw = loadSnapshot()[postcode];
  const sourceUrl = LONG_TERM_URL;
  if (!raw) return { band: "very low", high: 0, medium: 0, low: 0, sourceUrl };

  let high = 0;
  let medium = 0;
  let low = 0;
  let groundwater: string | undefined;
  for (const part of raw.split("|")) {
    if (part.startsWith("h")) high = Number(part.slice(1)) || 0;
    else if (part.startsWith("m")) medium = Number(part.slice(1)) || 0;
    else if (part.startsWith("l")) low = Number(part.slice(1)) || 0;
    else if (part.startsWith("g:")) groundwater = part.slice(2);
  }
  const band = high > 0 ? "high" : medium > 0 ? "medium" : low > 0 ? "low" : "very low";
  return { band, high, medium, low, groundwater, sourceUrl };
}

export async function floodNear(postcode: string, lat: number, lng: number): Promise<AreaInfo["flood"]> {
  const longTerm = longTermFor(postcode);

  const [areas, active] = await Promise.all([
    fetchJson<{ items?: FloodArea[] }>(`${EA}/id/floodAreas?lat=${lat}&long=${lng}&dist=3`, {
      timeoutMs: 10000,
    }).catch(() => ({ items: [] as FloodArea[] })),
    fetchJson<{ items?: ActiveFlood[] }>(`${EA}/id/floods`, { timeoutMs: 10000 }).catch(() => ({
      items: [] as ActiveFlood[],
    })),
  ]);

  const nearbyIds = new Set((areas.items ?? []).map((a) => a.notation).filter(Boolean) as string[]);
  const alerts = (active.items ?? [])
    .filter((f) => f.floodAreaID && nearbyIds.has(f.floodAreaID))
    .map((f) => ({
      severity: f.severity ?? "Flood alert",
      level: f.severityLevel ?? 0,
      area: f.description ?? f.floodAreaID ?? "Nearby flood area",
      raised: f.timeRaised?.slice(0, 10),
      sourceUrl: f.floodAreaID
        ? `${EA}/id/floods/${encodeURIComponent(f.floodAreaID)}`
        : `${EA}/id/floods`,
    }))
    .sort((a, b) => b.level - a.level)
    .slice(0, 3);

  const warningArea = (areas.items ?? [])[0]?.label ?? (areas.items ?? [])[0]?.description;

  return { longTerm, alerts, warningArea, sourceUrl: LONG_TERM_URL };
}
