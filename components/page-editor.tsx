"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent } from "react";
import { Brush, Eraser, ImagePlus, LoaderCircle, MessageCircle, Redo2, Save, Undo2 } from "lucide-react";
import { saveArtworkPath, savePageText } from "@/app/actions";
import { createClient } from "@/lib/supabase/browser";
import { useStudioArtworkStatus } from "@/components/studio-save-status";
import { CanvasWorkspace } from "@/components/studio/canvas-workspace";

type Props = {
  pageId: string;
  projectId: string;
  userId: string;
  displayName: string;
  initialScript: string;
  initialDialogue: string;
  imageUrl: string | null;
  canEditScript: boolean;
  canEditCanvas: boolean;
};

function drawSpeechBubble(context: CanvasRenderingContext2D, text: string, x: number, y: number) {
  const width = 270;
  const padding = 15;
  context.font = "18px Arial, sans-serif";
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > width - padding * 2) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  const height = Math.max(64, lines.length * 26 + padding * 2);
  const left = Math.min(Math.max(12, x), 760 - width - 12);
  const top = Math.min(Math.max(12, y), 1040 - height - 24);

  context.fillStyle = "#fff";
  context.strokeStyle = "#292a2e";
  context.lineWidth = 3;
  context.fillRect(left, top, width, height);
  context.strokeRect(left, top, width, height);
  context.beginPath();
  context.moveTo(left + 32, top + height);
  context.lineTo(left + 18, top + height + 18);
  context.lineTo(left + 64, top + height);
  context.closePath();
  context.fill();
  context.stroke();
  context.fillStyle = "#292a2e";
  lines.forEach((value, index) => context.fillText(value, left + padding, top + padding + 18 + index * 26));
}

export function PageEditor({ pageId, projectId, userId, displayName, initialScript, initialDialogue, imageUrl, canEditScript, canEditCanvas }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const points = useRef<{ x: number; y: number } | null>(null);
  const activePointerId = useRef<number | null>(null);
  const activeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const history = useRef<string[]>([]);
  const historyIndex = useRef(-1);
  const [historyState, setHistoryState] = useState({ index: -1, length: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tool, setTool] = useState<"brush" | "eraser">("brush");
  const [color, setColor] = useState("#252525");
  const [size, setSize] = useState(4);
  const [script, setScript] = useState(initialScript);
  const [dialogue, setDialogue] = useState(initialDialogue);
  const [textStatus, setTextStatus] = useState("All changes saved");
  const [artStatus, setArtStatus] = useState("Canvas ready");
  const [artBusy, setArtBusy] = useState(false);
  const [layeredWorkspaceOpen, setLayeredWorkspaceOpen] = useState(false);
  const { setArtworkDirty } = useStudioArtworkStatus();
  const markArtworkDirty = useCallback(() => {
    setArtworkDirty(true);
    setArtStatus("Unsaved artwork");
  }, [setArtworkDirty]);

  const saveSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    history.current = history.current.slice(0, historyIndex.current + 1);
    history.current.push(canvas.toDataURL("image/png"));
    historyIndex.current = history.current.length - 1;
    if (history.current.length > 20) {
      history.current.shift();
      historyIndex.current -= 1;
    }
    setHistoryState({ index: historyIndex.current, length: history.current.length });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (imageUrl) {
      const image = new Image();
      image.onload = () => {
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        saveSnapshot();
      };
      image.src = imageUrl;
    } else saveSnapshot();
  }, [imageUrl, saveSnapshot]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => () => {
    const canvas = activeCanvasRef.current;
    const pointerId = activePointerId.current;
    if (canvas && pointerId !== null && canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
    activePointerId.current = null;
    activeCanvasRef.current = null;
    drawing.current = false;
  }, []);

  const position = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (event.currentTarget.width / rect.width),
      y: (event.clientY - rect.top) * (event.currentTarget.height / rect.height),
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.setPointerCapture(event.pointerId);
    activePointerId.current = event.pointerId;
    activeCanvasRef.current = canvas;
    drawing.current = true;
    points.current = position(event);
    context.beginPath();
    context.moveTo(points.current.x, points.current.y);
    context.lineWidth = size;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = tool === "eraser" ? "#ffffff" : color;
    context.lineTo(points.current.x + 0.1, points.current.y + 0.1);
    context.stroke();
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!drawing.current || !canvas || !context) return;
    const point = position(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  };

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    activePointerId.current = null;
    activeCanvasRef.current = null;
    if (drawing.current) {
      drawing.current = false;
      points.current = null;
      saveSnapshot();
      setArtworkDirty(true);
      setArtStatus("Unsaved artwork");
    }
  };

  const travelHistory = (direction: -1 | 1) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const next = historyIndex.current + direction;
    if (!canvas || !context || next < 0 || next >= history.current.length) return;
    historyIndex.current = next;
    setHistoryState({ index: historyIndex.current, length: history.current.length });
    const image = new Image();
    image.onload = () => context.drawImage(image, 0, 0);
    image.src = history.current[next];
    setArtworkDirty(true);
    setArtStatus("Unsaved artwork");
  };

  const addImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!file || !canvas || !context) return;
    if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
      setArtStatus("Choose an image under 8 MB");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        saveSnapshot();
        setArtworkDirty(true);
        setArtStatus("Unsaved artwork");
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const saveArtwork = async () => {
    const canvas = canvasRef.current;
    if (!canvas || artBusy) return;
    setArtBusy(true);
    setArtStatus("Saving artwork…");
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) {
        setArtStatus("Could not export canvas");
        return;
      }
      const supabase = createClient();
      const path = `${userId}/${projectId}/${pageId}.png`;
      const { error } = await supabase.storage.from("artwork").upload(path, blob, { upsert: true, contentType: "image/png" });
      if (error) throw error;
      const result = await saveArtworkPath(pageId, path);
      if (result.error) throw new Error(result.error);
      setArtworkDirty(false);
      setArtStatus("Artwork saved");
    } catch (error) {
      setArtStatus(error instanceof Error ? error.message : "Unable to save artwork");
    } finally {
      setArtBusy(false);
    }
  };

  const saveLayeredArtwork = async (blob: Blob) => {
    setArtBusy(true);
    setArtStatus("Saving artwork…");
    try {
      const supabase = createClient();
      const path = `${userId}/${projectId}/${pageId}.png`;
      const { error } = await supabase.storage.from("artwork").upload(path, blob, { upsert: true, contentType: "image/png" });
      if (error) throw error;
      const result = await saveArtworkPath(pageId, path);
      if (result.error) throw new Error(result.error);
      setArtworkDirty(false);
      setArtStatus("Artwork saved");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save artwork";
      setArtStatus(message);
      throw new Error(message);
    } finally {
      setArtBusy(false);
    }
  };

  const saveText = useCallback(async (nextScript: string, nextDialogue: string) => {
    setTextStatus("Saving…");
    try {
      const result = await savePageText(pageId, nextScript, nextDialogue);
      setTextStatus(result.error ?? "All changes saved");
    } catch {
      setTextStatus("Unable to save. Check your connection and try again.");
    }
  }, [pageId]);

  const changeText = (type: "script" | "dialogue", value: string) => {
    if (type === "script") setScript(value);
    else setDialogue(value);
    setTextStatus("Unsaved changes");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void saveText(type === "script" ? value : script, type === "dialogue" ? value : dialogue);
    }, 850);
  };

  const flushText = () => {
    if (timer.current) clearTimeout(timer.current);
    void saveText(script, dialogue);
  };

  const placeDialogue = (text: string, point = { x: 220, y: 240 }) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !text.trim()) return;
    drawSpeechBubble(context, text, point.x, point.y);
    saveSnapshot();
    setArtworkDirty(true);
    setArtStatus("Unsaved artwork");
  };

  const handleDialogueDrop = (event: DragEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (event.currentTarget.width / rect.width);
    const y = (event.clientY - rect.top) * (event.currentTarget.height / rect.height);
    placeDialogue(event.dataTransfer.getData("text/plain"), { x, y });
  };

  const dialogueLines = dialogue.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 20);

  return (
    <div className={`editor-layout${canEditScript ? "" : " canvas-only"}`}>
      <section className="canvas-column" aria-label="Drawing workspace">
        <div className="canvas-toolbar">
          <div className="tool-group">
            <button type="button" className={`tool-button ${tool === "brush" ? "selected" : ""}`} onClick={() => setTool("brush")} disabled={!canEditCanvas} aria-label="Brush" title="Brush"><Brush size={17} /></button>
            <button type="button" className={`tool-button ${tool === "eraser" ? "selected" : ""}`} onClick={() => setTool("eraser")} disabled={!canEditCanvas} aria-label="Eraser" title="Eraser"><Eraser size={17} /></button>
            <span className="toolbar-divider" />
            <button type="button" className="tool-button" onClick={() => travelHistory(-1)} disabled={!canEditCanvas || historyState.index <= 0} aria-label="Undo" title="Undo"><Undo2 size={17} /></button>
            <button type="button" className="tool-button" onClick={() => travelHistory(1)} disabled={!canEditCanvas || historyState.index >= historyState.length - 1} aria-label="Redo" title="Redo"><Redo2 size={17} /></button>
            <span className="toolbar-divider" />
            <label className={`color-control${canEditCanvas ? "" : " disabled"}`} title="Brush color"><input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Brush color" disabled={!canEditCanvas} /></label>
            <input aria-label="Brush size" className="size-control" type="range" min="1" max="28" value={size} onChange={(event) => setSize(Number(event.target.value))} disabled={!canEditCanvas} />
            <button type="button" className="button button-quiet button-small" onClick={() => setLayeredWorkspaceOpen(true)}>Layers &amp; panels</button>
          </div>
          <div className="tool-group">
            <label className={`tool-button upload-tool${canEditCanvas ? "" : " disabled"}`} title="Import image">
              <ImagePlus size={17} /><input type="file" accept="image/*" onChange={addImage} aria-label="Import image" disabled={!canEditCanvas} />
            </label>
            <span className="save-label">{artStatus}</span>
            {canEditCanvas
              ? <button type="button" className={`button button-small ${artStatus === "Artwork saved" && !artBusy ? "button-quiet editor-saved-button" : "button-accent"}`} onClick={saveArtwork} disabled={artBusy || artStatus === "Artwork saved"} aria-busy={artBusy}>
                  {artBusy ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />} {artBusy ? "Saving…" : artStatus === "Artwork saved" ? "Saved" : "Save art"}
                </button>
              : <span className="editor-readonly-label">View only</span>}
          </div>
        </div>
        <div className="canvas-stage">
          <canvas
            ref={canvasRef}
            className="drawing-canvas"
            width={760}
            height={1040}
            aria-label={canEditCanvas ? "Drawing canvas" : "Drawing canvas, view only"}
            onPointerDown={canEditCanvas ? onPointerDown : undefined}
            onPointerMove={canEditCanvas ? onPointerMove : undefined}
            onPointerUp={canEditCanvas ? onPointerUp : undefined}
            onPointerCancel={canEditCanvas ? onPointerUp : undefined}
            onPointerLeave={canEditCanvas ? onPointerUp : undefined}
            onDragOver={canEditCanvas ? (event) => event.preventDefault() : undefined}
            onDrop={canEditCanvas ? handleDialogueDrop : undefined}
          />
        </div>
      </section>
      {layeredWorkspaceOpen && <CanvasWorkspace
        pageId={pageId}
        projectId={projectId}
        userId={userId}
        displayName={displayName}
        initialImageUrl={imageUrl}
        dialogueText={dialogue}
        editable={canEditCanvas}
        onDirty={markArtworkDirty}
        onSaveArtwork={saveLayeredArtwork}
        onClose={() => setLayeredWorkspaceOpen(false)}
      />}
      {canEditScript && <aside className="writing-panel">
        <div className="writing-panel-head">
          <span className="eyebrow">Page workspace</span>
          <h2>Words &amp; panels</h2>
          <p>Sketch out the moment, then find the words for it.</p>
        </div>
        <label className="field editor-field">
          <span>Scene notes <i>Private draft</i></span>
          <textarea value={script} onChange={(event) => changeText("script", event.target.value)} onBlur={flushText} maxLength={20000} placeholder="Describe the scene, action, camera angle, or mood…" />
        </label>
        <label className="field editor-field dialogue-field">
          <span>Dialogue &amp; captions</span>
          <textarea value={dialogue} onChange={(event) => changeText("dialogue", event.target.value)} onBlur={flushText} maxLength={12000} placeholder={"MIRA: We can't go back now.\n\n[The rain begins to fall.]"}/>
        </label>
        {canEditCanvas && <div className="editor-dialogue-linker">
          <strong>Script to canvas</strong>
          <p>Drag a dialogue line onto the canvas to place it in a speech bubble.</p>
          <div className="editor-dialogue-lines">
            {dialogueLines.map((line, index) => (
              <button
                type="button"
                key={`${index}-${line}`}
                draggable
                onDragStart={(event) => event.dataTransfer.setData("text/plain", line)}
                onClick={() => placeDialogue(line)}
                aria-label={`Add speech bubble: ${line}`}
              >
                <MessageCircle size={13} aria-hidden="true" />{line}
              </button>
            ))}
          </div>
        </div>}
        <div className="editor-save-status"><span className={`status-dot ${textStatus === "All changes saved" ? "status-dot-green" : ""}`} />{textStatus}</div>
        <div className="editor-tip"><strong>Creator tip</strong><p>Keep dialogue concise. Let the artwork carry the emotion between panels.</p></div>
      </aside>}
    </div>
  );
}
