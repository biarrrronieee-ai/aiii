"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus } from "lucide-react";
import { acceptProjectInvite } from "@/app/actions";

export function AcceptProjectInvite({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function accept() {
    setBusy(true);
    setError("");
    const result = await acceptProjectInvite(token);
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push(`/studio/${result.projectId}`);
    router.refresh();
  }

  return (
    <div className="accept-invite-panel">
      <span className="invite-page-icon"><UserPlus size={21} /></span>
      <span className="eyebrow">PROJECT COLLABORATION</span>
      <h1>You’re invited to create together.</h1>
      <p>Accept this one-time invite to open the project with the permission chosen by its owner.</p>
      <button type="button" className="button button-dark" onClick={() => void accept()} disabled={busy}>
        {busy ? <Loader2 className="spin" size={15} /> : <UserPlus size={15} />} Accept invite
      </button>
      {error && <p className="accept-invite-error" role="alert">{error}</p>}
    </div>
  );
}
