import { parallelSearch } from "@/lib/parallel";
import { ENFORCEMENT, keyTokens, matchOf, mentions } from "@/lib/match";

export const dynamic = "force-dynamic";
// A check runs several searches plus a summary (about 10 to 25s). Allow up to 60s on Vercel.
export const maxDuration = 60;

/**
 * GET /api/debug?q=<landlord name>
 * Shows what Parallel returns for the main searches and whether each result passes the name
 * filter, so you can see why a source reports "nothing found". For development only.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim();
  if (!q) return Response.json({ error: "Add ?q=<landlord name>" }, { status: 400 });

  const searches = {
    reviews: {
      objective: `Tenant reviews and complaints about the UK landlord or letting agent "${q}".`,
      queries: [`${q} reviews tenants`, `${q} letting agent complaints`],
    },
    enforcement: {
      objective: `Reports of "${q}" being fined, prosecuted or subject to council enforcement as a landlord or letting agent in the UK.`,
      queries: [`${q} landlord fined`, `${q} prosecuted council housing`],
    },
  };

  const out: Record<string, unknown> = { name: q, distinctive_words: keyTokens(q) };
  for (const [key, s] of Object.entries(searches)) {
    try {
      const results = await parallelSearch({ objective: s.objective, queries: s.queries, maxResults: 8 });
      out[key] = results.map((r) => {
        const text = `${r.title ?? ""} ${(r.excerpts ?? []).join(" ")}`;
        return {
          title: r.title,
          url: r.url,
          kept_by_name_filter: mentions(text, q),
          match: matchOf(text, q),
          has_enforcement_words: ENFORCEMENT.test(text),
          excerpt_start: (r.excerpts?.[0] ?? "").slice(0, 160),
        };
      });
    } catch (err) {
      out[key] = { error: err instanceof Error ? err.message : String(err) };
    }
  }
  return Response.json(out);
}
