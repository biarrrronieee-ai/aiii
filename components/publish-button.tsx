"use client";

import { useState } from "react";
import { Globe2, Loader2 } from "lucide-react";
import { publishChapter } from "@/app/actions";

export function PublishButton({ chapterId, published }: { chapterId: string; published: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toggle = async () => {
    setBusy(true);
    setError("");
    const result = await publishChapter(chapterId, !published);
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    window.location.reload();
  };
  return <div className="publish-control">{error && <small className="inline-error">{error}</small>}<button type="button" className={`button ${published ? "button-quiet" : "button-accent"}`} disabled={busy} onClick={toggle}>{busy ? <Loader2 className="spin" size={15} /> : <Globe2 size={15} />}{published ? "Unpublish" : "Publish chapter"}</button></div>;
}
