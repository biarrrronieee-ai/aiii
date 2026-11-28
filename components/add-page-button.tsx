"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { addPage } from "@/app/actions";
import { useRouter } from "next/navigation";

export function AddPageButton({ chapterId, projectId }: { chapterId: string; projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async () => {
    setBusy(true);
    setError("");
    const result = await addPage(chapterId, projectId);
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push(`/studio/${projectId}?page=${result.pageId}`);
  };
  return <div className="add-page-control"><button type="button" className="button button-quiet button-small" disabled={busy} onClick={add}><Plus size={13} /> {busy ? "Adding…" : "Add page"}</button>{error && <small className="inline-error">{error}</small>}</div>;
}
