"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { addPage } from "@/app/actions";
import { useRouter } from "next/navigation";
import { notifyPwaSnackbar } from "@/lib/pwa-notifications";

export function AddPageButton({ chapterId, projectId }: { chapterId: string; projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    let navigating = false;
    try {
      const result = await addPage(chapterId, projectId, crypto.randomUUID());
      if (result.error) {
        setError(result.error);
        return;
      }
      router.push(`/studio/${projectId}?page=${result.pageId}`);
      navigating = true;
      notifyPwaSnackbar("Page added");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to add a page. Please try again.");
    } finally {
      if (!navigating) setBusy(false);
    }
  };
  return <div className="add-page-control"><button type="button" className="button button-quiet button-small" disabled={busy} onClick={add}><Plus size={13} /> {busy ? "Adding…" : "Add page"}</button>{error && <small className="inline-error">{error}</small>}</div>;
}
