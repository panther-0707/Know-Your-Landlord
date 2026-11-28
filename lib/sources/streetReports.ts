import type { AreaInfo } from "@/lib/schema";
import { USER_AGENT, fetchText } from "@/lib/http";

/**
 * Problems residents reported near the property through FixMyStreet (mySociety): fly-tipping,
 * litter, potholes, broken lights. Free, no key: the public RSS feed for a point and radius.
 *
 * mySociety warns that these reports cannot be used to compare areas (councils have other
 * reporting channels), so the report shows them as a list, never as a score.
 */
const FMS = "https://www.fixmystreet.com";
const RADIUS_KM = 0.3;

const decode = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

const tag = (item: string, name: string) => item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1];

export async function streetReportsNear(lat: number, lng: number): Promise<AreaInfo["streetReports"]> {
  const point = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const xml = await fetchText(`${FMS}/rss/l/${point}/${RADIUS_KM}`, {
    headers: { "User-Agent": USER_AGENT },
    timeoutMs: 12000,
  });
  if (!xml.includes("<channel>")) throw new Error("FixMyStreet did not return a feed");

  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const counts = new Map<string, number>();
  const days: string[] = [];
  for (const item of items) {
    const category = decode(tag(item, "category") ?? "") || "Other";
    counts.set(category, (counts.get(category) ?? 0) + 1);
    const when = new Date(tag(item, "pubDate") ?? "");
    if (!Number.isNaN(when.getTime())) days.push(when.toISOString().slice(0, 10));
  }
  days.sort();

  return {
    total: items.length,
    radiusKm: RADIUS_KM,
    oldest: days[0],
    newest: days[days.length - 1],
    top: [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([category, count]) => ({ category, count })),
    sourceUrl: `${FMS}/around?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`,
  };
}
