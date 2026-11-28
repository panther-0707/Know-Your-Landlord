import type { AreaInfo, RenterContext } from "@/lib/schema";
import { fetchJson } from "@/lib/http";
import { commuteFrom } from "./commute";
import { floodNear } from "./flood";
import { planningNear } from "./planning";
import { streetReportsNear } from "./streetReports";
import { sleep, useSampleData } from "./sample";

/**
 * Facts about where the property is: council, ward, street crime, FixMyStreet reports,
 * flood risk, nearby planning applications, and (when given) a door-to-door commute.
 * Free, no keys: postcodes.io, police.uk, FixMyStreet, Environment Agency, GLA planning, TfL.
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
  streetReports: {
    total: 20,
    radiusKm: 0.3,
    oldest: "2026-11-10",
    newest: "2026-11-27",
    top: [
      { category: "Flytipping", count: 8 },
      { category: "Potholes", count: 5 },
      { category: "Abandoned Lime bike or scooter", count: 4 },
    ],
    sourceUrl: "https://www.fixmystreet.com/around?lat=51.52650&lon=-0.07860",
  },
  commute: {
    to: "EC2M 7PY",
    mode: "public transport",
    minutes: 18,
    slowestMinutes: 27,
    route: "26 bus to Liverpool Street Station",
    when: "arriving by 09:00 on a weekday (demo)",
    sourceUrl: "https://tfl.gov.uk/plan-a-journey/",
  },
  flood: {
    longTerm: {
      band: "medium",
      high: 0,
      medium: 4,
      low: 0,
      sourceUrl: "https://www.gov.uk/check-long-term-flood-risk",
    },
    alerts: [],
    warningArea: "Lower River Lee from Hoddesdon to Canning Town",
    sourceUrl: "https://www.gov.uk/check-long-term-flood-risk",
  },
  planning: {
    total: 12,
    radiusMetres: 400,
    apps: [
      {
        ref: "2026/2349",
        borough: "Hackney",
        type: "Prior Approval",
        status: "Application Under Consideration",
        description: "Prior approval for change of use near Kingsland Road",
        date: "2026-11-04",
        sourceUrl: "https://planningdata.london.gov.uk/",
      },
    ],
    sourceUrl: "https://www.london.gov.uk/programmes-strategies/planning/digital-planning/planning-london-datahub",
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

  // Each extra is optional: one slow or failing source must not lose the others.
  const optional = <T>(what: string, lookup: Promise<T>): Promise<T | undefined> =>
    lookup.catch((err) => {
      console.warn(`[area] ${what} lookup failed:`, err instanceof Error ? err.message : err);
      return undefined;
    });
  const [crime, streetReports, commute, flood, planning] = await Promise.all([
    optional("crime", crimeNear(area.lat, area.lng)),
    optional("street reports", streetReportsNear(area.lat, area.lng)),
    optional("commute", commuteFrom(area.lat, area.lng, ctx)),
    optional("flood", floodNear(area.postcode, area.lat, area.lng)),
    // Planning London Datahub is London-wide; skip quietly outside the capital.
    area.region === "London"
      ? optional("planning", planningNear(area.lat, area.lng))
      : Promise.resolve(undefined),
  ]);
  return { ...area, crime, streetReports, commute, flood, planning };
}
