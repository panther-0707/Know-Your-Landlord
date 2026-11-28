/* eslint-disable @next/next/no-img-element */
import type { AreaInfo, CheckStatus, CheckedSource, Finding, FindingCategory, Report } from "@/lib/schema";
import { MATCH_THRESHOLD } from "@/lib/schema";

const VERDICT_LABEL = {
  green: "No concerns found",
  amber: "Some concerns",
  red: "Records found",
  unverified: "Unverified",
} as const;

const CATEGORY_LABEL: Record<FindingCategory, string> = {
  enforcement: "Enforcement records",
  company: "Company records",
  reputation: "News and reviews",
  property: "Property records",
};

const CATEGORY_ORDER: FindingCategory[] = ["enforcement", "company", "property", "reputation"];

function SourceLink({ url, name }: { url: string; name?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {name ?? url}
    </a>
  );
}

function FindingsGroup({ category, items }: { category: FindingCategory; items: Finding[] }) {
  if (items.length === 0) return null;
  return (
    <div className="findings-group">
      <h3>{CATEGORY_LABEL[category]}</h3>
      <ul className="findings">
        {items.map((f, i) => (
          <li key={i}>
            <p className="claim">{f.claim}</p>
            {f.excerpt && f.excerpt !== f.claim && <blockquote className="excerpt">{f.excerpt}</blockquote>}
            <p className="source">
              Source: <SourceLink url={f.sourceUrl} name={f.sourceName} />
              {f.date ? ` (${f.date})` : ""}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Esri World Imagery export: a static satellite image for a small box around the point. */
function satelliteUrl(lat: number, lng: number): string {
  const dLat = 0.0018;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const bbox = [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((n) => n.toFixed(6)).join(",");
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${bbox}&bboxSR=4326&imageSR=3857&size=640,400&format=jpg&f=image`;
}

function monthLabel(ym?: string): string {
  if (!ym) return "the latest month";
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function AreaSection({ area }: { area: AreaInfo }) {
  const mapsUrl = `https://www.google.com/maps/@${area.lat},${area.lng},180m/data=!3m1!1e3`;
  return (
    <section className="section">
      <h3>The area</h3>
      <div className="area-grid">
        <figure className="satellite">
          <img
            src={satelliteUrl(area.lat, area.lng)}
            alt={`Satellite view around ${area.postcode}`}
            loading="lazy"
            onError={(e) => {
              // If imagery can't load (offline, blocked network), show a plain placeholder instead.
              const img = e.currentTarget;
              img.removeAttribute("src");
              img.alt = "";
              img.parentElement?.classList.add("no-image");
            }}
          />
          <span className="pin" aria-hidden="true" />
          <figcaption>
            Imagery: Esri, Maxar, Earthstar Geographics.{" "}
            <a href={mapsUrl} target="_blank" rel="noreferrer">
              Open in Google Maps
            </a>
          </figcaption>
        </figure>
        <dl className="area-facts">
          <div>
            <dt>Postcode</dt>
            <dd>{area.postcode}</dd>
          </div>
          {area.council && (
            <div>
              <dt>Council</dt>
              <dd>{area.council}</dd>
            </div>
          )}
          {area.ward && (
            <div>
              <dt>Ward</dt>
              <dd>{area.ward}</dd>
            </div>
          )}
          {area.crime && (
            <div>
              <dt>Street crime within about 1 mile</dt>
              <dd>
                {area.crime.total.toLocaleString("en-GB")} reports in {monthLabel(area.crime.month)}
                {area.crime.top.length > 0 && (
                  <ul className="crime-list">
                    {area.crime.top.map((c) => (
                      <li key={c.category}>
                        {c.category}: {c.count}
                      </li>
                    ))}
                  </ul>
                )}
                <span className="source">
                  Source:{" "}
                  <a href={area.crime.sourceUrl} target="_blank" rel="noreferrer">
                    police.uk
                  </a>
                  . Busy town-centre areas always show higher numbers.
                </span>
              </dd>
            </div>
          )}
        </dl>
      </div>
    </section>
  );
}

const STATUS_MARK: Record<CheckStatus, string> = { ok: "✓", no_data: "–", not_checked: "?", error: "!" };

function statusText(c: CheckedSource): string {
  if (c.status === "error") return "could not check";
  if (c.status === "not_checked") return "not checked";
  if (c.source === "area") return "found";
  if (c.status === "no_data") return "nothing found";
  return `${c.count} finding${c.count === 1 ? "" : "s"}`;
}

export function ReportCard({ report }: { report: Report }) {
  const confident = report.findings.filter((f) => (f.match?.confidence ?? 1) >= MATCH_THRESHOLD);
  const possible = report.findings.filter((f) => (f.match?.confidence ?? 1) < MATCH_THRESHOLD);
  return (
    <article className="report">
      <header className={`verdict-banner ${report.verdict}`}>
        <p className="verdict-label">{VERDICT_LABEL[report.verdict]}</p>
        <h2>{report.subject}</h2>
        <p className="address">{report.context.address}</p>
        <p className="summary">{report.summary}</p>
        {report.aiSummary && (
          <p className="ai-note">Summary written by Parallel from the sourced findings below.</p>
        )}
      </header>

      {report.isSample && (
        <p className="banner">
          Demo mode: these findings are sample data, not real information about this landlord.
        </p>
      )}

      {report.area && <AreaSection area={report.area} />}

      {report.warnings.length > 0 && (
        <section className="section">
          <h3>Worth knowing from your answers</h3>
          <ul className="advice">
            {report.warnings.map((w, i) => (
              <li key={i} className={w.level}>
                <p>{w.text}</p>
                {w.sourceUrl && (
                  <p className="source">
                    Source: <SourceLink url={w.sourceUrl} name={w.sourceName} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section">
        <h3>What we checked</h3>
        <ul className="checked">
          {report.checked.map((c) => (
            <li key={c.source} className={c.status}>
              <span className="mark" aria-hidden="true">
                {STATUS_MARK[c.status]}
              </span>
              <span>
                {c.label}
                {c.reason && c.status !== "ok" && <span className="reason"> · {c.reason}</span>}
              </span>
              <span className="count">{statusText(c)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h3>Findings</h3>
        {confident.length === 0 ? (
          <p className="empty">
            {report.checked.some((c) => c.status === "not_checked" || c.status === "error")
              ? "No confident matches in the sources we could check. Some sources were not checked (see above)."
              : "No public records were found for this name in the sources we checked."}
          </p>
        ) : (
          CATEGORY_ORDER.map((cat) => (
            <FindingsGroup key={cat} category={cat} items={confident.filter((f) => f.category === cat)} />
          ))
        )}
        {possible.length > 0 && (
          <details className="possible">
            <summary>
              {possible.length} possible match{possible.length === 1 ? "" : "es"} (may be a different business, not
              used in the rating)
            </summary>
            <ul className="findings">
              {possible.map((f, i) => (
                <li key={i}>
                  <p className="claim">{f.claim}</p>
                  {f.excerpt && f.excerpt !== f.claim && <blockquote className="excerpt">{f.excerpt}</blockquote>}
                  <p className="source">
                    Source: <SourceLink url={f.sourceUrl} name={f.sourceName} />
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="section">
        <h3>Before you pay</h3>
        <ul className="steps">
          {report.nextSteps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      </section>

      <p className="disclaimer">
        This report summarises public sources and is not legal advice. Absence of records does not prove a
        landlord is safe. Rules quoted here apply to England unless stated. <a href="/sources">See all sources</a>.
      </p>
    </article>
  );
}
