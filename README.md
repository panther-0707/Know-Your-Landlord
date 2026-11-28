# Know Your Landlord

**"Carfax for your landlord."** Research a landlord or letting agent before you pay a deposit.
Built at Deen Developers Build Circuit (Open build x Parallel track).

Answer a few questions (landlord name, property address, where you are in the process, plus
optional payment, rent and travel details). The app checks public sources in parallel and returns
a one-page report: a traffic-light verdict, a plain-English summary, area facts, warnings based on
your answers, and a source link on every claim.

## System design

### Architecture

```mermaid
flowchart TD
    U["Renter"] --> W["Wizard UI<br/>app/page.tsx · CheckForm.tsx<br/>name, address, stage + optional answers"]
    W -->|"GET /api/check (Server-Sent Events)"| API["API route<br/>app/api/check/route.ts<br/>validates answers (advice.ts)"]
    API --> ORC["Orchestrator<br/>lib/orchestrate.ts"]
    REG[("Source registry<br/>sources/london.json")] -->|"which sources are enabled,<br/>coverage, privacy rules"| ORC

    subgraph LANDLORD["Landlord sources (run in parallel)"]
        direction LR
        P1["Reviews and news<br/>parallel.ts"]
        P2["Enforcement records<br/>rogueChecker.ts"]
        P3["Company records<br/>companiesHouse.ts"]
        T["Tribunal decisions<br/>tribunals.ts"]
        G["Insolvency notices<br/>gazette.ts"]
    end

    subgraph AREA["Area sources (area.ts, run in parallel)"]
        direction LR
        A1["postcodes.io<br/>council, ward, region"]
        A2["police.uk<br/>street crime"]
        A3["FixMyStreet<br/>street reports"]
        A4["Environment Agency<br/>flood risk"]
        A5["London Datahub<br/>planning"]
        A6["TfL<br/>journey time"]
    end

    ORC --> LANDLORD
    ORC --> AREA
    P1 & P2 & P3 -->|"Search API"| PAR(["Parallel"])
    T -->|"GOV.UK Search API"| GOV(["GOV.UK"])
    G --> GAZ(["The Gazette"])
    P3 -.->|"if key set"| CH(["Companies House API"])

    LANDLORD --> MATCH["Name matching and cleaning<br/>lib/match.ts<br/>exact phrase 0.95 · words only 0.6 · dedupe by URL"]
    MATCH --> SYN["Synthesis<br/>lib/synthesize.ts<br/>deterministic verdict from confident findings"]
    AREA --> SYN
    SYN --> SUM["Plain-English summary<br/>Parallel Responses API<br/>findings only, fixed-text fallback"]
    SUM --> MEAN["What this means for you<br/>lib/meaning.ts · advice.ts"]
    MEAN --> R["Report<br/>components/ReportCard.tsx"]
    R --> DONE["Renter sees: verdict, what it means,<br/>checklist, area, sources"]
```

### What happens on one check

```mermaid
sequenceDiagram
    autonumber
    actor Renter
    participant UI as Wizard UI
    participant API as /api/check
    participant O as Orchestrator
    participant S as Sources
    participant P as Parallel
    Renter->>UI: answers 6 questions
    UI->>API: EventSource ?q=…&address=…&stage=…
    API->>API: validate (400 with per-field errors)
    API->>O: runCheck(name, answers)
    O->>O: read registry, skip sources that do not apply
    par every enabled source
        O->>S: run(name, answers)
        S->>P: search (max 3 at once, retries)
        P-->>S: ranked URLs + excerpts
        S-->>O: findings, or no_data / not_checked / error
        O-->>UI: progress event (live tick)
    end
    O->>P: summarise confident findings only
    P-->>O: 2 sentences (or fall back to fixed text)
    O-->>UI: report event
    UI-->>Renter: verdict, what it means, checklist, area, sources
```

### Layers

| Layer | File | Job |
|---|---|---|
| Intake | `components/CheckForm.tsx`, `lib/advice.ts` | Six-step wizard. Name, address and stage are required. Validated in the browser and again on the server. |
| Registry | `sources/london.json`, `lib/registry.ts` | Lists every source with access type, coverage, join keys and terms risk. Adding a source is one entry here, plus a connector if it needs new code. Visible at `/sources`. |
| Orchestrator | `lib/orchestrate.ts` | Runs every enabled source in parallel, streams progress, records a typed status for each. |
| Connectors | `lib/sources/*.ts` | One file per source. Same signature: `(name, answers) => { findings }`. |
| Parallel client | `lib/parallel.ts` | Search and Responses APIs. Max 3 concurrent calls, retries on 429, timeouts and 5xx, falls back to simpler request shapes. |
| Matching | `lib/match.ts` | Keeps a result only if the landlord's name is in it. Scores confidence, strips page clutter, removes duplicates. |
| Synthesis | `lib/synthesize.ts` | Drops unsourced findings and sets the verdict from rules. |
| Meaning | `lib/meaning.ts`, `lib/advice.ts` | Turns findings and answers into plain-English takeaways, warnings and a checklist. |
| Report | `components/ReportCard.tsx` | Verdict, what this means for you (sources in dropdowns), checklist, area, how we checked. |

### Source statuses

Every source ends in one of four states, and the report keeps them apart:

| Status | Meaning | Example |
|---|---|---|
| `ok` | Looked and found something | 3 tribunal decisions |
| `no_data` | Looked and found nothing | no insolvency notices |
| `not_checked` | Did not look, with a reason | London-only list for a Manchester address; web research on a private individual |
| `error` | Tried and failed | Parallel timed out |

"Nothing found" and "could not check" are different statements, so the report never merges them.

### Verdict rules

| Verdict | When |
|---|---|
| 🔴 Records found | At least one confident enforcement finding (fine, prosecution, civil penalty, tribunal, banning order) |
| 🟠 Some concerns | Confident negative findings, but no enforcement |
| 🟢 No concerns found | Confident findings, none negative |
| ⚪ Unverified | No confident findings |

A finding is confident when the whole name appears as a phrase (0.95). When only the separate words appear (0.6), it is shown as a "possible match" and never counts.

### Debugging endpoints

| Endpoint | Shows |
|---|---|
| `/api/health` | Whether the Parallel key is loaded and which request shapes work (never shows the key) |
| `/api/debug?q=<name>` | Raw Parallel results for a name, and whether each passed the name filter |
| `/sources` | The source registry |

### Safety rules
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
