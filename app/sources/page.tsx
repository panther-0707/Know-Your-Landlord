import type { Metadata } from "next";
import { REGISTRY } from "@/lib/registry";

export const metadata: Metadata = { title: "Sources · Know Your Landlord" };

const ACCESS_LABEL: Record<string, string> = {
  api: "API",
  bulk: "Bulk download",
  search_form: "Search page",
  documents: "Documents",
  foi: "FOI",
  web_research: "Web research",
  paid: "Paid",
};

/** Read-only view of the source registry: the first page of the planned admin app. */
export default function SourcesPage() {
  const live = REGISTRY.sources.filter((s) => s.enabled && s.connector).length;
  return (
    <main style={{ maxWidth: 1000 }}>
      <a href="/" className="back">
        ← Back to the checker
      </a>
      <header className="hero">
        <p className="eyebrow">Source registry · {REGISTRY.city}</p>
        <h1>Where our facts come from</h1>
        <p className="tagline">
          {live} live sources, {REGISTRY.sources.length - live} documented for later. Adding a source means adding an
          entry to <code>sources/london.json</code>.
        </p>
      </header>

      <div className="card" style={{ padding: "8px 16px", overflowX: "auto" }}>
        <table className="sources-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Access</th>
              <th>Covers</th>
              <th>Joins on</th>
              <th>Terms risk</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {REGISTRY.sources.map((s) => (
              <tr key={s.id}>
                <td>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.name}
                  </a>
                  {s.notes && <div className="notes">{s.notes}</div>}
                </td>
                <td>{ACCESS_LABEL[s.access] ?? s.access}</td>
                <td>{s.coverage ?? "UK"}</td>
                <td>{s.join_keys.join(", ")}</td>
                <td>
                  <span className={`pill ${s.terms_risk}`}>{s.terms_risk}</span>
                </td>
                <td>
                  {s.enabled && s.connector ? (
                    <span className="pill on">live</span>
                  ) : s.terms_risk === "high" ? (
                    <span className="pill high">blocked</span>
                  ) : (
                    <span className="pill">{s.status === "known_unverified" ? "planned" : "off"}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
