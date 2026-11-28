import type { AreaInfo, RenterContext } from "@/lib/schema";
import { fetchJson } from "@/lib/http";
import { sleep, useSampleData } from "./sample";

/**
 * Facts about where the property is: council, ward and recent street crime.
 * Free, no keys: postcodes.io (lookup) and data.police.uk (crime, roughly 1 mile radius).
 */
const POSTCODES = process.env.POSTCODES_BASE_URL || "https://api.postcodes.io";
const POLICE = process.env.POLICE_BASE_URL || "https://data.police.uk";

const FULL_PC = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
const OUTCODE_ONLY = /^\s*([A-Z]{1,2}\d[A-Z\d]?)\s*$/i;

export function extractPostcode(address: string): { full?: string; outcode?: string } {
  const full = address.match(FULL_PC);
  if (full) return { full: `${full[1]} ${full[2]}`.toUpperCase() };
  const out = address.match(OUTCODE_ONLY);
  return out ? { outcode: out[1].toUpperCase() } : {};
}

type PcResult = {
  postcode?: string;
  outcode?: string;
  latitude: number | null;
  longitude: number | null;
  admin_district?: string | string[] | null;
  admin_ward?: string | string[] | null;
  region?: string | null;
};

type Crime = { category: string; month?: string };

const first = (v: string | string[] | null | undefined) => (Array.isArray(v) ? v[0] : v ?? undefined);

function label(slug: string): string {
  const s = slug.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

async function crimeNear(lat: number, lng: number): Promise<AreaInfo["crime"]> {
  const crimes = await fetchJson<Crime[]>(
    `${POLICE}/api/crimes-street/all-crime?lat=${lat}&lng=${lng}`,
    { timeoutMs: 15000 },
  );
  if (!Array.isArray(crimes)) return undefined;
  const counts = new Map<string, number>();
  for (const c of crimes) counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([category, count]) => ({ category: label(category), count }));
  return {
    month: crimes[0]?.month,
    total: crimes.length,
    top,
    sourceUrl: "https://www.police.uk/pu/your-area/",
  };
}

const SAMPLE_AREA: AreaInfo = {
  postcode: "E2 7AA (demo)",
  lat: 51.5265,
  lng: -0.0786,
  council: "Tower Hamlets",
  ward: "Weavers",
  region: "London",
  crime: {
    month: "2026-09",
    total: 412,
    top: [
      { category: "Violence and sexual offences", count: 121 },
      { category: "Anti social behaviour", count: 88 },
      { category: "Theft from the person", count: 57 },
    ],
    sourceUrl: "https://www.police.uk/pu/your-area/",
  },
  isSample: true,
};

/** Returns undefined when the address has no usable postcode. Never throws for "not found". */
export async function lookupArea(ctx: RenterContext): Promise<AreaInfo | undefined> {
  if (useSampleData()) {
    await sleep(600);
    return SAMPLE_AREA;
  }

  const pc = extractPostcode(ctx.address);
  let result: PcResult | undefined;
  if (pc.full) {
    const res = await fetchJson<{ result?: PcResult }>(
      `${POSTCODES}/postcodes/${encodeURIComponent(pc.full)}`,
      { timeoutMs: 8000 },
    ).catch(() => undefined);
    result = res?.result;
  }
  if (!result) {
    const outcode = pc.outcode ?? pc.full?.split(" ")[0];
    if (!outcode) return undefined;
    const res = await fetchJson<{ result?: PcResult }>(
      `${POSTCODES}/outcodes/${encodeURIComponent(outcode)}`,
      { timeoutMs: 8000 },
    ).catch(() => undefined);
    result = res?.result;
  }
  if (!result || result.latitude == null || result.longitude == null) return undefined;

  const area: AreaInfo = {
    postcode: result.postcode ?? result.outcode ?? pc.full ?? pc.outcode ?? "",
    lat: result.latitude,
    lng: result.longitude,
    council: first(result.admin_district),
    ward: first(result.admin_ward),
    region: result.region ?? undefined,
  };

  area.crime = await crimeNear(area.lat, area.lng).catch((err) => {
    console.warn("[area] crime lookup failed:", err instanceof Error ? err.message : err);
    return undefined;
  });
  return area;
}
