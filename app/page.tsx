"use client";

import { useRef, useState } from "react";
import type { ProgressEvent, Report } from "@/lib/schema";
import { ProgressFeed, type ProgressItem } from "@/components/ProgressFeed";
import { ReportCard } from "@/components/ReportCard";

export default function Home() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  function start(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      setError("Enter a landlord or agent name first.");
      return;
    }

    sourceRef.current?.close();
    setError(null);
    setReport(null);
    setProgress([]);
    setLoading(true);

    const es = new EventSource(`/api/check?q=${encodeURIComponent(q)}`);
    sourceRef.current = es;

    es.onmessage = (msg) => {
      const event = JSON.parse(msg.data) as ProgressEvent;
      if (event.type === "progress") {
        setProgress((prev) => [
          ...prev.filter((p) => p.source !== event.source),
          { source: event.source, status: event.status, message: event.message },
        ]);
      } else if (event.type === "report") {
        setReport(event.report);
        setLoading(false);
        es.close();
      } else if (event.type === "error") {
        setError(event.message);
        setLoading(false);
        es.close();
      }
    };

    es.onerror = () => {
      // The server closes the stream after the report, which also fires onerror.
      if (es.readyState === EventSource.CLOSED) return;
      setError("Connection lost. Please try again.");
      setLoading(false);
      es.close();
    };
  }

  return (
    <main>
      <h1>Know Your Landlord</h1>
      <p className="tagline">Research a landlord or letting agent before you pay a deposit.</p>

      <form onSubmit={start}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Landlord or letting agent name"
          aria-label="Landlord or letting agent name"
        />
        <button type="submit" disabled={loading}>
          {loading ? "Checking..." : "Check"}
        </button>
      </form>

      {error && <p style={{ color: "var(--red)" }}>{error}</p>}
      <ProgressFeed items={progress} />
      {report && <ReportCard report={report} />}
    </main>
  );
}
