"use client";

import { useState, useTransition } from "react";
import { Bookmark } from "lucide-react";
import { setProjectBookmark } from "@/app/actions";

export function BookmarkButton({ projectId, initialSaved }: { projectId: string; initialSaved: boolean }) {
  const [saved, setSaved] = useState(initialSaved);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function toggle() {
    setError("");
    startTransition(async () => {
      const result = await setProjectBookmark(projectId, !saved);
      if (result.error) {
        setError(result.error);
        return;
      }
      setSaved(Boolean(result.saved));
    });
  }

  return (
    <div className="reader-bookmark-control">
      <button type="button" className={`button ${saved ? "button-accent" : "button-quiet"}`} onClick={toggle} disabled={pending}>
        <Bookmark size={15} fill={saved ? "currentColor" : "none"} />
        {pending ? "Saving…" : saved ? "Saved to library" : "Save series"}
      </button>
      {error && <span className="inline-error" role="alert">{error}</span>}
    </div>
  );
}
