"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { addChapter } from "@/app/actions";
import { useRouter } from "next/navigation";

export function AddChapterButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    const result = await addChapter(projectId);
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push(`/studio/${projectId}?page=${result.pageId}`);
  };
  return <div className="add-chapter-control"><button className="button button-quiet button-small" type="button" onClick={add} disabled={busy}><Plus size={14} /> {busy ? "Creating…" : "Add chapter"}</button>{error && <small className="inline-error">{error}</small>}</div>;
}
