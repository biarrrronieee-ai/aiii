"use client";

import { useState } from "react";
import { Ban, LoaderCircle, RotateCcw } from "lucide-react";
import { adminSetSuspended } from "@/app/actions";

export function AdminUserRow({ userId, name, email, createdAt, suspended }: { userId: string; name: string; email: string; createdAt: string; suspended: boolean }) {
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState("");
  const toggle = async () => {
    setDisabled(true);
    setError("");
    const result = await adminSetSuspended(userId, !suspended);
    if (result.error) {
      setError(result.error);
      setDisabled(false);
      return;
    }
    window.location.reload();
  };
  return <tr><td><strong>{name}</strong><small>{email}</small></td><td>{new Date(createdAt).toLocaleDateString()}</td><td><span className={`status-pill ${suspended ? "status-suspended" : "status-live"}`}>{suspended ? "Suspended" : "Active"}</span></td><td><button type="button" className="table-action" onClick={toggle} disabled={disabled} aria-busy={disabled}>{disabled ? <LoaderCircle className="spin" size={12} /> : suspended ? <RotateCcw size={12} /> : <Ban size={12} />}{disabled ? "Saving…" : suspended ? "Reactivate" : "Suspend"}</button>{error && <small className="inline-error">{error}</small>}</td></tr>;
}
