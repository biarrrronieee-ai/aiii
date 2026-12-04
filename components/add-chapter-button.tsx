"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { addChapter } from "@/app/actions";
import { useRouter } from "next/navigation";
import { notifyPwaSnackbar } from "@/lib/pwa-notifications";

export function AddChapterButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    let navigating = false;
    try {
      const result = await addChapter(projectId, crypto.randomUUID(), crypto.randomUUID());
      if (result.error) {
        setError(result.error);
        return;
      }
      router.push(`/studio/${projectId}?page=${result.pageId}`);
      navigating = true;
      notifyPwaSnackbar("Chapter added");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to add a chapter. Please try again.");
    } finally {
      if (!navigating) setBusy(false);
    }
  };
  return <div className="add-chapter-control"><button className="button button-quiet button-small" type="button" onClick={add} disabled={busy}><Plus size={14} /> {busy ? "Creating…" : "Add chapter"}</button>{error && <small className="inline-error">{error}</small>}</div>;
}
