# Know Your Landlord

Research a landlord or letting agent before you pay a deposit.
Built at Deen Developers Build Circuit (Open build x Parallel track).

Enter a name and the app checks several public sources in parallel, then returns a short
report with a traffic-light verdict and a source link on every claim.

## How it works

```
Browser UI -> /api/check (SSE) -> 3 sources in parallel -> synthesize -> Report
                                   - parallel.ts        (web research + citations)
                                   - rogueChecker.ts    (London enforcement records)
                                   - companiesHouse.ts  (company and portfolio links)
```

Core rule: **no source means no claim.** Any finding without a valid `sourceUrl` is dropped in
`lib/synthesize.ts`. Findings are phrased as facts ("Civil penalty issued by Camden"), never
accusations.

## Getting started

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. With `USE_SAMPLE_DATA=true` (the default in `.env.example`) the app
runs entirely on `data/sample.json`, clearly labelled as demo data. Keep this as the live-demo
fallback.

## Project layout

| Path | Purpose | Owner |
|---|---|---|
| `lib/schema.ts` | The `Report` / `Finding` contract everything is built around | everyone |
| `lib/sources/parallel.ts` | Web research via Parallel | Research |
| `lib/sources/rogueChecker.ts` | London Rogue Landlord Checker | Data |
| `lib/sources/companiesHouse.ts` | Companies House lookups | Data |
| `lib/synthesize.ts` | Merge findings, pick verdict, drop unsourced claims | Glue |
| `lib/orchestrate.ts` | Runs sources in parallel and streams progress | Glue |
| `app/api/check/route.ts` | SSE endpoint | Glue |
| `app/page.tsx`, `components/` | UI | Frontend |

## Next steps (room to grow)

- Live Parallel, Rogue Checker and Companies House lookups (currently TODO stubs)
- Map of reviewed landlords near an address
- Alerts when a saved landlord has new records
- Tenant-submitted reviews
- More cities beyond London
