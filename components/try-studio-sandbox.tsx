"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowDownRight, ArrowRight, BookOpen, Brush, LayoutPanelTop, RotateCcw, Type } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";

type DemoTab = "script" | "panels" | "reader";
type PanelLayout = "single" | "two" | "three";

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
  const [tab, setTab] = useState<DemoTab>("script");
  const [layout, setLayout] = useState<PanelLayout>("three");
  const [script, setScript] = useState(starterScript);
  const [previewImage, setPreviewImage] = useState("");

  useEffect(() => {
    const savedScript = window.localStorage.getItem("studio-sandbox-script");
    if (savedScript) setScript(savedScript);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("studio-sandbox-script", script);
  }, [script]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    drawPanelLayout(context, layout);
    setPreviewImage(canvas.toDataURL("image/png"));
  }, [layout]);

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
    if (canvas) setPreviewImage(canvas.toDataURL("image/png"));
  }

  function resetPage() {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    drawPanelLayout(context, layout);
    refreshPreview();
  }

  function startDrawing(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const point = pointFromEvent(event);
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
    const context = canvasRef.current?.getContext("2d");
    if (!context || !text.trim()) return;
    drawSpeechBubble(context, text, point ?? { x: 220, y: 300 });
    refreshPreview();
  }

  function handleDrop(event: DragEvent<HTMLCanvasElement>) {
    event.preventDefault();
    placeBubble(event.dataTransfer.getData("text/plain"), pointFromEvent(event));
  }

  function handleDragStart(event: DragEvent<HTMLButtonElement>, text: string) {
    event.dataTransfer.setData("text/plain", text);
    event.dataTransfer.effectAllowed = "copy";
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
          : <span className="try-studio-save">Nothing is published or shared</span>}
      </header>
      <nav className="try-studio-tabs" aria-label="Preview mode">
        <button type="button" className={tab === "script" ? "active" : ""} onClick={() => setTab("script")}><Type size={15} /> Script</button>
        <button type="button" className={tab === "panels" ? "active" : ""} onClick={() => setTab("panels")}><LayoutPanelTop size={15} /> Panel layout</button>
        <button type="button" className={tab === "reader" ? "active" : ""} onClick={() => setTab("reader")}><BookOpen size={15} /> Reader</button>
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
                  <button type="button" key={value} className={layout === value ? "active" : ""} onClick={() => setLayout(value)}>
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
          </div>
        </section>
      </div>
      <footer className="try-studio-footer"><span>Unsaved local demo · Demo lang sa browser mo</span><span><Link href="/signup">Create an account to save projects <ArrowRight size={13} /></Link></span></footer>
    </section>
  );
}
