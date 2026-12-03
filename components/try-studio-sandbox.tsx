"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowDownRight, ArrowRight, BookOpen, Brush, Download, Globe2, LayoutPanelTop, LogIn, Redo2, RotateCcw, Save, Type, Undo2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";

type DemoTab = "script" | "panels" | "reader";
type PanelLayout = "single" | "two" | "three";
type SpeechBubble = { id: string; text: string; x: number; y: number };
type CanvasSnapshot = { image: string; bubbles: SpeechBubble[] };

const starterScript = "MIRA: We can't go back now.\nAction: Rain gathers along the rooftops.\nJUNO: Then we keep moving.";
const canvasWidth = 760;
const canvasHeight = 1040;

function drawPanelLayout(context: CanvasRenderingContext2D, layout: PanelLayout) {
  context.fillStyle = "#fffdf9";
  context.fillRect(0, 0, canvasWidth, canvasHeight);
  context.strokeStyle = "#292a2e";
  context.lineWidth = 8;
  const margin = 30;
  const gap = 18;
  const innerWidth = canvasWidth - margin * 2;
  const innerHeight = canvasHeight - margin * 2;
  context.strokeRect(margin, margin, innerWidth, innerHeight);

  if (layout === "two") {
    context.beginPath();
    context.moveTo(canvasWidth / 2, margin);
    context.lineTo(canvasWidth / 2, canvasHeight - margin);
    context.stroke();
  }
  if (layout === "three") {
    const splitY = Math.round(canvasHeight * 0.58);
    context.beginPath();
    context.moveTo(margin, splitY);
    context.lineTo(canvasWidth - margin, splitY);
    context.moveTo(canvasWidth / 2, splitY);
    context.lineTo(canvasWidth / 2, canvasHeight - margin);
    context.stroke();
  }
  context.lineWidth = 2;
  context.strokeStyle = "#d8d1c7";
  context.strokeRect(margin + gap, margin + gap, innerWidth - gap * 2, innerHeight - gap * 2);
}

function drawSpeechBubble(context: CanvasRenderingContext2D, text: string, point: { x: number; y: number }) {
  const padding = 14;
  const bubbleWidth = 238;
  context.font = "18px Arial, sans-serif";
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width > bubbleWidth - padding * 2 && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);

  const height = Math.max(62, lines.length * 25 + padding * 2);
  const x = Math.min(Math.max(12, point.x), canvasWidth - bubbleWidth - 12);
  const y = Math.min(Math.max(12, point.y), canvasHeight - height - 12);
  context.fillStyle = "#fff";
  context.strokeStyle = "#292a2e";
  context.lineWidth = 3;
  context.fillRect(x, y, bubbleWidth, height);
  context.strokeRect(x, y, bubbleWidth, height);
  context.beginPath();
  context.moveTo(x + 27, y + height);
  context.lineTo(x + 14, y + height + 18);
  context.lineTo(x + 58, y + height);
  context.closePath();
  context.fill();
  context.stroke();
  context.fillStyle = "#292a2e";
  lines.forEach((value, index) => context.fillText(value, x + padding, y + padding + 18 + index * 25));
}

export function TryStudioSandbox({ compact = false }: { compact?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const canvasReadyRef = useRef(false);
  const historyRef = useRef<{ past: CanvasSnapshot[]; future: CanvasSnapshot[] }>({ past: [], future: [] });
  const [tab, setTab] = useState<DemoTab>("script");
  const [layout, setLayout] = useState<PanelLayout>("three");
  const [script, setScript] = useState(starterScript);
  const [previewImage, setPreviewImage] = useState("");
  const [canvasData, setCanvasData] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<SpeechBubble[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [authIntent, setAuthIntent] = useState<"save" | "publish" | null>(null);
  const [storageError, setStorageError] = useState("");
  const movingBubbleRef = useRef<{ id: string; x: number; y: number; clientX: number; clientY: number } | null>(null);

  useEffect(() => {
    try {
      const savedDraft = window.localStorage.getItem("studio-sandbox-draft");
      if (savedDraft) {
        const draft = JSON.parse(savedDraft) as { script?: unknown; layout?: unknown; canvas?: unknown; bubbles?: unknown };
        if (typeof draft.script === "string") setScript(draft.script);
        if (draft.layout === "single" || draft.layout === "two" || draft.layout === "three") setLayout(draft.layout);
        if (typeof draft.canvas === "string") setCanvasData(draft.canvas);
        if (Array.isArray(draft.bubbles) && draft.bubbles.every((bubble) =>
          bubble && typeof bubble === "object"
          && typeof bubble.id === "string" && typeof bubble.text === "string"
          && typeof bubble.x === "number" && typeof bubble.y === "number"
        )) setBubbles(draft.bubbles as SpeechBubble[]);
      } else {
        const savedScript = window.localStorage.getItem("studio-sandbox-script");
        if (savedScript) setScript(savedScript);
      }
    } catch {
      setStorageError("Your saved browser draft could not be read. You can continue editing this session.");
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem("studio-sandbox-draft", JSON.stringify({ script, layout, canvas: canvasData, bubbles }));
      setStorageError("");
    } catch {
      setStorageError("This browser could not save the latest changes. Check available local storage.");
    }
  }, [script, layout, canvasData, bubbles, hydrated]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !hydrated) return;
    if (canvasReadyRef.current) return;
    if (canvasData) {
      const image = new window.Image();
      image.onload = () => {
        context.clearRect(0, 0, canvasWidth, canvasHeight);
        context.drawImage(image, 0, 0);
        canvasReadyRef.current = true;
        const composite = composePreview(canvas, bubbles);
        setPreviewImage(composite);
      };
      image.onerror = () => {
        drawPanelLayout(context, layout);
        canvasReadyRef.current = true;
        setStorageError("The saved canvas could not be restored. A fresh page is ready.");
        setPreviewImage(composePreview(canvas, bubbles));
        setCanvasData(canvas.toDataURL("image/png"));
      };
      image.src = canvasData;
    } else {
      drawPanelLayout(context, layout);
      canvasReadyRef.current = true;
      setPreviewImage(composePreview(canvas, bubbles));
    }
  }, [hydrated, canvasData, layout, bubbles]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvasReadyRef.current) return;
    setPreviewImage(composePreview(canvas, bubbles));
    setCanvasData(canvas.toDataURL("image/png"));
  }, [bubbles]);

  function pointFromEvent(event: PointerEvent<HTMLCanvasElement> | DragEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function refreshPreview() {
    const canvas = canvasRef.current;
    if (canvas) {
      setPreviewImage(composePreview(canvas, bubbles));
      setCanvasData(canvas.toDataURL("image/png"));
    }
  }

  function rememberCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    historyRef.current.past.push({ image: canvas.toDataURL("image/png"), bubbles: bubbles.map((bubble) => ({ ...bubble })) });
    if (historyRef.current.past.length > 30) historyRef.current.past.shift();
    historyRef.current.future = [];
    setCanUndo(historyRef.current.past.length > 0);
    setCanRedo(false);
  }

  function restoreCanvas(snapshot: CanvasSnapshot) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const image = new window.Image();
    image.onload = () => {
      context.clearRect(0, 0, canvasWidth, canvasHeight);
      context.drawImage(image, 0, 0);
      setBubbles(snapshot.bubbles);
      const composite = document.createElement("canvas");
      composite.width = canvasWidth;
      composite.height = canvasHeight;
      const compositeContext = composite.getContext("2d");
      if (compositeContext) {
        compositeContext.drawImage(canvas, 0, 0);
        snapshot.bubbles.forEach((bubble) => drawSpeechBubble(compositeContext, bubble.text, bubble));
        setPreviewImage(composite.toDataURL("image/png"));
      }
      setCanvasData(canvas.toDataURL("image/png"));
    };
    image.src = snapshot.image;
  }

  function undo() {
    const canvas = canvasRef.current;
    if (!canvas || !historyRef.current.past.length) return;
    historyRef.current.future.push({ image: canvas.toDataURL("image/png"), bubbles: bubbles.map((bubble) => ({ ...bubble })) });
    const previous = historyRef.current.past.pop();
    if (!previous) return;
    restoreCanvas(previous);
    setCanUndo(historyRef.current.past.length > 0);
    setCanRedo(true);
  }

  function redo() {
    const canvas = canvasRef.current;
    if (!canvas || !historyRef.current.future.length) return;
    historyRef.current.past.push({ image: canvas.toDataURL("image/png"), bubbles: bubbles.map((bubble) => ({ ...bubble })) });
    const next = historyRef.current.future.pop();
    if (!next) return;
    restoreCanvas(next);
    setCanUndo(true);
    setCanRedo(historyRef.current.future.length > 0);
  }

  function resetPage() {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    rememberCanvas();
    drawPanelLayout(context, layout);
    setBubbles([]);
    setPreviewImage(context.canvas.toDataURL("image/png"));
    setCanvasData(context.canvas.toDataURL("image/png"));
  }

  function startDrawing(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const point = pointFromEvent(event);
    rememberCanvas();
    drawingRef.current = true;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.strokeStyle = "#3f615c";
    context.lineWidth = 5;
    context.lineCap = "round";
    context.lineJoin = "round";
  }

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const point = pointFromEvent(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  }

  function finishDrawing() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    refreshPreview();
  }

  function placeBubble(text: string, point?: { x: number; y: number }) {
    if (!canvasRef.current || !text.trim()) return;
    rememberCanvas();
    setBubbles((current) => [...current, {
      id: crypto.randomUUID(),
      text,
      x: point?.x ?? 220 + (bubbles.length % 3) * 24,
      y: point?.y ?? 300 + (bubbles.length % 5) * 92,
    }]);
  }

  function startMovingBubble(event: PointerEvent<HTMLButtonElement>, bubble: SpeechBubble) {
    event.stopPropagation();
    rememberCanvas();
    event.currentTarget.setPointerCapture(event.pointerId);
    movingBubbleRef.current = { id: bubble.id, x: bubble.x, y: bubble.y, clientX: event.clientX, clientY: event.clientY };
  }

  function moveBubble(event: PointerEvent<HTMLButtonElement>) {
    const movement = movingBubbleRef.current;
    const canvas = canvasRef.current;
    if (!movement || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = (event.clientX - movement.clientX) * (canvasWidth / rect.width);
    const dy = (event.clientY - movement.clientY) * (canvasHeight / rect.height);
    setBubbles((current) => current.map((bubble) => bubble.id === movement.id
      ? { ...bubble, x: Math.min(Math.max(12, movement.x + dx), canvasWidth - 250), y: Math.min(Math.max(12, movement.y + dy), canvasHeight - 80) }
      : bubble));
  }

  function finishMovingBubble() {
    movingBubbleRef.current = null;
  }

  function changeLayout(nextLayout: PanelLayout) {
    if (nextLayout === layout) return;
    rememberCanvas();
    setLayout(nextLayout);
    const context = canvasRef.current?.getContext("2d");
    if (context) {
      drawPanelLayout(context, nextLayout);
      refreshPreview();
    }
  }

  function handleDrop(event: DragEvent<HTMLCanvasElement>) {
    event.preventDefault();
    placeBubble(event.dataTransfer.getData("text/plain"), pointFromEvent(event));
  }

  function handleDragStart(event: DragEvent<HTMLButtonElement>, text: string) {
    event.dataTransfer.setData("text/plain", text);
    event.dataTransfer.effectAllowed = "copy";
  }

  function exportPage() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = canvasWidth;
    exportCanvas.height = canvasHeight;
    const context = exportCanvas.getContext("2d");
    if (!context) return;
    context.drawImage(canvas, 0, 0);
    bubbles.forEach((bubble) => drawSpeechBubble(context, bubble.text, bubble));
    const link = document.createElement("a");
    link.download = "mangamanhwa-page.png";
    link.href = exportCanvas.toDataURL("image/png");
    link.click();
  }

  const scriptLines = script.split("\n").map((line) => line.trim()).filter(Boolean);

  return (
    <section className={`try-studio ${compact ? "try-studio-compact" : ""}`} aria-label="Interactive studio sandbox">
      <header className="try-studio-header">
        <div>
          <span className="try-studio-status"><i /> PRIVATE DEMO</span>
          {!compact && <h1>Try the studio</h1>}
        </div>
        {compact
          ? <Link className="try-studio-open" href="/try-studio">Open sandbox <ArrowRight size={14} /></Link>
          : <span className="try-studio-save">{storageError || "Saved privately in this browser"}</span>}
      </header>
      <div className="try-studio-toolbar" aria-label="Canvas tools">
        <div className="try-studio-zoom-controls">
          <button type="button" onClick={() => setZoom((value) => Math.max(50, value - 10))} aria-label="Zoom out"><ZoomOut size={14} /></button>
          <span>{zoom}%</span>
          <button type="button" onClick={() => setZoom((value) => Math.min(150, value + 10))} aria-label="Zoom in"><ZoomIn size={14} /></button>
        </div>
        <div className="try-studio-toolbar-actions">
          <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo"><Undo2 size={14} /></button>
          <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo"><Redo2 size={14} /></button>
          <button type="button" onClick={exportPage}><Download size={14} /><span>Export</span></button>
          <button type="button" className="try-studio-cloud-action" onClick={() => setAuthIntent("save")}><Save size={14} /><span>Save to Cloud</span></button>
          <button type="button" className="try-studio-publish-action" onClick={() => setAuthIntent("publish")}><Globe2 size={14} aria-hidden="true" />Publish Chapter</button>
        </div>
      </div>
      <nav className="try-studio-tabs" aria-label="Preview mode">
        <button type="button" className={tab === "script" ? "active" : ""} onClick={() => setTab("script")}><Type size={15} /><span>01. Script</span></button>
        <button type="button" className={tab === "panels" ? "active" : ""} onClick={() => setTab("panels")}><LayoutPanelTop size={15} /><span>02. Panel Layout</span></button>
        <button type="button" className={tab === "reader" ? "active" : ""} onClick={() => setTab("reader")}><BookOpen size={15} /><span>03. Reader Preview</span></button>
      </nav>
      <div className={`try-studio-workspace ${tab === "reader" ? "reader-mode" : ""}`}>
        <section className="try-studio-tools">
          {tab === "script" && (
            <>
              <div className="try-studio-tool-heading"><span className="eyebrow">01 / WRITE</span><strong>Scene script</strong><small>Drag a line onto the canvas to make a speech bubble.</small></div>
              <label className="visually-hidden" htmlFor={compact ? "sandbox-script-compact" : "sandbox-script"}>Script</label>
              <textarea id={compact ? "sandbox-script-compact" : "sandbox-script"} value={script} onChange={(event) => setScript(event.target.value)} maxLength={2000} spellCheck />
              <div className="try-studio-dialogue-list" aria-label="Drag a script line onto the page">
                {scriptLines.map((line, index) => (
                  <button type="button" key={`${index}-${line}`} draggable onDragStart={(event) => handleDragStart(event, line)} onClick={() => placeBubble(line)}>
                    <span>{line}</span><ArrowDownRight size={14} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </>
          )}
          {tab === "panels" && (
            <>
              <div className="try-studio-tool-heading"><span className="eyebrow">02 / COMPOSE</span><strong>Panel layout</strong><small>Choose a page rhythm, then draw or add dialogue.</small></div>
              <div className="try-studio-layouts" role="group" aria-label="Choose a panel layout">
                {([
                  ["single", "Single panel"],
                  ["two", "Split page"],
                  ["three", "Three panels"],
                ] as const).map(([value, label]) => (
                  <button type="button" key={value} className={layout === value ? "active" : ""} onClick={() => changeLayout(value)}>
                    <span className={`layout-icon layout-${value}`}><i /><i /><i /></span>{label}
                  </button>
                ))}
              </div>
              <div className="try-studio-draw-hint"><Brush size={15} /><span>Draw right on the page. Your sketch stays here.</span></div>
              <button type="button" className="try-studio-reset" onClick={resetPage}><RotateCcw size={13} /> Reset page layout</button>
            </>
          )}
          {tab === "reader" && (
            <>
              <div className="try-studio-tool-heading"><span className="eyebrow">03 / PREVIEW</span><strong>Reader view</strong><small>Check the page as a reader, before publishing.</small></div>
              <p className="try-studio-reader-note">See your page artwork and dialogue in a clean, vertical reading layout.</p>
              <button type="button" className="try-studio-reset" onClick={() => setTab("script")}><ArrowRight size={13} /> Continue editing</button>
            </>
          )}
        </section>
        <section className="try-studio-stage" aria-label={tab === "reader" ? "Vertical reader preview" : "Interactive page canvas"}>
          {tab === "reader" && (
            <div className="try-studio-reader">
              <div className="try-studio-reader-top"><span>THE ROOFTOP</span><span>CHAPTER 01</span></div>
              {previewImage && <Image src={previewImage} alt="Your sandbox page preview" width={380} height={520} unoptimized />}
              <div className="try-studio-reader-dialogue">{scriptLines.map((line, index) => <p key={`${index}-${line}`}>{line}</p>)}</div>
              <div className="try-studio-reader-bottom">END OF PREVIEW</div>
            </div>
          )}
          <div className="try-studio-canvas-pane" hidden={tab === "reader"}>
              <div className="try-studio-stage-toolbar"><span><i /> Page 01</span><span><Brush size={13} /> Drag or draw</span></div>
              <div className="try-studio-artboard" style={{ transform: `scale(${zoom / 100})` }}>
                <canvas
                  ref={canvasRef}
                  className="try-studio-canvas"
                  width={canvasWidth}
                  height={canvasHeight}
                  aria-label="Sandbox drawing canvas"
                  onPointerDown={startDrawing}
                  onPointerMove={draw}
                  onPointerUp={finishDrawing}
                  onPointerCancel={finishDrawing}
                  onPointerLeave={finishDrawing}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={handleDrop}
                />
                <div className="try-studio-bubbles" aria-label="Speech bubbles">
                  {bubbles.map((bubble) => (
                    <button
                      type="button"
                      className="try-studio-speech-bubble"
                      key={bubble.id}
                      style={{ left: `${(bubble.x / canvasWidth) * 100}%`, top: `${(bubble.y / canvasHeight) * 100}%` }}
                      onPointerDown={(event) => startMovingBubble(event, bubble)}
                      onPointerMove={moveBubble}
                      onPointerUp={finishMovingBubble}
                      onPointerCancel={finishMovingBubble}
                      aria-label={`Move speech bubble: ${bubble.text}`}
                    >{bubble.text}</button>
                  ))}
                </div>
              </div>
          </div>
        </section>
      </div>
      <footer className="try-studio-footer">
        <span>{storageError || "Saved locally — this browser only"}</span>
        <button type="button" onClick={() => setAuthIntent("save")}>Save to Cloud <ArrowRight size={13} /></button>
      </footer>
      {authIntent && (
        <div className="studio-auth-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthIntent(null); }}>
          <section className="studio-auth-modal" role="dialog" aria-modal="true" aria-labelledby="studio-auth-title">
            <button type="button" className="studio-auth-close" onClick={() => setAuthIntent(null)} aria-label="Close dialog"><X size={17} /></button>
            <span className="eyebrow">YOUR WORK STAYS PRIVATE</span>
            <h2 id="studio-auth-title">{authIntent === "save" ? "Save your story to the cloud." : "Create an account to publish."}</h2>
            <p>{authIntent === "save"
              ? "Sign in or create a free account to sync this project with your private workspace."
              : "Sign in or create a free account to review and publish your chapter when it’s ready."}</p>
            <div className="studio-auth-actions">
              <Link className="button button-quiet" href="/login"><LogIn size={15} aria-hidden="true" />Sign in</Link>
              <Link className="button button-dark" href="/signup">Create account <ArrowRight size={15} /></Link>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

function composePreview(canvas: HTMLCanvasElement, bubbles: SpeechBubble[]) {
  const composite = document.createElement("canvas");
  composite.width = canvasWidth;
  composite.height = canvasHeight;
  const context = composite.getContext("2d");
  if (!context) return canvas.toDataURL("image/png");
  context.drawImage(canvas, 0, 0);
  bubbles.forEach((bubble) => drawSpeechBubble(context, bubble.text, bubble));
  return composite.toDataURL("image/png");
}
