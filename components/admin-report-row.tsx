"use client";

import { useState, useTransition } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { reviewContentReport } from "@/app/actions";

export function AdminReportRow({
  reportId,
  reporter,
  target,
  reason,
  details,
  createdAt,
}: {
  reportId: string;
  reporter: string;
  target: string;
  reason: string;
  details: string;
  createdAt: string;
}) {
  const [resolved, setResolved] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <article className={`moderation-report ${resolved ? "report-resolved" : ""}`}>
      <div><span className="eyebrow">{reason.replace(/_/g, " ")} · {target}</span><p>{details || "No additional details provided."}</p><small>Reported by {reporter} · {new Date(createdAt).toLocaleDateString()}</small></div>
      {resolved ? <span className="report-status">Resolved</span> : <button className="button button-quiet button-small" disabled={pending} aria-busy={pending} onClick={() => {
        setError("");
        startTransition(async () => {
          const result = await reviewContentReport(reportId);
          if (result.error) {
            setError(result.error);
            return;
          }
          setResolved(true);
        });
      }}>{pending ? <LoaderCircle className="spin" size={14} /> : <Check size={14} />}{pending ? "Saving…" : "Mark resolved"}{error && <small className="inline-error">{error}</small>}</button>}
    </article>
  );
}
