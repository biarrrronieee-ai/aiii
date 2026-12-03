"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";
import { createChapterProcessAsset, deleteChapterProcessAsset } from "@/app/actions";

type ProcessAsset = { id: string; imageUrl: string; caption: string };

export function ProcessAssetManager({ projectId, chapterId, ownerId }: { projectId: string; chapterId: string; ownerId: string }) {
  const [assets, setAssets] = useState<ProcessAsset[]>([]);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: listError } = await supabase.from("chapter_process_assets")
        .select("id,image_path,caption")
        .eq("chapter_id", chapterId)
        .order("created_at", { ascending: true });
      if (listError) {
        setError("Unable to load process images.");
        return;
      }
      const signedAssets: ProcessAsset[] = [];
      for (const asset of data ?? []) {
        const { data: signed, error: signedError } = await supabase.storage.from("artwork").createSignedUrl(asset.image_path, 3600);
        if (signedError) {
          setError("Unable to open a process image.");
          return;
        }
        signedAssets.push({ id: asset.id, caption: asset.caption, imageUrl: signed.signedUrl });
      }
      setAssets(signedAssets);
      setError("");
    } catch {
      setError("Unable to load process images.");
    } finally {
      setLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setError("Choose a PNG, JPEG, or WebP image under 8 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const imagePath = `${ownerId}/${projectId}/process/${crypto.randomUUID()}`;
      const { error: uploadError } = await supabase.storage.from("artwork").upload(imagePath, file, {
        contentType: file.type,
        upsert: false,
      });
      if (uploadError) {
        setError("Unable to upload this image. Please try again.");
        return;
      }
      const result = await createChapterProcessAsset(projectId, chapterId, imagePath, caption.trim());
      if (result.error) {
        const { error: cleanupError } = await supabase.storage.from("artwork").remove([imagePath]);
        setError(cleanupError
          ? `${result.error} The uploaded file could not be cleaned up; contact support.`
          : result.error);
        return;
      }
      setCaption("");
      await loadAssets();
    } catch {
      setError("Unable to upload this image. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(assetId: string) {
    setBusy(true);
    setError("");
    try {
      const result = await deleteChapterProcessAsset(assetId);
      if (result.error) {
        setError(result.error);
        return;
      }
      const supabase = createClient();
      const { error: storageError } = await supabase.storage.from("artwork").remove([result.imagePath]);
      await loadAssets();
      if (storageError) setError("The process image was detached, but its file could not be removed.");
    } catch {
      setError("Unable to remove this process image.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="process-assets-panel" aria-labelledby="process-assets-heading">
      <div className="process-assets-heading"><span><ImagePlus size={16} /></span><div><h2 id="process-assets-heading">Behind the chapter</h2><p>Share rough storyboards or character sheets with readers when this chapter is public.</p></div></div>
      <form className="process-assets-form">
        <label className="field"><span>Caption <i aria-live="polite">{caption.length} / 180</i></span><input value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={180} placeholder="Early character sketch" disabled={busy} /></label>
        <label className={`button button-quiet process-upload ${busy ? "disabled" : ""}`}>
          {busy ? <Loader2 className="spin" size={14} /> : <ImagePlus size={14} />} Add process image
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void upload(event)} disabled={busy} aria-label="Upload a storyboard or character sheet" />
        </label>
      </form>
      {loading ? <p className="process-assets-empty">Loading process images…</p> : assets.length ? (
        <div className="process-assets-grid">
          {assets.map((asset) => (
            <figure key={asset.id}>
              <Image src={asset.imageUrl} alt={asset.caption || "Creator process artwork"} width={280} height={200} unoptimized />
              <figcaption>{asset.caption || "Process artwork"}<button type="button" onClick={() => void remove(asset.id)} disabled={busy} aria-label={`Remove ${asset.caption || "process image"}`}><Trash2 size={13} /></button></figcaption>
            </figure>
          ))}
        </div>
      ) : <p className="process-assets-empty">No process images added yet.</p>}
      {error && <p className="process-assets-error" role="alert">{error}</p>}
    </section>
  );
}
