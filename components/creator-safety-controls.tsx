"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Ban, Flag, LoaderCircle, ShieldCheck } from "lucide-react";
import { blockCreator, submitContentReport } from "@/app/actions";

type Props = {
  creatorId: string;
  targetType: "creator" | "project";
  targetId: string;
  initiallyBlocked?: boolean;
};

export function CreatorSafetyControls({ creatorId, targetType, targetId, initiallyBlocked = false }: Props) {
  const router = useRouter();
  const [blocked, setBlocked] = useState(initiallyBlocked);
  const [reason, setReason] = useState("spam");
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function toggleBlock() {
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await blockCreator(creatorId, !blocked);
      if (result.error) {
        setError(result.error);
        return;
      }
      setBlocked(Boolean(result.blocked));
      setMessage(result.blocked ? "Creator blocked." : "Creator unblocked.");
      if (result.blocked && targetType === "project") router.push("/feed");
      else router.refresh();
    });
  }

  function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await submitContentReport(targetType, targetId, reason, details);
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage("Report sent to the moderation team.");
      setDetails("");
    });
  }

  return (
    <div className="safety-controls">
      <button type="button" className="button button-quiet button-small" disabled={pending} aria-busy={pending} onClick={toggleBlock}>
        {pending && <LoaderCircle className="spin" size={14} />}
        {!pending && (blocked ? <ShieldCheck size={14} aria-hidden="true" /> : <Ban size={14} aria-hidden="true" />)}
        {pending ? "Updating…" : blocked ? "Unblock creator" : "Block creator"}
      </button>
      <details className="report-menu">
        <summary>Report</summary>
        <form onSubmit={report} className="report-form">
          <label className="field">
            <span>Reason</span>
            <select value={reason} onChange={(event) => setReason(event.target.value)}>
              <option value="spam">Spam</option>
              <option value="harassment">Harassment</option>
              <option value="copyright">Copyright concern</option>
              <option value="inappropriate">Inappropriate content</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="field">
            <span>Details (optional)</span>
            <textarea maxLength={1000} value={details} onChange={(event) => setDetails(event.target.value)} />
          </label>
          <button type="submit" className="button button-dark button-small" disabled={pending} aria-busy={pending}>{pending ? <LoaderCircle className="spin" size={14} /> : <Flag size={14} aria-hidden="true" />}{pending ? "Sending…" : "Send report"}</button>
        </form>
      </details>
      {(error || message) && <span className={error ? "inline-error" : "safety-message"} role={error ? "alert" : "status"}>{error || message}</span>}
    </div>
  );
}
