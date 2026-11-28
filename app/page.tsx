"use client";

import { useEffect, useRef, useState } from "react";
import type { ProgressEvent, Report } from "@/lib/schema";
import { CheckForm } from "@/components/CheckForm";
import { ProgressFeed, type ProgressItem } from "@/components/ProgressFeed";
import { ReportCard } from "@/components/ReportCard";

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (report) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [report]);

  useEffect(() => () => sourceRef.current?.close(), []);

  function start(params: URLSearchParams) {
    sourceRef.current?.close();
    setError(null);
    setReport(null);
    setProgress([]);
    setLoading(true);

    const es = new EventSource(`/api/check?${params.toString()}`);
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
      <header className="hero">
        <p className="eyebrow">Before you pay a deposit</p>
        <h1>Know Your Landlord</h1>
        <p className="tagline">
          Check a landlord or letting agent against public records, with a source on every claim.
        </p>
      </header>

      <div className="card">
        <CheckForm loading={loading} onSubmit={start} />
      </div>

      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}

      <div ref={resultsRef}>
        {loading && <ProgressFeed items={progress} />}
        {report && <ReportCard report={report} />}
      </div>
    </main>
  );
}
