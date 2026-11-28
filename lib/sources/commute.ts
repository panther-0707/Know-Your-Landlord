import type { AreaInfo, Commute, RenterContext } from "@/lib/schema";
import { HttpError, fetchJson } from "@/lib/http";

/**
 * Door-to-door journey from the property to the place the renter travels to most days.
 * Free, no key (50 requests a minute): the TfL Unified API journey planner.
 * Covers public transport, cycling and walking in and around London. It has no driving times,
 * so nothing is returned for renters who travel by car.
 */
const TFL = "https://api.tfl.gov.uk";
const TFL_PLANNER = "https://tfl.gov.uk/plan-a-journey/";
const ARRIVE_BY = "0900";

type Leg = { mode?: { id?: string }; instruction?: { summary?: string } };
type Journey = { duration?: number; legs?: Leg[] };

/** The TfL `mode` parameter (undefined means its default mix of public transport) and a label. */
const MODES: Partial<Record<Commute, { param?: string; label: string }>> = {
  public_transport: { label: "public transport" },
  remote: { label: "public transport" },
  bike: { param: "cycle", label: "cycling" },
  walk: { param: "walking", label: "walking" },
};

/** The next Monday to Friday, so the times reflect a working day rather than today. */
function nextWeekday(from = new Date()): Date {
  const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + 1));
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() + 1);
  return day;
}

export async function commuteFrom(lat: number, lng: number, ctx: RenterContext): Promise<AreaInfo["commute"]> {
  if (!ctx.commuteTo) return undefined;
  const mode = ctx.commute ? MODES[ctx.commute] : MODES.public_transport;
  if (!mode) return undefined;

  const day = nextWeekday();
  const dayLabel = day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const base = {
    to: ctx.commuteTo,
    mode: mode.label,
    when: `arriving by ${ARRIVE_BY.slice(0, 2)}:${ARRIVE_BY.slice(2)} on ${dayLabel}`,
    sourceUrl: TFL_PLANNER,
  };

  const params = new URLSearchParams({
    date: day.toISOString().slice(0, 10).replace(/-/g, ""),
    time: ARRIVE_BY,
    timeIs: "Arriving",
  });
  if (mode.param) params.set("mode", mode.param);
  const from = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const to = encodeURIComponent(ctx.commuteTo.replace(/\s+/g, ""));

  let journeys: Journey[];
  try {
    const res = await fetchJson<{ journeys?: Journey[] }>(`${TFL}/Journey/JourneyResults/${from}/to/${to}?${params}`, {
      timeoutMs: 15000,
    });
    journeys = (res.journeys ?? []).filter((j) => typeof j.duration === "number" && j.duration > 0);
  } catch (err) {
    // TfL answers 300 or 404 when it cannot place the postcode: say so rather than fail the lookup.
    if (err instanceof HttpError && err.status && err.status < 500) return base;
    throw err;
  }
  if (journeys.length === 0) return base;

  const fastest = journeys.reduce((a, b) => ((b.duration as number) < (a.duration as number) ? b : a));
  const slowest = Math.max(...journeys.map((j) => j.duration as number));
  const route = (fastest.legs ?? [])
    .filter((l) => l.mode?.id !== "walking" && l.instruction?.summary)
    .map((l) => l.instruction?.summary as string)
    .join(", then ");

  return {
    ...base,
    minutes: fastest.duration as number,
    slowestMinutes: slowest > (fastest.duration as number) ? slowest : undefined,
    route: route || undefined,
  };
}
