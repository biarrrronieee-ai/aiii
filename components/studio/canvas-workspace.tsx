"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent } from "react";
import { Brush, Camera, Download, Eraser, ImagePlus, Redo2, Scissors, Undo2, X } from "lucide-react";
import { appendCommand, type BlendMode, type BubbleCommand, type CanvasCommand, type ImageCommand, type Layer, type PanelRegion, type PanelSplitCommand, type StrokeCommand, type StrokePoint, type StudioDocument } from "@/lib/studio/model";
import { loadStudioAsset, loadStudioDocument, saveStudioAsset, saveStudioDocument } from "@/lib/studio/persistence";
import { createStudioStore } from "@/lib/studio/store";
import { LayerManager } from "./layer-manager";
import { ThreeViewport } from "./three-viewport";
import { useStore } from "zustand";

type Props = {
  pageId: string;
  initialImageUrl: string | null;
  dialogueText: string;
  editable: boolean;
  onDirty: () => void;
  onSaveArtwork: (blob: Blob) => Promise<void>;
  onClose: () => void;
};

const STROKE_HISTORY_LIMIT = 2500;

function commandLayerId(command: CanvasCommand): string {
  return command.layerId;
}

function canvasBlendMode(blendMode: BlendMode): GlobalCompositeOperation {
  return blendMode === "normal" ? "source-over" : blendMode;
}

function splitPanels(panels: PanelRegion[], command: PanelSplitCommand): PanelRegion[] {
  const target = panels.find((panel) => panel.id === command.panelId);
  if (!target) return panels;
  const minimum = 12;
  if (command.axis === "vertical") {
    const width = command.coordinate - target.x;
    if (width < minimum || target.width - width < minimum) return panels;
    return panels.flatMap((panel) => panel.id !== target.id ? [panel] : [
      { ...target, id: `${target.id}-a`, width },
      { ...target, id: `${target.id}-b`, x: command.coordinate, width: target.width - width },
    ]);
  }
  const height = command.coordinate - target.y;
  if (height < minimum || target.height - height < minimum) return panels;
  return panels.flatMap((panel) => panel.id !== target.id ? [panel] : [
    { ...target, id: `${target.id}-a`, height },
    { ...target, id: `${target.id}-b`, y: command.coordinate, height: target.height - height },
  ]);
}

function panelsAtCursor(width: number, height: number, commands: CanvasCommand[]): PanelRegion[] {
  return commands.reduce<PanelRegion[]>((panels, command) => command.type === "panel-split" ? splitPanels(panels, command) : panels, [
    { id: "panel-0", x: 18, y: 18, width: width - 36, height: height - 36 },
  ]);
}

function smoothStroke(context: CanvasRenderingContext2D, command: StrokeCommand) {
  const { points } = command;
  if (!points.length) return;
  if (points.length === 1) {
    const point = points[0];
    context.beginPath();
    context.arc(point.x, point.y, Math.max(0.5, command.size * point.pressure / 2), 0, Math.PI * 2);
    context.fillStyle = command.color;
    context.fill();
    return;
  }
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(points.length - 1, index + 2)];
    const steps = Math.max(3, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 4));
    for (let step = 0; step < steps; step += 1) {
      const t0 = step / steps;
      const t1 = (step + 1) / steps;
      const sample = (t: number) => ({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t * t + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t * t * t),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t * t + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t * t * t),
        pressure: p1.pressure + (p2.pressure - p1.pressure) * t,
        tiltX: p1.tiltX + (p2.tiltX - p1.tiltX) * t,
        tiltY: p1.tiltY + (p2.tiltY - p1.tiltY) * t,
      });
      const from = sample(t0);
      const to = sample(t1);
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.lineWidth = Math.max(0.45, command.size * (0.24 + from.pressure * 0.76));
      context.strokeStyle = command.color;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.globalCompositeOperation = command.erase ? "destination-out" : "source-over";
      context.stroke();
      const tilt = Math.min(1, Math.hypot(to.tiltX, to.tiltY) / 90);
      if (tilt > 0.08) {
        context.save();
        context.translate(to.x, to.y);
        context.rotate(Math.atan2(to.tiltY, to.tiltX));
        context.fillStyle = command.color;
        context.globalAlpha = 0.16 + tilt * 0.32;
        context.beginPath();
        context.ellipse(0, 0, command.size * to.pressure * 0.5, command.size * to.pressure * (0.25 + tilt * 0.25), 0, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
    }
  }
  context.globalCompositeOperation = "source-over";
}

function drawBubble(context: CanvasRenderingContext2D, command: BubbleCommand) {
  const padding = 14;
  const width = 270;
  context.font = "18px Arial, sans-serif";
  const lines: string[] = [];
  let line = "";
  for (const word of command.text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && context.measureText(next).width > width - padding * 2) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const height = Math.max(62, lines.length * 25 + padding * 2);
  context.beginPath();
  context.roundRect(command.x, command.y, width, height, 24);
  context.fillStyle = "#fff";
  context.strokeStyle = "#24262c";
  context.lineWidth = 3;
  context.fill();
  context.stroke();
  context.beginPath();
  context.moveTo(command.x + 42, command.y + height - 2);
  context.lineTo(command.tailX, command.tailY);
  context.lineTo(command.x + 75, command.y + height - 2);
  context.closePath();
  context.fill();
  context.stroke();
  context.fillStyle = "#24262c";
  lines.forEach((value, index) => context.fillText(value, command.x + padding, command.y + padding + 18 + index * 25));
}

function createLayerCanvas(layer: Layer, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.dataset.layerId = layer.id;
  return canvas;
}

export function CanvasWorkspace({ pageId, initialImageUrl, dialogueText, editable, onDirty, onSaveArtwork, onClose }: Props) {
  const [studioStore] = useState(() => createStudioStore(pageId));
  const document = useStore(studioStore, (state) => state.pages[pageId]);
  const [activeLayerId, setActiveLayerId] = useState("ink");
  const [tool, setTool] = useState<"brush" | "eraser" | "knife">("brush");
  const [knifeAxis, setKnifeAxis] = useState<"vertical" | "horizontal">("vertical");
  const [color, setColor] = useState("#252525");
  const [brushSize, setBrushSize] = useState(4);
  const [stabilizer, setStabilizer] = useState(20);
  const [saveState, setSaveState] = useState("Loading browser draft…");
  const [hydrated, setHydrated] = useState(false);
  const [paintRevision, setPaintRevision] = useState(0);
  const [savingArtwork, setSavingArtwork] = useState(false);
  const [showThree, setShowThree] = useState(false);
  const [importError, setImportError] = useState("");
  const [pointerDown, setPointerDown] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const layerHostRef = useRef<HTMLDivElement>(null);
  const activeStroke = useRef<StrokePoint[]>([]);
  const lastPoint = useRef<StrokePoint | null>(null);
  const pointerId = useRef<number | null>(null);
  const activePointerSurface = useRef<HTMLDivElement | null>(null);
  const savedDocumentRef = useRef(false);
  const hasLocalDocumentRef = useRef(false);
  const assetImages = useRef(new Map<string, HTMLImageElement>());
  const dbAssets = useRef(new Map<string, Blob>());
  const paintTask = useRef(0);
  const currentCommands = useMemo(() => document.commands.slice(0, document.cursor), [document.commands, document.cursor]);
  const currentCommandsRef = useRef(currentCommands);
  currentCommandsRef.current = currentCommands;
  const layers = document.layers;
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const layerOrderKey = layers.map((layer) => layer.id).join("|");
  const clipId = `studio-panels-${pageId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const activeLayer = layers.find((layer) => layer.id === activeLayerId);
  const canUndo = document.cursor > 0;
  const canRedo = document.cursor < document.commands.length;
  const dialogueLines = dialogueText.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 20);

  const updateDocument = useCallback((update: (current: StudioDocument) => StudioDocument, markDirty = true) => {
    const state = studioStore.getState();
    const current = state.pages[state.activePageId];
    const next = update(current);
    if (next === current) return;
    state.updateDocument(() => next);
    if (markDirty) onDirty();
  }, [onDirty, studioStore]);

  useEffect(() => {
    let active = true;
    void loadStudioDocument(pageId).then((saved) => {
      if (!active) return;
      if (saved && saved.id === pageId && Array.isArray(saved.layers) && Array.isArray(saved.commands)) {
        updateDocument(() => saved, false);
        setPaintRevision((revision) => revision + 1);
        hasLocalDocumentRef.current = true;
        const firstEditable = saved.layers.find((layer) => !layer.locked);
        if (firstEditable) setActiveLayerId(firstEditable.id);
      }
      savedDocumentRef.current = true;
      setHydrated(true);
      setSaveState("Saved to browser");
    }).catch((reason: unknown) => {
      if (!active) return;
      setSaveState(reason instanceof Error ? reason.message : "Browser storage is unavailable");
      savedDocumentRef.current = true;
      setHydrated(true);
    });
    return () => { active = false; };
  }, [pageId, updateDocument]);

  useEffect(() => {
    if (!savedDocumentRef.current || !document.revision) return;
    setSaveState("Saving to browser…");
    const timeout = window.setTimeout(() => {
      void saveStudioDocument(document).then(
        () => setSaveState("Saved to browser"),
        (reason: unknown) => setSaveState(reason instanceof Error ? reason.message : "Could not save this browser draft"),
      );
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [document]);

  const repaint = useCallback(() => {
    const host = layerHostRef.current;
    if (!host) return;
    const taskId = ++paintTask.current;
    host.replaceChildren();
    const canvases = new Map<string, HTMLCanvasElement>();
    for (const layer of [...layersRef.current].reverse()) {
      const canvas = createLayerCanvas(layer, document.width, document.height);
      canvas.className = "studio-art-layer";
      canvas.style.clipPath = `url(#${clipId})`;
      canvas.hidden = !layer.visible;
      canvas.style.opacity = String(layer.opacity);
      canvas.style.mixBlendMode = layer.blendMode === "normal" ? "normal" : layer.blendMode;
      host.append(canvas);
      canvases.set(layer.id, canvas);
    }

    void (async () => {
      for (const command of currentCommandsRef.current) {
        if (paintTask.current !== taskId) return;
        const canvas = canvases.get(commandLayerId(command));
        if (!canvas) continue;
        const context = canvas.getContext("2d");
        if (!context) continue;
        if (command.type === "stroke") smoothStroke(context, command);
        else if (command.type === "bubble") drawBubble(context, command);
        else if (command.type === "image") {
          let image = assetImages.current.get(command.assetId);
          if (!image) {
            const blob = dbAssets.current.get(command.assetId) ?? await loadStudioAsset(command.assetId);
            if (!blob) throw new Error(`The local image asset "${command.assetId}" is missing.`);
            dbAssets.current.set(command.assetId, blob);
            image = new Image();
            image.src = URL.createObjectURL(blob);
            assetImages.current.set(command.assetId, image);
          }
          if (!image.complete || !image.naturalWidth) await image.decode();
          if (paintTask.current !== taskId) return;
          const currentCanvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${command.layerId}"]`);
          const currentContext = currentCanvas?.getContext("2d");
          if (currentContext) currentContext.drawImage(image, command.x, command.y, command.width, command.height);
        }
      }
    })().catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not render a local canvas asset."));
  }, [clipId, document.height, document.width]);

  useEffect(() => {
    repaint();
  }, [layerOrderKey, paintRevision, repaint]);

  useEffect(() => {
    for (const layer of layers) {
      const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${layer.id}"]`);
      if (!canvas) continue;
      canvas.hidden = !layer.visible;
      canvas.style.opacity = String(layer.opacity);
      canvas.style.mixBlendMode = layer.blendMode === "normal" ? "normal" : layer.blendMode;
    }
  }, [layers]);

  useEffect(() => {
    if (!hydrated || !initialImageUrl || hasLocalDocumentRef.current) return;
    let cancelled = false;
    void fetch(initialImageUrl).then(async (response) => {
      if (!response.ok) throw new Error("Could not load the saved artwork into the local workspace.");
      const blob = await response.blob();
      if (cancelled || hasLocalDocumentRef.current) return;
      const assetId = `initial:${pageId}`;
      await saveStudioAsset(assetId, blob);
      if (cancelled) return;
      dbAssets.current.set(assetId, blob);
      const layerId = "sketch";
      const currentDocument = studioStore.getState().pages[pageId];
      const command: ImageCommand = { type: "image", layerId, assetId, x: 0, y: 0, width: currentDocument.width, height: currentDocument.height };
      const image = new Image();
      image.src = URL.createObjectURL(blob);
      await image.decode();
      assetImages.current.set(assetId, image);
      const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${layerId}"]`);
      const context = canvas?.getContext("2d");
      if (context) context.drawImage(image, command.x, command.y, command.width, command.height);
      updateDocument((current) => {
        if (current.commands.some((command) => command.type === "image" && command.assetId === assetId)) return current;
        const updated = appendCommand(current, command);
        return { ...updated, assets: [...updated.assets, { id: assetId, name: "Existing page artwork", mimeType: blob.type, size: blob.size }] };
      }, false);
      setPaintRevision((revision) => revision + 1);
    }).catch((reason: unknown) => {
      if (!cancelled) setImportError(reason instanceof Error ? reason.message : "Could not load the saved artwork.");
    });
    return () => { cancelled = true; };
  }, [hydrated, initialImageUrl, pageId, studioStore, updateDocument]);

  useEffect(() => () => {
    paintTask.current += 1;
    const pointerSurface = activePointerSurface.current;
    const activePointerId = pointerId.current;
    if (pointerSurface && activePointerId !== null && pointerSurface.hasPointerCapture(activePointerId)) {
      pointerSurface.releasePointerCapture(activePointerId);
    }
    pointerId.current = null;
    activePointerSurface.current = null;
    activeStroke.current = [];
    for (const image of assetImages.current.values()) {
      if (image.src.startsWith("blob:")) URL.revokeObjectURL(image.src);
    }
  }, []);

  const pointFromEvent = (event: PointerEvent<HTMLDivElement>): StrokePoint => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0, pressure: 0.5, tiltX: 0, tiltY: 0 };
    const x = (event.clientX - rect.left) * (document.width / rect.width);
    const y = (event.clientY - rect.top) * (document.height / rect.height);
    const pressure = event.pointerType === "mouse" ? (event.buttons ? 0.5 : 0) : event.pressure || 0.5;
    return { x, y, pressure, tiltX: event.tiltX, tiltY: event.tiltY };
  };

  const splitPanel = (point: StrokePoint) => {
    updateDocument((current) => {
      const existing = current.panels;
      const target = existing.find((panel) => point.x > panel.x && point.x < panel.x + panel.width && point.y > panel.y && point.y < panel.y + panel.height);
      if (!target) return current;
      const command: PanelSplitCommand = { type: "panel-split", layerId: "panels", panelId: target.id, axis: knifeAxis, coordinate: knifeAxis === "vertical" ? point.x : point.y };
      const panels = splitPanels(existing, command);
      if (panels === existing) return current;
      const updated = appendCommand(current, command);
      return { ...updated, panels };
    });
  };

  const drawPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointerDown || pointerId.current !== event.pointerId) return;
    const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${activeLayerId}"]`);
    const context = canvas?.getContext("2d");
    if (!context || !activeLayer || activeLayer.locked) return;
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    for (const sample of events) {
      const raw = pointFromEvent(sample as unknown as PointerEvent<HTMLDivElement>);
      const previous = lastPoint.current;
      const factor = 1 - stabilizer / 100;
      const point = previous
        ? { ...raw, x: previous.x + (raw.x - previous.x) * factor, y: previous.y + (raw.y - previous.y) * factor }
        : raw;
      activeStroke.current.push(point);
      if (previous) {
        context.beginPath();
        context.moveTo(previous.x, previous.y);
        context.lineTo(point.x, point.y);
        context.lineWidth = Math.max(0.45, brushSize * (0.24 + point.pressure * 0.76));
        context.lineCap = "round";
        context.strokeStyle = color;
        context.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
        context.stroke();
        context.globalCompositeOperation = "source-over";
      }
      lastPoint.current = point;
    }
  };

  const beginPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!editable) return;
    if (tool === "knife") {
      splitPanel(pointFromEvent(event));
      return;
    }
    if (!activeLayer || activeLayer.locked) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerId.current = event.pointerId;
    activePointerSurface.current = event.currentTarget;
    setPointerDown(true);
    const point = pointFromEvent(event);
    activeStroke.current = [point];
    lastPoint.current = point;
    const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${activeLayer.id}"]`);
    const context = canvas?.getContext("2d");
    if (context) {
      context.beginPath();
      context.arc(point.x, point.y, Math.max(0.5, brushSize * point.pressure / 2), 0, Math.PI * 2);
      context.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
      context.fillStyle = color;
      context.fill();
      context.globalCompositeOperation = "source-over";
    }
  };

  const endPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const points = activeStroke.current;
    const layer = activeLayer;
    if (layer && points.length) {
      const command: StrokeCommand = { type: "stroke", layerId: layer.id, color, size: brushSize, erase: tool === "eraser", points };
      let historyTrimmed = false;
      updateDocument((current) => {
        const updated = appendCommand(current, command);
        const strokeCount = updated.commands.reduce((count, entry) => count + Number(entry.type === "stroke"), 0);
        if (strokeCount <= STROKE_HISTORY_LIMIT) return updated;
        const oldestStroke = updated.commands.findIndex((entry) => entry.type === "stroke");
        historyTrimmed = true;
        return {
          ...updated,
          commands: updated.commands.filter((_, index) => index !== oldestStroke),
          cursor: Math.max(0, updated.cursor - Number(oldestStroke < updated.cursor)),
        };
      });
      if (historyTrimmed) setPaintRevision((revision) => revision + 1);
    }
    activeStroke.current = [];
    lastPoint.current = null;
    pointerId.current = null;
    activePointerSurface.current = null;
    setPointerDown(false);
  };

  const travelHistory = useCallback((direction: -1 | 1) => {
    const current = studioStore.getState().pages[pageId];
    const cursor = Math.max(0, Math.min(current.commands.length, current.cursor + direction));
    if (cursor === current.cursor) return;
    updateDocument(() => ({
      ...current,
      cursor,
      panels: panelsAtCursor(current.width, current.height, current.commands.slice(0, cursor)),
      revision: current.revision + 1,
    }));
    setPaintRevision((revision) => revision + 1);
  }, [pageId, studioStore, updateDocument]);

  useEffect(() => {
    const handleHistoryShortcut = (event: KeyboardEvent) => {
      if (!editable || (!event.ctrlKey && !event.metaKey)) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select, button"))) return;
      const key = event.key.toLowerCase();
      const direction = key === "y" || (key === "z" && event.shiftKey) ? 1 : key === "z" ? -1 : 0;
      if (!direction) return;
      event.preventDefault();
      travelHistory(direction);
    };
    window.addEventListener("keydown", handleHistoryShortcut);
    return () => window.removeEventListener("keydown", handleHistoryShortcut);
  }, [editable, travelHistory]);

  const updateLayer = (id: string, change: Partial<Layer>) => {
    updateDocument((current) => ({ ...current, layers: current.layers.map((layer) => layer.id === id ? { ...layer, ...change } : layer), revision: current.revision + 1 }));
  };

  const moveLayer = (id: string, targetIndex: number) => {
    updateDocument((current) => {
      const index = current.layers.findIndex((layer) => layer.id === id);
      const target = Math.max(0, Math.min(current.layers.length - 1, targetIndex));
      if (index < 0 || target < 0 || target >= current.layers.length) return current;
      const next = [...current.layers];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...current, layers: next, revision: current.revision + 1 };
    });
  };

  const addImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
      setImportError("Choose an image smaller than 20 MB.");
      return;
    }
    if (!activeLayer || activeLayer.locked) {
      setImportError("Select an unlocked layer before importing an image.");
      return;
    }
    const assetId = `${pageId}:image:${crypto.randomUUID()}`;
    try {
      await saveStudioAsset(assetId, file);
      dbAssets.current.set(assetId, file);
      const image = new Image();
      image.src = URL.createObjectURL(file);
      await image.decode();
      assetImages.current.set(assetId, image);
      const scale = Math.min(document.width / image.naturalWidth, document.height / image.naturalHeight, 1);
      const imageCommand: ImageCommand = {
        type: "image",
        layerId: activeLayer.id,
        assetId,
        x: 0,
        y: 0,
        width: image.naturalWidth * scale,
        height: image.naturalHeight * scale,
      };
      const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${activeLayer.id}"]`);
      const context = canvas?.getContext("2d");
      if (context) context.drawImage(image, imageCommand.x, imageCommand.y, imageCommand.width, imageCommand.height);
      updateDocument((current) => {
        const updated = appendCommand(current, imageCommand);
        return { ...updated, assets: [...updated.assets, { id: assetId, name: file.name, mimeType: file.type, size: file.size }] };
      });
      setImportError("");
    } catch (reason) {
      setImportError(reason instanceof Error ? reason.message : "Could not import this image.");
    }
  };

  const createBubble = (text: string, point: { x: number; y: number }) => {
    if (!editable || !text.trim()) return;
    const layer = document.layers.find((entry) => entry.kind === "text" && !entry.locked);
    if (!layer) {
      setImportError("Unlock the text and bubbles layer to place dialogue.");
      return;
    }
    const command: BubbleCommand = {
      type: "bubble",
      layerId: layer.id,
      text: text.trim(),
      x: Math.max(6, Math.min(document.width - 280, point.x)),
      y: Math.max(6, Math.min(document.height - 120, point.y)),
      tailX: Math.max(6, Math.min(document.width - 6, point.x + 55)),
      tailY: Math.min(document.height - 4, point.y + 112),
    };
    updateDocument((current) => appendCommand(current, command));
    const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${layer.id}"]`);
    const context = canvas?.getContext("2d");
    if (context) drawBubble(context, command);
    setActiveLayerId(layer.id);
  };

  const dropDialogue = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!editable) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    createBubble(event.dataTransfer.getData("text/plain"), {
      x: (event.clientX - rect.left) * (document.width / rect.width),
      y: (event.clientY - rect.top) * (document.height / rect.height),
    });
  };

  const addReferenceLayer = async (blob: Blob) => {
    const assetId = `${pageId}:reference:${crypto.randomUUID()}`;
    await saveStudioAsset(assetId, blob);
    dbAssets.current.set(assetId, blob);
    const image = new Image();
    image.src = URL.createObjectURL(blob);
    await image.decode();
    assetImages.current.set(assetId, image);
    const reference: Layer = {
      id: `reference-${crypto.randomUUID()}`,
      name: "3D pose reference",
      kind: "reference",
      visible: true,
      locked: true,
      opacity: 0.3,
      blendMode: "normal",
    };
    updateDocument((current) => {
      const command: CanvasCommand = {
        type: "image",
        layerId: reference.id,
        assetId,
        x: 0,
        y: 0,
        width: current.width,
        height: current.height,
      };
      const updated = appendCommand(current, command);
      return {
        ...updated,
        layers: [reference, ...current.layers],
        assets: [...updated.assets, { id: assetId, name: "3D pose reference", mimeType: blob.type, size: blob.size }],
      };
    });
    setActiveLayerId("ink");
    setPaintRevision((revision) => revision + 1);
  };

  const importModelAsset = async (file: File) => {
    const assetId = `${pageId}:model:${crypto.randomUUID()}`;
    await saveStudioAsset(assetId, file);
    updateDocument((current) => ({
      ...current,
      assets: [...current.assets, { id: assetId, name: file.name, mimeType: file.type || "model/gltf-binary", size: file.size }],
      revision: current.revision + 1,
    }));
  };

  const createCompositeCanvas = (scale: number) => {
    const canvases = Array.from(layerHostRef.current?.querySelectorAll<HTMLCanvasElement>("canvas") ?? []);
    const output = window.document.createElement("canvas");
    output.width = document.width * scale;
    output.height = document.height * scale;
    const context = output.getContext("2d");
    if (!context) throw new Error("Could not create an export canvas.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, output.width, output.height);
    context.save();
    context.beginPath();
    for (const panel of document.panels) {
      context.rect(panel.x * scale, panel.y * scale, panel.width * scale, panel.height * scale);
    }
    context.clip();
    for (const layer of [...document.layers].reverse()) {
      if (!layer.visible) continue;
      const canvas = canvases.find((entry) => entry.dataset.layerId === layer.id);
      if (!canvas) continue;
      context.globalAlpha = layer.opacity;
      context.globalCompositeOperation = canvasBlendMode(layer.blendMode);
      context.drawImage(canvas, 0, 0, output.width, output.height);
    }
    context.restore();
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    context.strokeStyle = "#262832";
    context.lineWidth = 4 * scale;
    for (const panel of document.panels) {
      context.strokeRect(panel.x * scale, panel.y * scale, panel.width * scale, panel.height * scale);
    }
    return output;
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement("a");
    link.href = url;
    link.download = filename;
    window.document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportCanvas = async (scale = 2, slice = false, format: "image/png" | "image/jpeg" = "image/png") => {
    const output = createCompositeCanvas(scale);
    const exportBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser could not export this artwork.")), format, 0.94);
    });
    if (slice) {
      const targetSliceHeight = 1280 * scale;
      const sourceSliceHeight = Math.round(targetSliceHeight * document.width / (800 * scale));
      const pieces = Math.ceil(output.height / sourceSliceHeight);
      for (let index = 0; index < pieces; index += 1) {
        const part = window.document.createElement("canvas");
        part.width = 800 * scale;
        part.height = targetSliceHeight;
        const partContext = part.getContext("2d");
        if (!partContext) throw new Error("Could not create a webtoon export slice.");
        partContext.fillStyle = "#fff";
        partContext.fillRect(0, 0, part.width, part.height);
        const sourceY = index * sourceSliceHeight;
        const sourceHeight = Math.min(sourceSliceHeight, output.height - sourceY);
        const destinationHeight = Math.min(targetSliceHeight, sourceHeight * 800 / document.width);
        partContext.drawImage(output, 0, sourceY, output.width, sourceHeight, 0, 0, part.width, destinationHeight);
        const blob = await exportBlob(part);
        downloadBlob(blob, `${pageId}-slice-${String(index + 1).padStart(2, "0")}.${format === "image/png" ? "png" : "jpg"}`);
      }
      return;
    }
    const blob = await exportBlob(output);
    downloadBlob(blob, `${pageId}.${format === "image/png" ? "png" : "jpg"}`);
  };

  const exportPdf = async () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setImportError("Allow pop-ups to create a PDF using the browser's print dialog.");
      return;
    }
    try {
      const blob = await new Promise<Blob>((resolve, reject) => createCompositeCanvas(1).toBlob(
        (value) => value ? resolve(value) : reject(new Error("Could not prepare the PDF page.")),
        "image/png",
      ));
      const url = URL.createObjectURL(blob);
      printWindow.document.title = `Studio page ${pageId}`;
      const style = printWindow.document.createElement("style");
      style.textContent = "@page{margin:0}html,body{margin:0;width:100%;height:100%;background:#fff}img{display:block;width:100%;height:auto;page-break-after:always}";
      const image = printWindow.document.createElement("img");
      image.alt = `Artwork page ${pageId}`;
      image.onload = () => {
        printWindow.addEventListener("afterprint", () => URL.revokeObjectURL(url), { once: true });
        printWindow.focus();
        printWindow.print();
      };
      printWindow.document.head.append(style);
      printWindow.document.body.replaceChildren(image);
      image.src = url;
    } catch (reason) {
      printWindow.close();
      setImportError(reason instanceof Error ? reason.message : "Could not prepare the PDF page.");
    }
  };

  const saveArtwork = async () => {
    if (savingArtwork) return;
    setSavingArtwork(true);
    try {
      const output = createCompositeCanvas(1);
      const blob = await new Promise<Blob>((resolve, reject) => output.toBlob((value) => value ? resolve(value) : reject(new Error("Could not flatten the layers for upload.")), "image/png"));
      await onSaveArtwork(blob);
    } catch (reason) {
      setSaveState(reason instanceof Error ? reason.message : "Could not save artwork");
    } finally {
      setSavingArtwork(false);
    }
  };

  const setLayout = (layout: StudioDocument["layout"]) => {
    updateDocument((current) => ({
      ...current,
      layout,
      height: layout === "webtoon" ? 2560 : 1040,
      panels: panelsAtCursor(current.width, layout === "webtoon" ? 2560 : 1040, current.commands.slice(0, current.cursor)),
      revision: current.revision + 1,
    }));
  };

  const closeWorkspace = async () => {
    try {
      await saveStudioDocument(document);
      setSaveState("Saved to browser");
      onClose();
    } catch (reason) {
      setSaveState(reason instanceof Error ? reason.message : "Could not save this browser draft");
    }
  };

  return (
    <div className="studio-canvas-workspace" role="dialog" aria-modal="true" aria-label="Layered canvas workspace">
      <header className="studio-workspace-header">
        <div><span className="eyebrow">Layered canvas</span><strong>Page workspace</strong><span className="studio-workspace-save">{saveState}</span></div>
        <button type="button" className="tool-button" onClick={() => void closeWorkspace()} aria-label="Close layered workspace"><X size={17} /></button>
      </header>
      <div className="studio-workspace-tools">
        <div className="tool-group">
          <button type="button" className={`tool-button${tool === "brush" ? " selected" : ""}`} onClick={() => setTool("brush")} disabled={!editable} aria-label="Brush"><Brush size={16} /></button>
          <button type="button" className={`tool-button${tool === "eraser" ? " selected" : ""}`} onClick={() => setTool("eraser")} disabled={!editable} aria-label="Eraser"><Eraser size={16} /></button>
          <button type="button" className={`tool-button${tool === "knife" ? " selected" : ""}`} onClick={() => setTool("knife")} disabled={!editable} aria-label="Panel knife"><Scissors size={16} /></button>
          {tool === "knife" && <select aria-label="Panel split direction" value={knifeAxis} onChange={(event) => setKnifeAxis(event.target.value as "vertical" | "horizontal")}><option value="vertical">Vertical split</option><option value="horizontal">Horizontal split</option></select>}
          <span className="toolbar-divider" />
          <button type="button" className="tool-button" onClick={() => travelHistory(-1)} disabled={!editable || !canUndo} aria-label="Undo"><Undo2 size={16} /></button>
          <button type="button" className="tool-button" onClick={() => travelHistory(1)} disabled={!editable || !canRedo} aria-label="Redo"><Redo2 size={16} /></button>
          <input aria-label="Brush color" type="color" value={color} onChange={(event) => setColor(event.target.value)} disabled={!editable} />
          <label className="studio-range">Size<input aria-label="Brush size" type="range" min="1" max="36" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} disabled={!editable} /></label>
          <label className="studio-range">Stabilizer<input aria-label="Brush stabilizer" type="range" min="0" max="85" value={stabilizer} onChange={(event) => setStabilizer(Number(event.target.value))} disabled={!editable} /></label>
          <label className="tool-button upload-tool" title="Import image"><ImagePlus size={16} /><input type="file" accept="image/*" onChange={(event) => void addImage(event)} disabled={!editable} /></label>
        </div>
        <div className="tool-group studio-workspace-actions">
          <select aria-label="Manga page direction" value={document.layout} onChange={(event) => setLayout(event.target.value as StudioDocument["layout"])}>
            <option value="page-rtl">Page · right to left</option><option value="page-ltr">Page · left to right</option><option value="webtoon">Vertical webtoon</option>
          </select>
          <button type="button" className="button button-quiet button-small" onClick={() => setShowThree(true)} disabled={!editable}><Camera size={14} />Edit 3D pose</button>
          <button type="button" className="button button-quiet button-small" onClick={() => void exportCanvas(2, false, "image/jpeg").catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not export JPG."))}><Download size={14} />JPG</button>
          <button type="button" className="button button-quiet button-small" onClick={() => void exportCanvas(2).catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not export PNG."))}><Download size={14} />PNG ×2</button>
          <button type="button" className="button button-quiet button-small" onClick={() => void exportCanvas(1, true).catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not export slices."))}><Download size={14} />Slice 800×1280</button>
          <button type="button" className="button button-quiet button-small" onClick={() => void exportPdf()}><Download size={14} />PDF</button>
          <button type="button" className="button button-accent button-small" onClick={() => void saveArtwork()} disabled={!editable || savingArtwork}>{savingArtwork ? "Saving…" : "Save artwork"}</button>
        </div>
      </div>
      <div className="studio-workspace-content">
        <div className="studio-workspace-stage-wrap">
          <div className={`studio-artboard${document.layout === "webtoon" ? " is-webtoon" : ""}${document.layout === "page-rtl" ? " is-rtl" : ""}`} ref={stageRef}>
            <div className="studio-artboard-layers" ref={layerHostRef} />
            <svg className="studio-panel-overlay" viewBox={`0 0 ${document.width} ${document.height}`} preserveAspectRatio="none" aria-hidden="true">
              <defs><clipPath id={clipId} clipPathUnits="objectBoundingBox">{document.panels.map((panel) => <rect key={`clip-${panel.id}`} x={panel.x / document.width} y={panel.y / document.height} width={panel.width / document.width} height={panel.height / document.height} />)}</clipPath></defs>
              {document.panels.map((panel) => <rect key={panel.id} x={panel.x} y={panel.y} width={panel.width} height={panel.height} fill="none" stroke="#262832" strokeWidth="4" vectorEffect="non-scaling-stroke" />)}
            </svg>
            <div
              className={`studio-pointer-surface tool-${tool}`}
              onPointerDown={beginPointer}
              onPointerMove={drawPointerMove}
              onPointerUp={endPointer}
              onPointerCancel={endPointer}
              onPointerLeave={endPointer}
              onDragOver={editable ? (event) => event.preventDefault() : undefined}
              onDrop={editable ? dropDialogue : undefined}
              aria-label={editable ? "Layered drawing canvas" : "Layered drawing canvas, view only"}
            />
          </div>
        </div>
        <div className="studio-layer-sidebar">
          <LayerManager
            layers={layers}
            activeLayerId={activeLayerId}
            disabled={!editable}
            onSelect={setActiveLayerId}
            onChange={updateLayer}
            onMove={moveLayer}
          />
          {editable && <section className="studio-script-palette" aria-label="Dialogue bubble palette">
            <strong>Script to canvas</strong>
            <p>Drag a line onto a panel to create a speech bubble.</p>
            <div>{dialogueLines.map((line, index) => <button
              type="button"
              key={`${index}-${line}`}
              draggable
              onDragStart={(event) => event.dataTransfer.setData("text/plain", line)}
              onClick={() => createBubble(line, { x: document.width * 0.28, y: document.height * 0.25 })}
              title={line}
            >{line}</button>)}</div>
          </section>}
        </div>
      </div>
      {importError && <p className="studio-workspace-error" role="alert">{importError}</p>}
      {showThree && <ThreeViewport onBake={addReferenceLayer} onImportAsset={importModelAsset} onClose={() => setShowThree(false)} />}
    </div>
  );
}
