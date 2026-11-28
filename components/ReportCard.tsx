import type { Report } from "@/lib/schema";

const VERDICT_LABEL = {
  green: "No concerns found",
  amber: "Some concerns",
  red: "Records found",
  unverified: "Unverified",
} as const;

export function ReportCard({ report }: { report: Report }) {
  return (
    <div className="card">
      <h2>{report.subject}</h2>
      <span className={`verdict ${report.verdict}`}>{VERDICT_LABEL[report.verdict]}</span>
      <p>{report.summary}</p>

      {report.isSample && (
        <div className="banner">
          Demo mode: these findings are sample data, not real information about this landlord.
        </div>
      )}

      {report.findings.length > 0 && (
        <ul className="findings">
          {report.findings.map((f, i) => (
            <li key={i}>
              <div className="category">{f.category}</div>
              <div>{f.claim}</div>
              <div className="source">
                Source:{" "}
                <a href={f.sourceUrl} target="_blank" rel="noreferrer">
                  {f.sourceName ?? f.sourceUrl}
                </a>
                {f.date ? ` (${f.date})` : ""}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="disclaimer">
        This report summarises public sources and is not legal advice. Absence of records does
        not prove a landlord is safe.
      </p>
    </div>
  );
}
