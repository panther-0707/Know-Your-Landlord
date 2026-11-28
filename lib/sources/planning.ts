import type { AreaInfo } from "@/lib/schema";
import { fetchJson } from "@/lib/http";

/**
 * Recent planning applications near the property (noise, scaffolding, building work).
 * Free, no key: the GLA Planning London Datahub guest Elasticsearch API, all London boroughs.
 */
const PLD = "https://planningdata.london.gov.uk/api-guest/applications/_search";
const HEADER = { "X-API-AllowRequest": "be2rmRnt&" };
const RADIUS = "400m";
/** DD/MM/YYYY, two years back from "today" so the list stays recent. */
function sinceDate(from = new Date()): string {
  const d = new Date(Date.UTC(from.getUTCFullYear() - 2, from.getUTCMonth(), from.getUTCDate()));
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

type Hit = {
  _source?: {
    lpa_name?: string;
    lpa_app_no?: string;
    valid_date?: string;
    status?: string;
    description?: string;
    application_type?: string;
    decision?: string | null;
  };
};

/** Drop icon-only and empty descriptions the Datahub sometimes stores. */
function realDescription(text: string | undefined): string | undefined {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t || /^icon\b/i.test(t) || t.length < 8) return undefined;
  return t.length > 160 ? `${t.slice(0, 159).trimEnd()}…` : t;
}

/** "04/11/2026" -> "2026-11-04" for sorting and display. */
function isoDate(dmy: string | undefined): string | undefined {
  const m = dmy?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
}

export async function planningNear(lat: number, lng: number): Promise<AreaInfo["planning"]> {
  const body = {
    size: 8,
    query: {
      bool: {
        filter: [
          { geo_distance: { distance: RADIUS, centroid: { lat, lon: lng } } },
          { range: { valid_date: { gte: sinceDate() } } },
        ],
      },
    },
    _source: ["lpa_name", "lpa_app_no", "valid_date", "status", "description", "application_type", "decision"],
    sort: [{ valid_date: "desc" }],
  };

  const res = await fetchJson<{ hits?: { total?: { value?: number }; hits?: Hit[] } }>(PLD, {
    method: "POST",
    headers: { ...HEADER, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    timeoutMs: 12000,
  });

  const total = res.hits?.total?.value ?? 0;
  const apps = (res.hits?.hits ?? [])
    .map((h) => {
      const s = h._source ?? {};
      const description = realDescription(s.description);
      if (!s.lpa_app_no) return null;
      return {
        ref: s.lpa_app_no,
        borough: s.lpa_name ?? "London",
        type: s.application_type,
        status: s.status ?? undefined,
        decision: s.decision ?? undefined,
        description: description ?? `${s.application_type ?? "Planning application"} ${s.lpa_app_no}`,
        date: isoDate(s.valid_date),
        sourceUrl: s.lpa_name
          ? `https://planningdata.london.gov.uk/`
          : "https://www.london.gov.uk/programmes-strategies/planning/digital-planning/planning-london-datahub",
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .slice(0, 5);

  return {
    total,
    radiusMetres: 400,
    apps,
    sourceUrl: "https://www.london.gov.uk/programmes-strategies/planning/digital-planning/planning-london-datahub",
  };
}
