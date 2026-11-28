import type { SourceName } from "@/lib/schema";

export type ProgressItem = {
  source: SourceName;
  status: "started" | "done" | "error";
  message: string;
};

export function ProgressFeed({ items }: { items: ProgressItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="card">
      <h2>Checking sources</h2>
      <ul className="progress">
        {items.map((item) => (
          <li key={item.source} className={item.status === "started" ? "" : item.status}>
            {item.status === "done" ? "✓ " : item.status === "error" ? "✕ " : "… "}
            {item.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
