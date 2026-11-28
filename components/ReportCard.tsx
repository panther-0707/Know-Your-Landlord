/* eslint-disable @next/next/no-img-element */
import type { AreaInfo, CheckStatus, CheckedSource, Report } from "@/lib/schema";
import { MATCH_THRESHOLD } from "@/lib/schema";
import { takeawaysFrom } from "@/lib/meaning";

const VERDICT_LABEL = {
  green: "No concerns found",
  amber: "Some concerns",
  red: "Records found",
  unverified: "Unverified",
} as const;

function SourceLink({ url, name }: { url: string; name?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {name ?? url}
    </a>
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

function dayLabel(iso?: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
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
          {area.commute && (
            <div>
              <dt>Commute to {area.commute.to}</dt>
              <dd>
                {area.commute.minutes != null ? (
                  <>
                    About {area.commute.minutes}
                    {area.commute.slowestMinutes && area.commute.slowestMinutes !== area.commute.minutes
                      ? ` to ${area.commute.slowestMinutes}`
                      : ""}{" "}
                    minutes by {area.commute.mode}
                    {area.commute.route ? `, via ${area.commute.route}` : ""}.
                  </>
                ) : (
                  <>No route found by {area.commute.mode}.</>
                )}{" "}
                <span className="muted">{area.commute.when}.</span>
                <span className="source">
                  Source:{" "}
                  <a href={area.commute.sourceUrl} target="_blank" rel="noreferrer">
                    Transport for London
                  </a>
                </span>
              </dd>
            </div>
          )}
          {area.flood && (
            <div>
              <dt>Flood risk</dt>
              <dd>
                Long-term risk for this postcode: <strong>{area.flood.longTerm.band}</strong>
                {(area.flood.longTerm.high > 0 || area.flood.longTerm.medium > 0) && (
                  <>
                    {" "}
                    ({area.flood.longTerm.high} high / {area.flood.longTerm.medium} medium properties
                    counted in the postcode)
                  </>
                )}
                .
                {area.flood.alerts.length > 0 ? (
                  <ul className="crime-list">
                    {area.flood.alerts.map((a) => (
                      <li key={a.area + a.severity}>
                        Live {a.severity.toLowerCase()}: {a.area}
                        {a.raised ? ` (raised ${dayLabel(a.raised)})` : ""}
                      </li>
                    ))}
                  </ul>
                ) : area.flood.warningArea ? (
                  <span className="muted"> No live alerts. Area: {area.flood.warningArea}.</span>
                ) : (
                  <span className="muted"> No live flood alerts nearby.</span>
                )}
                <span className="source">
                  Source:{" "}
                  <a href={area.flood.sourceUrl} target="_blank" rel="noreferrer">
                    Environment Agency / GOV.UK
                  </a>
                  . Risk is for the postcode area, not a single building.
                </span>
              </dd>
            </div>
          )}
          {area.planning && area.planning.total > 0 && (
            <div>
              <dt>Planning applications within {area.planning.radiusMetres} m</dt>
              <dd>
                {area.planning.total.toLocaleString("en-GB")} in the last two years
                {area.planning.apps.length > 0 && (
                  <ul className="crime-list">
                    {area.planning.apps.slice(0, 3).map((a) => (
                      <li key={a.ref}>
                        {a.borough} {a.ref}
                        {a.date ? ` (${dayLabel(a.date)})` : ""}: {a.description}
                        {a.status ? ` — ${a.status}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
                <span className="source">
                  Source:{" "}
                  <a href={area.planning.sourceUrl} target="_blank" rel="noreferrer">
                    Planning London Datahub
                  </a>
                  . Nearby building work can mean months of noise and scaffolding.
                </span>
              </dd>
            </div>
          )}
          {area.streetReports && area.streetReports.total > 0 && (
            <div>
              <dt>Street problems within {area.streetReports.radiusKm} km</dt>
              <dd>
                {area.streetReports.total} recent report{area.streetReports.total === 1 ? "" : "s"}
                {area.streetReports.oldest && area.streetReports.newest
                  ? ` (${dayLabel(area.streetReports.oldest)} to ${dayLabel(area.streetReports.newest)})`
                  : ""}
                {area.streetReports.top.length > 0 && (
                  <ul className="crime-list">
                    {area.streetReports.top.map((c) => (
                      <li key={c.category}>
                        {c.category}: {c.count}
                      </li>
                    ))}
                  </ul>
                )}
                <span className="source">
                  Source:{" "}
                  <a href={area.streetReports.sourceUrl} target="_blank" rel="noreferrer">
                    FixMyStreet
                  </a>
                  . Only covers reports made on that site, so this is not a score for the street.
                </span>
              </dd>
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
  const takeaways = takeawaysFrom(confident);
  return (
    <article className="report">
      <header className={`verdict-banner ${report.verdict}`}>
        <p className="verdict-label">{VERDICT_LABEL[report.verdict]}</p>
        <h2>{report.subject}</h2>
        <p className="address">{report.context.address}</p>
        <p className="summary">{report.summary}</p>
        {report.aiSummary && (
          <p className="ai-note">Summary written by Parallel from the sources below.</p>
        )}
      </header>

      {report.isSample && (
        <p className="banner">
          Demo mode: these findings are sample data, not real information about this landlord.
        </p>
      )}

      <section className="section">
        <h3>What this means for you</h3>
        {takeaways.length === 0 ? (
          <p className="empty">
            {report.checked.some((c) => c.status === "not_checked" || c.status === "error")
              ? "We found nothing confident about this name, but some sources could not be checked (see How we checked)."
              : "We found no public records about this name. That is not a guarantee, so still follow the steps below."}
          </p>
        ) : (
          <ul className="takeaways">
            {takeaways.map((t) => (
              <li key={t.id} className={`takeaway ${t.level}`}>
                <p className="takeaway-title">{t.title}</p>
                <p className="takeaway-action">
                  <strong>What to do:</strong> {t.action}
                </p>
                <details className="sources-dropdown">
                  <summary>
                    See {t.findings.length} source{t.findings.length === 1 ? "" : "s"}
                  </summary>
                  <ul className="findings">
                    {t.findings.map((f, i) => (
                      <li key={i}>
                        <p className="claim">{f.claim}</p>
                        {f.excerpt && f.excerpt !== f.claim && <blockquote className="excerpt">{f.excerpt}</blockquote>}
                        <p className="source">
                          <SourceLink url={f.sourceUrl} name={f.sourceName} />
                          {f.date ? ` · ${f.date.slice(0, 10)}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        )}
        {possible.length > 0 && (
          <details className="possible">
            <summary>
              {possible.length} possible match{possible.length === 1 ? "" : "es"}: may be a different business, so not
              used in the rating
            </summary>
            <ul className="findings">
              {possible.map((f, i) => (
                <li key={i}>
                  <p className="claim">{f.claim}</p>
                  {f.excerpt && f.excerpt !== f.claim && <blockquote className="excerpt">{f.excerpt}</blockquote>}
                  <p className="source">
                    <SourceLink url={f.sourceUrl} name={f.sourceName} />
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {report.warnings.length > 0 && (
        <section className="section">
          <h3>Based on what you told us</h3>
          <ul className="advice">
            {report.warnings.map((w, i) => (
              <li key={i} className={w.level}>
                <p>{w.text}</p>
                {w.sourceUrl && (
                  <details className="sources-dropdown">
                    <summary>See source</summary>
                    <p className="source">
                      <SourceLink url={w.sourceUrl} name={w.sourceName} />
                    </p>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section">
        <h3>Your checklist before you pay</h3>
        <ul className="steps">
          {report.nextSteps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      </section>

      {report.area && <AreaSection area={report.area} />}

      <section className="section">
        <details className="how-checked">
          <summary>
            <h3>How we checked</h3>
            <span className="count">
              {report.checked.filter((c) => c.status === "ok" || c.status === "no_data").length} of{" "}
              {report.checked.length} sources checked
            </span>
          </summary>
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
        </details>
      </section>

      <p className="disclaimer">
        This report summarises public sources and is not legal advice. Absence of records does not prove a
        landlord is safe. Rules quoted here apply to England unless stated. <a href="/sources">See all sources</a>.
      </p>
    </article>
  );
}
