# Know Your Landlord

**"Carfax for your landlord."** Research a landlord or letting agent before you pay a deposit.
Built at Deen Developers Build Circuit (Open build x Parallel track).

Answer a few questions (landlord name, property address, where you are in the process, plus
optional payment, rent and travel details). The app checks public sources in parallel and returns
a one-page report: a traffic-light verdict, a plain-English summary, area facts, warnings based on
your answers, and a source link on every claim.

## How it works

```
Wizard UI -> /api/check (SSE, live progress)
               ├─ parallel.ts        Parallel Search: reviews, complaints, news
               ├─ rogueChecker.ts    Parallel Search: London Rogue Landlord Checker + fines
               ├─ tribunals.ts       GOV.UK Search API: property tribunal decisions by address
               ├─ companiesHouse.ts  Companies House API, or Parallel Search on the CH site
               ├─ gazette.ts         The Gazette: corporate insolvency notices
               └─ area.ts            postcodes.io, police.uk, FixMyStreet, flood, planning, TfL
            -> synthesize: drop unsourced claims, dedupe, deterministic verdict
            -> Parallel Responses API: 2-sentence summary from the findings only (falls back to fixed text)
            -> Report (with satellite view of the address)
```

Core rules:
- **No source means no claim.** Findings without a valid URL are dropped.
- **Name must match.** A result is kept only if every distinctive word of the name appears in it
  (legal suffixes like Ltd are ignored), so "Acme Lettings" never matches "Acme Anvils".
- **The verdict is deterministic.** Red needs an enforcement record (fine, prosecution, civil
  penalty, tribunal...). The AI only writes the summary wording, from the findings it is given.
- Findings say what a source reports. They never call anyone a scammer.

## Getting started

```bash
npm install
cp .env.example .env.local     # Windows: copy .env.example .env.local
# put your Parallel key in .env.local: PARALLEL_API_KEY=...
npm run dev
```

Open http://localhost:3000.

- `USE_SAMPLE_DATA=false`: live data (needs `PARALLEL_API_KEY`).
- `USE_SAMPLE_DATA=true`: runs on `data/sample.json`, clearly labelled as demo data. Use this if
  the Wi-Fi or an API fails during the demo.

Test the API directly:
```bash
curl -N "http://localhost:3000/api/check?q=Foxtons&address=E2%207AA&stage=viewing"
```

## Project layout

| Path | Purpose |
|---|---|
| `lib/schema.ts` | The `Report` / `Finding` / `AreaInfo` contract |
| `lib/parallel.ts` | Parallel client: Search API and Responses API |
| `lib/match.ts` | Name matching, enforcement keywords, search result to finding |
| `lib/sources/*.ts` | One file per source |
| `lib/advice.ts` | Validation, deposit caps, warnings and next steps (GOV.UK rules) |
| `lib/synthesize.ts` | Merge, dedupe, verdict |
| `lib/orchestrate.ts` | Runs sources in parallel, streams progress, writes the summary |
| `app/api/check/route.ts` | SSE endpoint |
| `components/CheckForm.tsx` | Step-by-step wizard |
| `components/ReportCard.tsx` | The report |

## Room to grow

- EPC band and Ofcom broadband/mobile (free keys; documented in `sources/london.json`)
- Defra noise maps, Google/Trustpilot agent reviews
- Landlord credit checks (needs consent and a lawful basis) and paid CCJ lookups
- Nextdoor Search API if access is granted; Facebook groups stay off (API removed)
- HMO licence register scan per council
- Saved landlords with alerts for new records, tenant-submitted reviews
- Coverage beyond London's enforcement list
