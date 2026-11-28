# TASKS: who works where

Build stops **16:30**. Feature freeze **15:00**. Submit by **16:15**.

Three people, three separate sets of files, so nobody edits the same file.

| Person | Role | Files you own |
|---|---|---|
| **A** | Research (Parallel) | `lib/sources/parallel.ts` |
| **B** | Data (official records) | `lib/sources/rogueChecker.ts`, `lib/sources/companiesHouse.ts` (+ new `lib/match.ts`, `data/rogue-snapshot.json`) |
| **C** | Frontend, integration, demo | `app/*`, `components/*`, `lib/synthesize.ts`, `lib/orchestrate.ts`, `lib/schema.ts`, README |

**Shared rules**
- One branch each: `research/parallel`, `data/sources`, `ui/polish`. Small PRs into `main`. Merge quickly.
- Only **C** edits `lib/schema.ts`, and only after telling A and B in the group chat.
- Never commit `.env.local` (it is already in `.gitignore`).
- Keep `USE_SAMPLE_DATA=true` working. It is the demo safety net.

---

## How the code fits together

```
app/page.tsx                  UI. Opens EventSource to /api/check?q=...
app/api/check/route.ts        Streams events (SSE). Calls runCheck().
lib/orchestrate.ts            Runs the 3 sources in parallel, emits progress, then the report.
  ├─ lib/sources/parallel.ts        (A)  researchWithParallel(subject)
  ├─ lib/sources/rogueChecker.ts    (B)  checkRogueLandlordList(subject)
  └─ lib/sources/companiesHouse.ts  (B)  lookupCompany(subject)
lib/synthesize.ts             Drops unsourced findings, picks verdict, builds the Report.
components/ReportCard.tsx     Renders the Report.
lib/schema.ts                 The contract: Finding, Report, ProgressEvent.
```

Every source has the same signature: `(subject: string) => Promise<{ findings: Finding[] }>`.
Each returns a list of `Finding` and never throws for "no results" (return `[]`).

### The contract (`lib/schema.ts`)

```ts
type Finding = {
  category: "enforcement" | "company" | "reputation";
  claim: string;        // a FACT, never an accusation
  sourceUrl: string;    // REQUIRED. No source = no claim (synthesize.ts drops it)
  sourceName?: string;  // e.g. "London Rogue Landlord Checker"
  date?: string;        // ISO date if known
  sentiment?: "negative" | "neutral" | "positive";
};
```

**Wording rule:** "Civil penalty issued by Camden (2025)" is OK. "This landlord is a scammer" is not.

### Run it

```bash
npm install
cp .env.example .env.local      # Windows: copy .env.example .env.local
npm run dev                     # http://localhost:3000
```

Test the API without the UI:
```bash
curl -N "http://localhost:3000/api/check?q=Some%20Lettings%20Ltd"
```

---

## Person A: Research (Parallel)

**Your file:** `lib/sources/parallel.ts`
**Your function:** `researchWithParallel(subject)` (line ~12)

The sample-data branch at the top (lines ~13 to 16) stays. You replace the final block:

```ts
  // TODO: live Parallel call using `subject`.
  void subject;
  return { findings: [] };
```

### Steps

1. **Get access.** Claim the Parallel credits (partner pack) and put the key in `.env.local` as `PARALLEL_API_KEY=...`.
2. **Smoke test outside the app.** Make a throwaway script (don't commit it) that calls Parallel with a landlord name and prints the raw response. Confirm you can see results **and source URLs**.
3. **Write the research objective.** Ask for facts about the landlord or letting agent in the UK: tribunal or court cases, council action, news coverage, tenant complaints, review patterns. Ask for a source URL for each item. Add "UK" or "London" to avoid namesakes.
4. **Map results to `Finding[]`:**
   - `category`: `"reputation"` (use `"enforcement"` for court or council action)
   - `claim`: one factual sentence
   - `sourceUrl`: the citation URL (**drop the item if there is none**)
   - `sentiment`: `"negative"` for complaints or cases, `"neutral"` otherwise
5. **Add a timeout** (about 20 to 25 s) using `AbortController`. On timeout or error, return `{ findings: [] }`. The orchestrator already catches thrown errors, but a clean `[]` is nicer.
6. **Only keep real findings.** If the web has nothing about the name, return `[]`. Do not invent.
7. **Test on 3 names:** both demo subjects and one random unknown name.

### Definition of done
- A real landlord name returns at least 1 finding with a working link in under about 20 s.
- Unknown name returns `[]` without crashing.
- No claim worded as an accusation.

### Don't touch
`schema.ts`, `synthesize.ts`, `orchestrate.ts`, UI files.

---

## Person B: Data (official records)

**Your files:**
- `lib/sources/rogueChecker.ts` → `checkRogueLandlordList(subject)` (line ~13)
- `lib/sources/companiesHouse.ts` → `lookupCompany(subject)` (line ~12)
- New: `lib/match.ts` (name matching), `data/rogue-snapshot.json` (offline copy)

Each file has the same `// TODO: live ... lookup` block at the bottom that you replace.

### Part 1: London Rogue Landlord Checker (do this first, it is the riskiest)

Page: https://www.london.gov.uk/rogue-landlord-checker

The results are listed on paginated pages (`...rogue-landlords-checker?page=N`). Each entry shows a name (sometimes with a company number), the **action type** (Civil Penalty, Criminal Conviction, Expulsion from redress scheme), the **authority** (e.g. Camden), a date, and sometimes a fine.

**30-minute timebox. Try in this order:**
1. **Plan A:** does the page take a search or filter parameter? Try it in the browser first.
2. **Plan B:** fetch all pages once, parse the entries, cache them in memory (a module-level variable), then match locally. `npm i cheerio` is fine for HTML parsing.
3. **Plan C (always do this too):** save the parsed list to `data/rogue-snapshot.json` and fall back to it if the live site fails. The demo must never depend on this site being up.

Be gentle with the site: fetch once, cache, don't loop.

### Part 2: Name matching (`lib/match.ts`)

```ts
export function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd|llp|plc|the|and|&)\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
// Individuals appear as "Surname, Firstname": flip them before comparing.
```

Prefer an **exact normalised match**; allow "contains" only when the shorter name is long enough that false matches are unlikely. **A false positive is worse than a miss**, because it names the wrong person.

### Part 3: Return findings

```ts
{
  category: "enforcement",
  claim: "Civil penalty issued by Camden (2025)",
  sourceUrl: "https://www.london.gov.uk/rogue-landlord-checker",
  sourceName: "London Rogue Landlord Checker",
  date: "2025-01-01",
  sentiment: "negative",
}
```

### Part 4: Companies House

1. Get a free key at https://developer.company-information.service.gov.uk/ and add `COMPANIES_HOUSE_API_KEY=...` to `.env.local`.
2. The API uses HTTP Basic auth: the **key is the username, the password is empty**.
3. Endpoints (base `https://api.company-information.service.gov.uk`):
   - `GET /search/companies?q=<name>`: find the company number
   - `GET /company/<number>`: status, incorporation date
   - `GET /company/<number>/officers`: directors (stretch goal)
4. Link each finding to `https://find-and-update.company-information.service.gov.uk/company/<number>`.
5. Return neutral facts: "Active company, incorporated 2016" (sentiment `"neutral"`). Use `"negative"` only for objective facts like "Dissolved" or "In liquidation".
6. **Stretch:** officers' other appointments to show a wider portfolio.

### Definition of done
- A name that is on the checker returns a finding. A clean name returns `[]`.
- No false positives on 5 random names.
- Snapshot fallback works with Wi-Fi off.
- Companies House returns a status finding with a working link.

### Don't touch
`schema.ts`, `synthesize.ts`, `orchestrate.ts`, UI files.

---

## Person C: Frontend, integration, demo

**Your files:** `app/page.tsx`, `app/globals.css`, `components/ProgressFeed.tsx`, `components/ReportCard.tsx`, `lib/synthesize.ts`, `lib/orchestrate.ts`, `lib/schema.ts`, `README.md`

### Step 0 (first 15 min)
Merge the scaffold PR and make sure A and B can run `npm run dev`.

### Step 1: Look at it in a browser
The scaffold was typechecked and built, and its API was tested, but **the UI has not been viewed**. Open http://localhost:3000, run a search, fix whatever is broken. Check desktop and phone width.

### Step 2: Add "What we checked" and "Before you pay" sections

Announce this in the group chat first, then:

**`lib/schema.ts`**: add

```ts
export type CheckedSource = {
  source: SourceName;
  label: string;
  count: number;
  status: "done" | "error";
};
```
and add two fields to `Report`:
```ts
  checked: CheckedSource[];
  nextSteps: string[];
```

**`lib/orchestrate.ts`**: the `SOURCES.map(...)` currently returns `Finding[]`. Change it to return `{ findings, checked }` per source (count on success, `status: "error"` in the catch), then pass `checked` into `synthesize(...)`.

**`lib/synthesize.ts`**: add a `checked: CheckedSource[]` parameter to `synthesize()` and include it plus `nextSteps` in the returned object:
```ts
nextSteps: [
  "Ask for the property licence number and check it with the council",
  "Check your deposit will be protected in a government-approved scheme",
  "Get the tenancy agreement and all promises in writing before paying",
],
```

**`components/ReportCard.tsx`**: render two new blocks:
- "What we checked": one line per `report.checked` item (✓ + label + count)
- "Before you pay": a bullet list of `report.nextSteps`

Add the matching classes to `app/globals.css`.

### Step 3: Polish
- Verdict badge and spacing (`.verdict` in `globals.css`, `VERDICT_LABEL` in `ReportCard.tsx`)
- Empty state when a source finds nothing ("No records found")
- Error state for a failed source (the progress feed already shows ✕)
- Group findings by category
- A "Copy report" button (stretch)

### Step 4: Integrate (14:00)
1. Merge A's and B's PRs into `main`.
2. Set `USE_SAMPLE_DATA=false` in `.env.local`.
3. Run **both demo subjects** end to end. Check wording, links, and speed.
4. Kill the Wi-Fi once to confirm the failure behaviour is sensible.

### Step 5: Demo and submission
- Write the 3-minute script: about 2 minutes of demo, 1 minute of Q&A.
- Prepare answers to likely questions:
  - *"Isn't there already a rogue landlord list?"* Yes, for fines and prosecutions in London only. We combine it with company records and the wider web, and explain it in plain English with a source on every claim.
  - *"How accurate is it?"* It only reports sourced facts, and says so when it finds nothing. No records does not mean safe.
  - *"What next?"* Map of reviewed landlords, alerts for saved landlords, tenant reviews, more cities.
- One-line pitch: *"You'd research a car before buying it. Why not the person you're giving £1,500 to?"*
- Record a backup video of a working run.
- Submit before **16:30** (aim for 16:15).

### Don't touch
`lib/sources/*` (A and B own those).

---

## Demo subjects (fill in by 12:20)

| Subject | Why | Expected |
|---|---|---|
| _(name with real public records)_ | Shows a red or amber report | Enforcement finding + source link |
| _(clean or unknown name)_ | Shows "unverified" or "no concerns" | Empty or neutral result |

Use real public records only for the demo, phrase everything as sourced fact, and don't pick a private individual if you can avoid it.

---

## Timeline

| Time | Milestone |
|---|---|
| 12:20 | All three running locally. Demo subjects chosen. Parallel key works. |
| 13:30 | A: real Parallel result. B: knows how to read the checker. C: UI polished on sample data. |
| 14:00 | Merge everything. Test live. |
| **15:00** | **Feature freeze. Bug fixes only.** |
| 15:00 to 16:00 | Rehearse twice. Record backup video. |
| 16:15 | Submit. |

## If something breaks

| Problem | Fallback |
|---|---|
| Checker can't be read | Use `data/rogue-snapshot.json`, or have Parallel read the page |
| Parallel slow or failing | Show the other two sources, keep sample mode ready |
| Wi-Fi dies during the demo | Switch to `USE_SAMPLE_DATA=true` or play the backup video |
| Merge conflict | Ask in chat, don't force-push `main` |
