import type { Finding, FindingCategory, Report } from "@/lib/schema";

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

export function ReportCard({ report }: { report: Report }) {
  return (
    <article className="report">
      <header className={`verdict-banner ${report.verdict}`}>
        <p className="verdict-label">{VERDICT_LABEL[report.verdict]}</p>
        <h2>{report.subject}</h2>
        <p className="address">{report.context.address}</p>
        <p className="summary">{report.summary}</p>
      </header>

      {report.isSample && (
        <p className="banner">
          Demo mode: these findings are sample data, not real information about this landlord.
        </p>
      )}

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
                {c.status === "error" ? "!" : c.count > 0 ? "✓" : "–"}
              </span>
              <span>{c.label.replace(/^(\w)/, (m) => m.toUpperCase())}</span>
              <span className="count">
                {c.status === "error" ? "could not check" : `${c.count} finding${c.count === 1 ? "" : "s"}`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h3>Findings</h3>
        {report.findings.length === 0 ? (
          <p className="empty">No public records were found for this name in the sources we checked.</p>
        ) : (
          CATEGORY_ORDER.map((cat) => (
            <FindingsGroup key={cat} category={cat} items={report.findings.filter((f) => f.category === cat)} />
          ))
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
        landlord is safe. Rules quoted here apply to England unless stated.
      </p>
    </article>
  );
}
