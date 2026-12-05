"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent } from "react";
import { Brush, Camera, Download, Eraser, Eye, ImagePlus, Layers3, MessageCircle, Redo2, Scissors, Undo2, X } from "lucide-react";
import { appendCommand, type BlendMode, type BubbleCommand, type CanvasCommand, type ImageCommand, type Layer, type PanelRegion, type PanelSplitCommand, type StrokeCommand, type StrokePoint, type StudioDocument } from "@/lib/studio/model";
import { loadStudioAsset, loadStudioDocument, saveStudioAsset, saveStudioDocument } from "@/lib/studio/persistence";
import { createStudioStore } from "@/lib/studio/store";
import { LayerManager } from "./layer-manager";
import { ThreeViewport } from "./three-viewport";
import { useStore } from "zustand";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";

type Props = {
  pageId: string;
  projectId: string;
  userId: string;
  displayName: string;
  initialImageUrl: string | null;
  dialogueText: string;
  editable: boolean;
  onDirty: () => void;
  onSaveArtwork: (blob: Blob) => Promise<void>;
  onClose: () => void;
};

type Point2D = { x: number; y: number };
type GestureStart = {
  distance: number;
  angle: number;
  midpoint: Point2D;
  pan: Point2D;
  zoom: number;
  rotation: number;
};
type StudioTool = "brush" | "eraser" | "knife" | "eyedropper" | "bubble";
type StudioSheet = "color" | "brush" | "layers" | "export" | "panels" | null;
type RemoteCursor = { userId: string; displayName: string; x: number; y: number };
type StrokePacket = {
  strokeId: string;
  ownerId: string;
  displayName: string;
  layerId: string;
  points: StrokePoint[];
  color: string;
  size: number;
  opacity: number;
  erase: boolean;
  preset: NonNullable<StrokeCommand["preset"]>;
  finished: boolean;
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
  const gutter = Math.max(0, command.gutter ?? 0);
  if (command.axis === "vertical") {
    const width = command.coordinate - target.x - gutter / 2;
    const nextX = command.coordinate + gutter / 2;
    if (width < minimum || target.width - width - gutter < minimum) return panels;
    return panels.flatMap((panel) => panel.id !== target.id ? [panel] : [
      { ...target, id: `${target.id}-a`, width },
      { ...target, id: `${target.id}-b`, x: nextX, width: target.width - width - gutter },
    ]);
  }
  const height = command.coordinate - target.y - gutter / 2;
  const nextY = command.coordinate + gutter / 2;
  if (height < minimum || target.height - height - gutter < minimum) return panels;
  return panels.flatMap((panel) => panel.id !== target.id ? [panel] : [
    { ...target, id: `${target.id}-a`, height },
    { ...target, id: `${target.id}-b`, y: nextY, height: target.height - height - gutter },
  ]);
}

function panelsAtCursor(width: number, height: number, commands: CanvasCommand[]): PanelRegion[] {
  return commands.reduce<PanelRegion[]>((panels, command) => command.type === "panel-split" && !command.undone ? splitPanels(panels, command) : panels, [
    { id: "panel-0", x: 18, y: 18, width: width - 36, height: height - 36 },
  ]);
}

function smoothStroke(context: CanvasRenderingContext2D, command: StrokeCommand, alphaLocked = false) {
  const { points } = command;
  const preset = command.preset ?? (command.erase ? "hard-eraser" : "g-pen");
  if (alphaLocked && command.erase) return;
  if (!points.length) return;
  context.globalAlpha = command.opacity ?? 1;
  if (points.length === 1) {
    const point = points[0];
    context.beginPath();
    context.arc(point.x, point.y, Math.max(0.5, command.size * point.pressure / 2), 0, Math.PI * 2);
    context.fillStyle = command.color;
    context.globalAlpha = preset === "soft-eraser" ? (command.opacity ?? 1) * 0.3 : command.opacity ?? 1;
    context.globalCompositeOperation = alphaLocked ? "source-atop" : command.erase ? "destination-out" : "source-over";
    context.fill();
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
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
      const pressure = preset === "maru-pen" ? 0.7 + from.pressure * 0.3 : 0.24 + from.pressure * 0.76;
      context.lineWidth = Math.max(0.45, command.size * pressure * (preset === "sketch-pencil" ? 0.72 : 1));
      context.strokeStyle = command.color;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.globalCompositeOperation = alphaLocked ? "source-atop" : command.erase ? "destination-out" : "source-over";
      if (preset === "sketch-pencil") context.globalAlpha = (command.opacity ?? 1) * 0.48;
      if (preset === "soft-eraser") context.globalAlpha = (command.opacity ?? 1) * 0.3;
      context.stroke();
      context.globalAlpha = command.opacity ?? 1;
      if (preset === "sketch-pencil" && step % 4 === 0) {
        const seed = Math.abs(Math.sin(to.x * 12.9898 + to.y * 78.233)) * 43758.5453;
        const angle = (seed % 1) * Math.PI * 2;
        const offset = command.size * (0.18 + (seed % 0.4));
        context.save();
        context.globalCompositeOperation = alphaLocked ? "source-atop" : "source-over";
        context.globalAlpha = (command.opacity ?? 1) * 0.28;
        context.fillStyle = command.color;
        context.beginPath();
        context.arc(to.x + Math.cos(angle) * offset, to.y + Math.sin(angle) * offset, Math.max(0.35, command.size * 0.06), 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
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
  context.globalAlpha = 1;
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
  context.fillStyle = "#fff";
  context.strokeStyle = "#24262c";
  context.lineWidth = 3;
  context.beginPath();
  if (command.shape === "shout") {
    const points = 20;
    for (let index = 0; index < points; index += 1) {
      const angle = (index / points) * Math.PI * 2 - Math.PI / 2;
      const radius = index % 2 === 0 ? 1 : 0.9;
      const x = command.x + width / 2 + Math.cos(angle) * width * 0.52 * radius;
      const y = command.y + height / 2 + Math.sin(angle) * height * 0.58 * radius;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
  } else if (command.shape === "thought") {
    context.ellipse(command.x + width / 2, command.y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
  } else if (command.shape === "oval") {
    context.ellipse(command.x + width / 2, command.y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
  } else {
    context.roundRect(command.x, command.y, width, height, 24);
  }
  context.fill();
  context.stroke();
  if (!command.shape || command.shape === "oval") {
    context.beginPath();
    context.moveTo(command.x + 42, command.y + height - 2);
    context.lineTo(command.tailX, command.tailY);
    context.lineTo(command.x + 75, command.y + height - 2);
    context.closePath();
    context.fill();
    context.stroke();
  } else if (command.shape === "thought") {
    context.beginPath();
    context.arc(command.tailX, command.tailY, 8, 0, Math.PI * 2);
    context.arc(command.tailX + 16, command.tailY + 15, 4, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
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

function isStrokePacket(value: unknown): value is StrokePacket {
  if (!value || typeof value !== "object") return false;
  const packet = value as Record<string, unknown>;
  return typeof packet.strokeId === "string"
    && typeof packet.ownerId === "string"
    && typeof packet.displayName === "string"
    && typeof packet.layerId === "string"
    && typeof packet.color === "string"
    && typeof packet.size === "number"
    && typeof packet.opacity === "number"
    && typeof packet.erase === "boolean"
    && ["g-pen", "maru-pen", "sketch-pencil", "hard-eraser", "soft-eraser"].includes(String(packet.preset))
    && typeof packet.finished === "boolean"
    && Array.isArray(packet.points)
    && packet.points.every((point) => point !== null
      && typeof point === "object"
      && typeof (point as Record<string, unknown>).x === "number"
      && typeof (point as Record<string, unknown>).y === "number"
      && typeof (point as Record<string, unknown>).pressure === "number"
      && typeof (point as Record<string, unknown>).tiltX === "number"
      && typeof (point as Record<string, unknown>).tiltY === "number");
}

function isLayer(value: unknown): value is Layer {
  if (!value || typeof value !== "object") return false;
  const layer = value as Record<string, unknown>;
  return typeof layer.id === "string"
    && typeof layer.name === "string"
    && ["raster", "ink", "tone", "text", "reference"].includes(String(layer.kind))
    && typeof layer.visible === "boolean"
    && typeof layer.locked === "boolean"
    && typeof layer.opacity === "number"
    && ["normal", "multiply", "screen", "overlay"].includes(String(layer.blendMode));
}

function isCanvasCommand(value: unknown): value is CanvasCommand {
  if (!value || typeof value !== "object") return false;
  const command = value as Record<string, unknown>;
  if (typeof command.layerId !== "string") return false;
  if (command.type === "stroke") {
    return typeof command.color === "string" && typeof command.size === "number" && typeof command.erase === "boolean"
      && Array.isArray(command.points) && command.points.every((point) => point !== null && typeof point === "object"
        && typeof (point as Record<string, unknown>).x === "number" && typeof (point as Record<string, unknown>).y === "number"
        && typeof (point as Record<string, unknown>).pressure === "number" && typeof (point as Record<string, unknown>).tiltX === "number"
        && typeof (point as Record<string, unknown>).tiltY === "number");
  }
  if (command.type === "bubble") {
    return typeof command.text === "string" && ["x", "y", "tailX", "tailY"].every((key) => typeof command[key] === "number");
  }
  if (command.type === "image") {
    return typeof command.assetId === "string" && ["x", "y", "width", "height"].every((key) => typeof command[key] === "number");
  }
  return command.type === "panel-split" && command.layerId === "panels"
    && typeof command.panelId === "string" && (command.axis === "vertical" || command.axis === "horizontal")
    && typeof command.coordinate === "number";
}

function isStudioDocumentSnapshot(value: unknown, pageId: string): value is StudioDocument {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Record<string, unknown>;
  return snapshot.id === pageId
    && typeof snapshot.width === "number" && typeof snapshot.height === "number"
    && ["page-rtl", "page-ltr", "webtoon"].includes(String(snapshot.layout))
    && Array.isArray(snapshot.layers) && snapshot.layers.every(isLayer)
    && Array.isArray(snapshot.commands) && snapshot.commands.every(isCanvasCommand)
    && Number.isInteger(snapshot.cursor) && (snapshot.cursor as number) >= 0 && (snapshot.cursor as number) <= snapshot.commands.length
    && Array.isArray(snapshot.panels) && Array.isArray(snapshot.assets);
}

export function CanvasWorkspace({ pageId, projectId, userId, displayName, initialImageUrl, dialogueText, editable, onDirty, onSaveArtwork, onClose }: Props) {
  const [studioStore] = useState(() => createStudioStore(pageId));
  const document = useStore(studioStore, (state) => state.pages[pageId]);
  const [activeLayerId, setActiveLayerId] = useState("ink");
  const [tool, setTool] = useState<StudioTool>("brush");
  const [knifeAxis, setKnifeAxis] = useState<"vertical" | "horizontal">("vertical");
  const [gutterSpacing, setGutterSpacing] = useState(8);
  const [panelBorder, setPanelBorder] = useState(4);
  const [panelDraft, setPanelDraft] = useState<PanelRegion | null>(null);
  const [color, setColor] = useState("#252525");
  const [brushSize, setBrushSize] = useState(4);
  const [brushOpacity, setBrushOpacity] = useState(100);
  const [brushPreset, setBrushPreset] = useState<NonNullable<StrokeCommand["preset"]>>("g-pen");
  const [stabilizer, setStabilizer] = useState(20);
  const [sheet, setSheet] = useState<StudioSheet>(null);
  const [bubbleText, setBubbleText] = useState("");
  const [bubbleShape, setBubbleShape] = useState<NonNullable<BubbleCommand["shape"]>>("oval");
  const [viewTransform, setViewTransform] = useState({ x: 0, y: 0, zoom: 1, rotation: 0 });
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
  const knifeStart = useRef<StrokePoint | null>(null);
  const activePointers = useRef(new Map<number, { point: Point2D; start: Point2D; pointerType: string }>());
  const gestureStart = useRef<GestureStart | null>(null);
  const activePen = useRef(false);
  const tapGesture = useRef({ startedAt: 0, maxPointers: 0, moved: false });
  const realtimeChannel = useRef<RealtimeChannel | null>(null);
  const remoteStrokePoints = useRef(new Map<string, StrokePoint[]>());
  const remoteLastPoint = useRef(new Map<string, StrokePoint>());
  const pendingStrokePoints = useRef<StrokePoint[]>([]);
  const activeStrokeId = useRef("");
  const lastRealtimeAt = useRef(0);
  const lastStrokeBroadcastAt = useRef(0);
  const sheetDragStart = useRef<number | null>(null);
  const [remoteCursors, setRemoteCursors] = useState<RemoteCursor[]>([]);
  const savedDocumentRef = useRef(false);
  const hasLocalDocumentRef = useRef(false);
  const assetImages = useRef(new Map<string, HTMLImageElement>());
  const dbAssets = useRef(new Map<string, Blob>());
  const paintTask = useRef(0);
  const currentCommands = useMemo(() => document.commands.slice(0, document.cursor).filter((command) => !command.undone), [document.commands, document.cursor]);
  const currentCommandsRef = useRef(currentCommands);
  const layers = document.layers;
  const layersRef = useRef(layers);
  useEffect(() => {
    currentCommandsRef.current = currentCommands;
    layersRef.current = layers;
  }, [currentCommands, layers]);
  const layerOrderKey = layers.map((layer) => layer.id).join("|");
  const clipId = `studio-panels-${pageId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const activeLayer = layers.find((layer) => layer.id === activeLayerId);
  const activeCommands = document.commands.slice(0, document.cursor);
  const hasOwnedCommands = document.commands.some((command) => Boolean(command.ownerId));
  const canUndo = activeCommands.some((command) => command.ownerId === userId && !command.undone) || (!hasOwnedCommands && document.cursor > 0);
  const canRedo = activeCommands.some((command) => command.ownerId === userId && command.undone) || (!hasOwnedCommands && document.cursor < document.commands.length);
  const dialogueLines = dialogueText.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 20);

  const chooseBrushPreset = (preset: NonNullable<StrokeCommand["preset"]>) => {
    setBrushPreset(preset);
    setTool(preset === "hard-eraser" || preset === "soft-eraser" ? "eraser" : "brush");
    if (preset === "sketch-pencil" && color === "#252525") setColor("#536b86");
  };

  const updateDocument = useCallback((update: (current: StudioDocument) => StudioDocument, markDirty = true) => {
    const state = studioStore.getState();
    const current = state.pages[state.activePageId];
    const next = update(current);
    if (next === current) return;
    state.updateDocument(() => next);
    if (markDirty) onDirty();
  }, [onDirty, studioStore]);

  const broadcast = useCallback((event: string, payload: object) => {
    const channel = realtimeChannel.current;
    if (!channel) return;
    void channel.send({ type: "broadcast", event, payload }).then(
      (status) => {
        if (status === "error") setImportError("Realtime collaboration could not send an update.");
      },
      (reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Realtime collaboration could not send an update."),
    );
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const channel = createClient().channel(`studio-canvas:${projectId}:${pageId}`, {
      config: { private: true, presence: { key: userId }, broadcast: { ack: false } },
    });
    realtimeChannel.current = channel;
    channel
      .on("presence", { event: "sync" }, () => {
        const present = new Set(Object.values(channel.presenceState<{ userId: string; displayName: string }>()).flat().map((entry) => entry.userId));
        setRemoteCursors((cursors) => cursors.filter((cursor) => present.has(cursor.userId)));
      })
      .on("broadcast", { event: "cursor" }, ({ payload }) => {
        if (!payload || typeof payload !== "object") return;
        const cursor = payload as Record<string, unknown>;
        if (typeof cursor.userId !== "string" || cursor.userId === userId || typeof cursor.displayName !== "string" || typeof cursor.x !== "number" || typeof cursor.y !== "number") return;
        const remoteUserId = cursor.userId;
        const remoteDisplayName = cursor.displayName;
        const remoteX = cursor.x;
        const remoteY = cursor.y;
        setRemoteCursors((cursors) => [
          ...cursors.filter((entry) => entry.userId !== remoteUserId),
          { userId: remoteUserId, displayName: remoteDisplayName, x: remoteX, y: remoteY },
        ]);
      })
      .on("broadcast", { event: "stroke" }, ({ payload }) => {
        if (!isStrokePacket(payload) || payload.ownerId === userId) return;
        const layer = layersRef.current.find((entry) => entry.id === payload.layerId);
        const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${CSS.escape(payload.layerId)}"]`);
        const context = canvas?.getContext("2d");
        if (!layer || !context || layer.locked || (layer.alphaLocked && payload.erase)) return;
        const key = `${payload.ownerId}:${payload.strokeId}`;
        const allPoints = remoteStrokePoints.current.get(key) ?? [];
        let previous = remoteLastPoint.current.get(key);
        for (const point of payload.points) {
          allPoints.push(point);
          context.beginPath();
          if (previous) {
            context.moveTo(previous.x, previous.y);
            context.lineTo(point.x, point.y);
          } else {
            context.arc(point.x, point.y, Math.max(0.5, payload.size * point.pressure / 2), 0, Math.PI * 2);
          }
          context.lineWidth = Math.max(0.45, payload.size * (0.24 + point.pressure * 0.76));
          context.lineCap = "round";
          context.lineJoin = "round";
          context.strokeStyle = payload.color;
          context.globalAlpha = payload.opacity;
          context.globalCompositeOperation = layer.alphaLocked ? "source-atop" : payload.erase ? "destination-out" : "source-over";
          if (previous) context.stroke();
          else {
            context.fillStyle = payload.color;
            context.fill();
          }
          context.globalAlpha = 1;
          context.globalCompositeOperation = "source-over";
          previous = point;
        }
        if (previous) remoteLastPoint.current.set(key, previous);
        if (payload.finished) {
          updateDocument((current) => appendCommand(current, {
            type: "stroke",
            id: payload.strokeId,
            ownerId: payload.ownerId,
            layerId: payload.layerId,
            points: allPoints,
            color: payload.color,
            size: payload.size,
            opacity: payload.opacity,
            erase: payload.erase,
            preset: payload.preset,
          }));
          remoteStrokePoints.current.delete(key);
          remoteLastPoint.current.delete(key);
        } else {
          remoteStrokePoints.current.set(key, allPoints);
        }
      })
      .on("broadcast", { event: "undo" }, ({ payload }) => {
        if (!payload || typeof payload !== "object") return;
        const change = payload as Record<string, unknown>;
        if (typeof change.ownerId !== "string" || change.ownerId === userId || typeof change.commandId !== "string" || typeof change.undone !== "boolean") return;
        updateDocument((current) => {
          const commands = current.commands.map((command) => command.id === change.commandId && command.ownerId === change.ownerId
            ? { ...command, undone: change.undone as boolean }
            : command);
          return commands.every((command, index) => command === current.commands[index])
            ? current
            : { ...current, commands, panels: panelsAtCursor(current.width, current.height, commands.slice(0, current.cursor)), revision: current.revision + 1 };
        });
        setPaintRevision((revision) => revision + 1);
      })
      .on("broadcast", { event: "command" }, ({ payload }) => {
        if (!isCanvasCommand(payload) || payload.ownerId === userId || payload.type === "image") return;
        updateDocument((current) => {
          const next = appendCommand(current, payload);
          return payload.type === "panel-split" ? { ...next, panels: splitPanels(current.panels, payload) } : next;
        });
        setPaintRevision((revision) => revision + 1);
      })
      .on("broadcast", { event: "layer-lock" }, ({ payload }) => {
        if (!payload || typeof payload !== "object") return;
        const change = payload as Record<string, unknown>;
        if (typeof change.layerId !== "string" || typeof change.locked !== "boolean" || change.ownerId === userId) return;
        updateDocument((current) => ({
          ...current,
          layers: current.layers.map((layer) => layer.id === change.layerId ? { ...layer, locked: change.locked as boolean } : layer),
          revision: current.revision + 1,
        }), false);
      })
      .on("broadcast", { event: "layer-state" }, ({ payload }) => {
        if (!payload || typeof payload !== "object") return;
        const change = payload as Record<string, unknown>;
        if (change.ownerId === userId || !Array.isArray(change.layers) || !change.layers.every(isLayer)) return;
        updateDocument((current) => ({
          ...current,
          layers: change.layers as Layer[],
          revision: current.revision + 1,
        }), false);
        setPaintRevision((revision) => revision + 1);
      })
      .on("broadcast", { event: "layout" }, ({ payload }) => {
        if (!payload || typeof payload !== "object") return;
        const change = payload as Record<string, unknown>;
        if (change.ownerId === userId || !["page-rtl", "page-ltr", "webtoon"].includes(String(change.layout))) return;
        const layout = change.layout as StudioDocument["layout"];
        const width = layout === "webtoon" ? 800 : 760;
        const height = layout === "webtoon" ? 1280 : 1076;
        updateDocument((current) => ({
          ...current,
          layout,
          width,
          height,
          panels: panelsAtCursor(width, height, current.commands.slice(0, current.cursor)),
          revision: current.revision + 1,
        }), false);
        setPaintRevision((revision) => revision + 1);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void channel.track({ userId, displayName }).then(
            (result) => { if (result === "error") setImportError("Could not share your presence in this studio."); },
            (reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not share your presence in this studio."),
          );
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setImportError("Realtime collaboration is unavailable. Your local draft is still being saved.");
        }
      });
    return () => {
      realtimeChannel.current = null;
      void channel.unsubscribe();
      setRemoteCursors([]);
    };
  }, [displayName, hydrated, pageId, projectId, updateDocument, userId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const local = await loadStudioDocument(pageId);
      let saved = local && isStudioDocumentSnapshot(local, pageId) ? local : undefined;
      if (!saved) {
        try {
          const { data, error } = await createClient().from("studio_documents").select("document").eq("page_id", pageId).maybeSingle();
          if (error) setImportError("The shared canvas could not be loaded. A local draft is still available.");
          else if (data && isStudioDocumentSnapshot(data.document, pageId)) saved = data.document;
        } catch (reason) {
          setImportError(reason instanceof Error ? reason.message : "The shared canvas could not be loaded. A local draft is still available.");
        }
      }
      if (!active) return;
      if (saved) {
        updateDocument(() => saved, false);
        setPaintRevision((revision) => revision + 1);
        hasLocalDocumentRef.current = true;
        const firstEditable = saved.layers.find((layer) => !layer.locked);
        if (firstEditable) setActiveLayerId(firstEditable.id);
      }
      savedDocumentRef.current = true;
      setHydrated(true);
      setSaveState("Saved to browser");
    })().catch((reason: unknown) => {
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

  useEffect(() => {
    if (!hydrated) return;
    const interval = window.setInterval(() => {
      let snapshot = document;
      const points = activeStroke.current;
      const layerId = activeLayerId;
      if (pointerId.current !== null && points.length && layerId) {
        const partial: StrokeCommand = {
          type: "stroke",
          id: activeStrokeId.current,
          ownerId: userId,
          layerId,
          color,
          size: brushSize,
          opacity: brushOpacity / 100,
          erase: tool === "eraser",
          preset: tool === "eraser" ? brushPreset === "soft-eraser" ? "soft-eraser" : "hard-eraser" : brushPreset,
          points: [...points],
        };
        const commands = document.commands.slice(0, document.cursor);
        snapshot = { ...document, commands: [...commands, partial], cursor: commands.length + 1 };
      }
      void saveStudioDocument(snapshot).then(
        () => setSaveState("Saved to browser"),
        (reason: unknown) => setSaveState(reason instanceof Error ? reason.message : "Could not save this browser draft"),
      );
    }, 5000);
    return () => window.clearInterval(interval);
  }, [activeLayerId, brushOpacity, brushPreset, brushSize, color, document, hydrated, tool, userId]);

  useEffect(() => {
    if (!hydrated || !document.revision || !editable) return;
    const timeout = window.setTimeout(() => {
      const client = createClient();
      const rows = document.layers.map((layer, position) => ({
        page_id: pageId,
        layer_key: layer.id,
        name: layer.name,
        position,
        document: { layer, commands: document.commands.filter((command) => command.layerId === layer.id) },
        updated_by: userId,
      }));
      void client.from("layers").upsert(rows, { onConflict: "page_id,layer_key" }).then(
        ({ error }) => {
          if (error) setImportError("The live layer snapshot could not be uploaded. Your browser draft is still safe.");
        },
        (reason: unknown) => setImportError(reason instanceof Error ? reason.message : "The live layer snapshot could not be uploaded."),
      );
      void client.from("studio_documents").upsert({ page_id: pageId, document, updated_by: userId }, { onConflict: "page_id" }).then(
        ({ error }) => {
          if (error) setImportError("The shared canvas snapshot could not be uploaded. Your browser draft is still safe.");
        },
        (reason: unknown) => setImportError(reason instanceof Error ? reason.message : "The shared canvas snapshot could not be uploaded."),
      );
    }, 900);
    return () => window.clearTimeout(timeout);
  }, [document, editable, hydrated, pageId, userId]);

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
        if (command.type === "stroke") {
          smoothStroke(context, command, layersRef.current.find((layer) => layer.id === command.layerId)?.alphaLocked);
        }
        else if (command.type === "bubble") drawBubble(context, command);
        else if (command.type === "image") {
          let image = assetImages.current.get(command.assetId);
          if (!image) {
            let blob = dbAssets.current.get(command.assetId) ?? await loadStudioAsset(command.assetId);
            if (!blob && command.assetId === `initial:${pageId}` && initialImageUrl) {
              const response = await fetch(initialImageUrl);
              if (!response.ok) throw new Error("Could not reload the saved artwork for this device.");
              blob = await response.blob();
              await saveStudioAsset(command.assetId, blob);
              dbAssets.current.set(command.assetId, blob);
            }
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
      for (let index = 0; index < layersRef.current.length; index += 1) {
        const layer = layersRef.current[index];
        if (!layer.clipped || index + 1 >= layersRef.current.length) continue;
        const clippedCanvas = canvases.get(layer.id);
        const baseCanvas = canvases.get(layersRef.current[index + 1].id);
        const clippedContext = clippedCanvas?.getContext("2d");
        if (clippedContext && baseCanvas) {
          clippedContext.globalCompositeOperation = "destination-in";
          clippedContext.drawImage(baseCanvas, 0, 0);
          clippedContext.globalCompositeOperation = "source-over";
        }
      }
    })().catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not render a local canvas asset."));
  }, [clipId, document.height, document.width, initialImageUrl, pageId]);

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
      const command: ImageCommand = { type: "image", id: crypto.randomUUID(), ownerId: userId, layerId, assetId, x: 0, y: 0, width: currentDocument.width, height: currentDocument.height };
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
  }, [hydrated, initialImageUrl, pageId, studioStore, updateDocument, userId]);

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

  const pointFromEvent = (event: { clientX: number; clientY: number; pointerType: string; pressure: number; tiltX: number; tiltY: number }): StrokePoint => {
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();
    if (!stage || !rect) return { x: 0, y: 0, pressure: 0.5, tiltX: 0, tiltY: 0 };
    const radians = (viewTransform.rotation * Math.PI) / 180;
    const dx = (event.clientX - (rect.left + rect.width / 2)) / viewTransform.zoom;
    const dy = (event.clientY - (rect.top + rect.height / 2)) / viewTransform.zoom;
    const localX = dx * Math.cos(radians) + dy * Math.sin(radians) + stage.offsetWidth / 2;
    const localY = -dx * Math.sin(radians) + dy * Math.cos(radians) + stage.offsetHeight / 2;
    const pressure = event.pointerType === "mouse" ? (event.pressure || 0.5) : event.pressure || 0.5;
    return {
      x: localX * (document.width / stage.offsetWidth),
      y: localY * (document.height / stage.offsetHeight),
      pressure,
      tiltX: event.tiltX,
      tiltY: event.tiltY,
    };
  };

  const sendStrokePacket = (points: StrokePoint[], finished: boolean) => {
    if (!activeStrokeId.current) return;
    broadcast("stroke", {
      strokeId: activeStrokeId.current,
      ownerId: userId,
      displayName,
      layerId: activeLayerId,
      points,
      color,
      size: brushSize,
      opacity: brushOpacity / 100,
      erase: tool === "eraser",
      preset: tool === "eraser" ? brushPreset === "soft-eraser" ? "soft-eraser" : "hard-eraser" : brushPreset,
      finished,
    } satisfies StrokePacket);
  };

  const getGesture = (points: Point2D[]): Omit<GestureStart, "pan" | "zoom" | "rotation"> => {
    const [first, second] = points;
    return {
      distance: Math.hypot(second.x - first.x, second.y - first.y),
      angle: Math.atan2(second.y - first.y, second.x - first.x),
      midpoint: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
    };
  };

  const splitPanel = (point: StrokePoint) => {
    const current = studioStore.getState().pages[pageId];
    const target = current.panels.find((panel) => point.x > panel.x && point.x < panel.x + panel.width && point.y > panel.y && point.y < panel.y + panel.height);
    if (!target) return;
    const command: PanelSplitCommand = { type: "panel-split", id: crypto.randomUUID(), ownerId: userId, layerId: "panels", panelId: target.id, axis: knifeAxis, coordinate: knifeAxis === "vertical" ? point.x : point.y, gutter: gutterSpacing };
    const panels = splitPanels(current.panels, command);
    if (panels === current.panels) return;
    updateDocument(() => ({ ...appendCommand(current, command), panels }));
    broadcast("command", command);
  };

  const drawPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (editable && event.timeStamp - lastRealtimeAt.current >= 16) {
      const point = pointFromEvent(event);
      broadcast("cursor", { userId, displayName, x: point.x / document.width, y: point.y / document.height });
      lastRealtimeAt.current = event.timeStamp;
    }
    const tracked = activePointers.current.get(event.pointerId);
    if (tracked) {
      tracked.point = { x: event.clientX, y: event.clientY };
      if (Math.hypot(tracked.point.x - tracked.start.x, tracked.point.y - tracked.start.y) > 10) tapGesture.current.moved = true;
    }
    if (activePointers.current.size >= 2 && gestureStart.current) {
      const points = [...activePointers.current.values()].slice(0, 2).map((entry) => entry.point);
      const gesture = getGesture(points);
      const origin = gestureStart.current;
      const angleDelta = ((gesture.angle - origin.angle) * 180) / Math.PI;
      setViewTransform({
        x: origin.pan.x + gesture.midpoint.x - origin.midpoint.x,
        y: origin.pan.y + gesture.midpoint.y - origin.midpoint.y,
        zoom: Math.min(4, Math.max(0.35, origin.zoom * (gesture.distance / Math.max(1, origin.distance)))),
        rotation: origin.rotation + angleDelta,
      });
      return;
    }
    if (pointerDown && pointerId.current === event.pointerId && tool === "knife") {
      const start = knifeStart.current;
      const point = pointFromEvent(event);
      if (start) {
        setPanelDraft({
          id: "panel-preview",
          x: Math.min(start.x, point.x),
          y: Math.min(start.y, point.y),
          width: Math.abs(start.x - point.x),
          height: Math.abs(start.y - point.y),
        });
      }
      return;
    }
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
      pendingStrokePoints.current.push(point);
      if (previous) {
        context.beginPath();
        context.moveTo(previous.x, previous.y);
        context.lineTo(point.x, point.y);
        context.lineWidth = Math.max(0.45, brushSize * (0.24 + point.pressure * 0.76));
        context.lineCap = "round";
        context.strokeStyle = color;
        context.globalCompositeOperation = activeLayer.alphaLocked ? "source-atop" : tool === "eraser" ? "destination-out" : "source-over";
        context.globalAlpha = tool === "eraser" && brushPreset === "soft-eraser" ? brushOpacity / 100 * 0.3 : brushOpacity / 100;
        if (brushPreset === "sketch-pencil") context.globalAlpha *= 0.48;
        context.stroke();
        context.globalAlpha = 1;
        context.globalCompositeOperation = "source-over";
      }
      lastPoint.current = point;
    }
    if (pendingStrokePoints.current.length && event.timeStamp - lastStrokeBroadcastAt.current >= 16) {
      sendStrokePacket(pendingStrokePoints.current, false);
      pendingStrokePoints.current = [];
      lastStrokeBroadcastAt.current = event.timeStamp;
    }
  };

  const beginPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" && activePen.current) return;
    if (event.pointerType === "pen") {
      activePen.current = true;
      const touchIds = [...activePointers.current.entries()].filter(([, pointer]) => pointer.pointerType === "touch").map(([id]) => id);
      for (const id of touchIds) {
        if (event.currentTarget.hasPointerCapture(id)) event.currentTarget.releasePointerCapture(id);
        activePointers.current.delete(id);
      }
      if (pointerId.current !== null && touchIds.includes(pointerId.current)) {
        pointerId.current = null;
        activePointerSurface.current = null;
        activeStroke.current = [];
        pendingStrokePoints.current = [];
        setPointerDown(false);
        setPaintRevision((revision) => revision + 1);
      }
      gestureStart.current = null;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = { x: event.clientX, y: event.clientY };
    const wasEmpty = activePointers.current.size === 0;
    activePointers.current.set(event.pointerId, { point, start: point, pointerType: event.pointerType });
    if (wasEmpty) tapGesture.current = { startedAt: event.timeStamp, maxPointers: 1, moved: false };
    else tapGesture.current.maxPointers = Math.max(tapGesture.current.maxPointers, activePointers.current.size);
    if (activePointers.current.size >= 2) {
      if (pointerId.current !== null && activePointerSurface.current?.hasPointerCapture(pointerId.current)) {
        activePointerSurface.current.releasePointerCapture(pointerId.current);
      }
      pointerId.current = null;
      activePointerSurface.current = null;
      activeStroke.current = [];
      lastPoint.current = null;
      knifeStart.current = null;
      setPanelDraft(null);
      setPointerDown(false);
      setPaintRevision((revision) => revision + 1);
      const gesture = getGesture([...activePointers.current.values()].slice(0, 2).map((entry) => entry.point));
      gestureStart.current = { ...gesture, pan: { x: viewTransform.x, y: viewTransform.y }, zoom: viewTransform.zoom, rotation: viewTransform.rotation };
      return;
    }
    if (!editable) return;
    const strokePoint = pointFromEvent(event);
    if (tool === "eyedropper") {
      const p = strokePoint;
      const source = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${activeLayerId}"]`);
      const pixel = source?.getContext("2d")?.getImageData(Math.max(0, Math.min(source.width - 1, Math.round(p.x))), Math.max(0, Math.min(source.height - 1, Math.round(p.y))), 1, 1).data;
      if (pixel?.[3]) setColor(`#${[pixel[0], pixel[1], pixel[2]].map((value) => value.toString(16).padStart(2, "0")).join("")}`);
      activePointers.current.delete(event.pointerId);
      if (activePointerSurface.current?.hasPointerCapture(event.pointerId)) activePointerSurface.current.releasePointerCapture(event.pointerId);
      return;
    }
    if (tool === "bubble") {
      createBubble(bubbleText || "Add dialogue", { x: strokePoint.x, y: strokePoint.y });
      return;
    }
    if (tool === "knife") {
      pointerId.current = event.pointerId;
      activePointerSurface.current = event.currentTarget;
      knifeStart.current = strokePoint;
      setPointerDown(true);
      setPanelDraft({ id: "panel-preview", x: strokePoint.x, y: strokePoint.y, width: 0, height: 0 });
      return;
    }
    if (!activeLayer || activeLayer.locked) return;
    if (activeLayer.alphaLocked && tool === "eraser") {
      setImportError("Turn off alpha lock to erase this layer.");
      return;
    }
    pointerId.current = event.pointerId;
    activePointerSurface.current = event.currentTarget;
    activeStrokeId.current = crypto.randomUUID();
    pendingStrokePoints.current = [strokePoint];
    lastStrokeBroadcastAt.current = event.timeStamp;
    setPointerDown(true);
    activeStroke.current = [strokePoint];
    lastPoint.current = strokePoint;
    const canvas = layerHostRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${activeLayer.id}"]`);
    const context = canvas?.getContext("2d");
    if (context) {
      context.beginPath();
      context.arc(strokePoint.x, strokePoint.y, Math.max(0.5, brushSize * strokePoint.pressure / 2), 0, Math.PI * 2);
      context.globalCompositeOperation = activeLayer.alphaLocked ? "source-atop" : tool === "eraser" ? "destination-out" : "source-over";
      context.globalAlpha = brushOpacity / 100;
      context.fillStyle = color;
      context.fill();
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    }
  };

  const endPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const tracked = activePointers.current.get(event.pointerId);
    if (tracked && Math.hypot(event.clientX - tracked.start.x, event.clientY - tracked.start.y) > 10) tapGesture.current.moved = true;
    const wasDrawingPointer = pointerId.current === event.pointerId;
    const wasKnifePointer = wasDrawingPointer && tool === "knife";
    if (wasKnifePointer) {
      const start = knifeStart.current;
      const end = pointFromEvent(event);
      if (start && event.type !== "pointercancel") {
        const coordinate = knifeAxis === "vertical" ? (start.x + end.x) / 2 : (start.y + end.y) / 2;
        splitPanel({ ...end, x: knifeAxis === "vertical" ? coordinate : end.x, y: knifeAxis === "horizontal" ? coordinate : end.y });
      }
      knifeStart.current = null;
      setPanelDraft(null);
      pointerId.current = null;
      activePointerSurface.current = null;
      setPointerDown(false);
    }
    if (wasDrawingPointer && !wasKnifePointer) {
      const points = activeStroke.current;
      const layer = activeLayer;
      if (layer && points.length) {
      sendStrokePacket(pendingStrokePoints.current, true);
      const command: StrokeCommand = {
        type: "stroke", id: activeStrokeId.current, ownerId: userId, layerId: layer.id, color, size: brushSize, erase: tool === "eraser",
        preset: tool === "eraser" ? brushPreset === "soft-eraser" ? "soft-eraser" : "hard-eraser" : brushPreset,
        opacity: brushOpacity / 100,
        points,
      };
      updateDocument((current) => {
        const updated = appendCommand(current, command);
        const strokeCount = updated.commands.reduce((count, entry) => count + Number(entry.type === "stroke"), 0);
        if (strokeCount <= STROKE_HISTORY_LIMIT) return updated;
        const oldestStroke = updated.commands.findIndex((entry) => entry.type === "stroke");
        return {
          ...updated,
          commands: updated.commands.filter((_, index) => index !== oldestStroke),
          cursor: Math.max(0, updated.cursor - Number(oldestStroke < updated.cursor)),
        };
      });
      setPaintRevision((revision) => revision + 1);
      }
      activeStroke.current = [];
      pendingStrokePoints.current = [];
      activeStrokeId.current = "";
      lastPoint.current = null;
      pointerId.current = null;
      activePointerSurface.current = null;
      setPointerDown(false);
    }
    activePointers.current.delete(event.pointerId);
    if (tracked?.pointerType === "pen") activePen.current = false;
    if (activePointers.current.size >= 2) {
      const gesture = getGesture([...activePointers.current.values()].slice(0, 2).map((entry) => entry.point));
      gestureStart.current = { ...gesture, pan: { x: viewTransform.x, y: viewTransform.y }, zoom: viewTransform.zoom, rotation: viewTransform.rotation };
    } else gestureStart.current = null;
    if (activePointers.current.size === 0) {
      const { startedAt, maxPointers, moved } = tapGesture.current;
      if (!moved && event.timeStamp - startedAt < 320) {
        if (editable && maxPointers === 2) travelHistory(-1);
        if (editable && maxPointers >= 3) travelHistory(1);
      }
    }
  };

  const travelHistory = useCallback((direction: -1 | 1) => {
    const current = studioStore.getState().pages[pageId];
    const activeCommands = current.commands.slice(0, current.cursor);
    const personalIndex = direction < 0
      ? activeCommands.findLastIndex((command) => command.ownerId === userId && !command.undone)
      : activeCommands.findLastIndex((command) => command.ownerId === userId && command.undone);
    if (personalIndex >= 0) {
      const command = current.commands[personalIndex];
      if (command.id) broadcast("undo", { ownerId: userId, commandId: command.id, undone: direction < 0 });
      updateDocument(() => ({
        ...current,
        commands: current.commands.map((command, index) => index === personalIndex ? { ...command, undone: direction < 0 } : command),
        panels: panelsAtCursor(current.width, current.height, current.commands.slice(0, current.cursor).map((command, index) => index === personalIndex ? { ...command, undone: direction < 0 } : command)),
        revision: current.revision + 1,
      }));
      setPaintRevision((revision) => revision + 1);
      return;
    }
    if (current.commands.some((command) => command.ownerId)) return;
    const cursor = Math.max(0, Math.min(current.commands.length, current.cursor + direction));
    if (cursor === current.cursor) return;
    updateDocument(() => ({
      ...current,
      cursor,
      panels: panelsAtCursor(current.width, current.height, current.commands.slice(0, cursor)),
      revision: current.revision + 1,
    }));
    setPaintRevision((revision) => revision + 1);
  }, [broadcast, pageId, studioStore, updateDocument, userId]);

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
    const nextLayers = layers.map((layer) => layer.id === id ? { ...layer, ...change } : layer);
    updateDocument((current) => ({ ...current, layers: nextLayers, revision: current.revision + 1 }));
    setPaintRevision((revision) => revision + 1);
    broadcast("layer-state", { ownerId: userId, layers: nextLayers });
    if (typeof change.locked === "boolean") broadcast("layer-lock", { layerId: id, ownerId: userId, locked: change.locked });
  };

  const addLayer = () => {
    const layer: Layer = {
      id: `layer-${crypto.randomUUID()}`,
      name: `Layer ${layers.length + 1}`,
      kind: "raster",
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: "normal",
    };
    updateDocument((current) => ({ ...current, layers: [layer, ...current.layers], revision: current.revision + 1 }));
    broadcast("layer-state", { ownerId: userId, layers: [layer, ...layers] });
    setActiveLayerId(layer.id);
  };

  const duplicateLayer = (id: string) => {
    const source = layers.find((layer) => layer.id === id);
    if (!source) return;
    const duplicateId = `layer-${crypto.randomUUID()}`;
    const duplicate: Layer = { ...source, id: duplicateId, name: `${source.name} copy`, locked: false };
    updateDocument((current) => {
      const visibleCommands = current.commands.slice(0, current.cursor).filter(
        (command): command is Exclude<CanvasCommand, PanelSplitCommand> => command.layerId === id && command.type !== "panel-split",
      );
      const commands = [
        ...current.commands.slice(0, current.cursor),
        ...visibleCommands.map((command) => ({ ...command, id: crypto.randomUUID(), ownerId: userId, layerId: duplicateId })),
      ];
      return {
        ...current,
        layers: [duplicate, ...current.layers],
        commands,
        cursor: commands.length,
        revision: current.revision + 1,
      };
    });
    broadcast("layer-state", { ownerId: userId, layers: [duplicate, ...layers] });
    setActiveLayerId(duplicateId);
  };

  const deleteLayer = (id: string) => {
    if (layers.length <= 1) return;
    const nextActive = layers.find((layer) => layer.id !== id)?.id ?? layers[0].id;
    void createClient().from("layers").delete().eq("page_id", pageId).eq("layer_key", id).then(
      ({ error }) => { if (error) setImportError("The deleted layer could not be removed from the shared snapshot."); },
      (reason: unknown) => setImportError(reason instanceof Error ? reason.message : "The deleted layer could not be removed from the shared snapshot."),
    );
    updateDocument((current) => {
      const commands = current.commands.filter((command) => command.layerId !== id);
      const cursor = current.commands.slice(0, current.cursor).filter((command) => command.layerId !== id).length;
      return { ...current, layers: current.layers.filter((layer) => layer.id !== id), commands, cursor, revision: current.revision + 1 };
    });
    broadcast("layer-state", { ownerId: userId, layers: layers.filter((layer) => layer.id !== id) });
    if (activeLayerId === id) setActiveLayerId(nextActive);
  };

  const moveLayer = (id: string, targetIndex: number) => {
    const from = layers.findIndex((layer) => layer.id === id);
    const target = Math.max(0, Math.min(layers.length - 1, targetIndex));
    if (from >= 0 && from !== target) {
      const nextLayers = [...layers];
      const [moved] = nextLayers.splice(from, 1);
      nextLayers.splice(target, 0, moved);
      broadcast("layer-state", { ownerId: userId, layers: nextLayers });
    }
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
        id: crypto.randomUUID(),
        ownerId: userId,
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
      id: crypto.randomUUID(),
      ownerId: userId,
      layerId: layer.id,
      text: text.trim(),
      shape: bubbleShape,
      x: Math.max(6, Math.min(document.width - 280, point.x)),
      y: Math.max(6, Math.min(document.height - 120, point.y)),
      tailX: Math.max(6, Math.min(document.width - 6, point.x + 55)),
      tailY: Math.min(document.height - 4, point.y + 112),
    };
    updateDocument((current) => appendCommand(current, command));
    broadcast("command", command);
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
        id: crypto.randomUUID(),
        ownerId: userId,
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
    context.lineWidth = panelBorder * scale;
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
    const width = layout === "webtoon" ? 800 : 760;
    const height = layout === "webtoon" ? 1280 : 1076;
    updateDocument((current) => ({
      ...current,
      layout,
      width,
      height,
      panels: panelsAtCursor(width, height, current.commands.slice(0, current.cursor)),
      revision: current.revision + 1,
    }));
    broadcast("layout", { ownerId: userId, layout });
  };

  const closeWorkspace = async () => {
    try {
      await saveStudioDocument(document);
      setSaveState("Saved to browser");
      onClose();
      return true;
    } catch (reason) {
      setSaveState(reason instanceof Error ? reason.message : "Could not save this browser draft");
      return false;
    }
  };

  return (
    <div className="studio-canvas-workspace" data-project-id={projectId} role="dialog" aria-modal="true" aria-label="Layered canvas workspace">
      <header className="studio-workspace-header studio-mobile-topbar">
        <div className="studio-workspace-title"><button type="button" className="tool-button" onClick={() => void closeWorkspace()} aria-label="Back to studio"><X size={17} /></button><strong>Canvas</strong><span className="studio-workspace-save">{saveState}</span></div>
        <div className="studio-mobile-top-actions">
          <button type="button" className="tool-button" onClick={() => travelHistory(-1)} disabled={!editable || !canUndo} aria-label="Undo"><Undo2 size={17} /></button>
          <button type="button" className="tool-button" onClick={() => travelHistory(1)} disabled={!editable || !canRedo} aria-label="Redo"><Redo2 size={17} /></button>
          <div className="studio-collaborator-avatars" aria-label="Active collaborators">
            {remoteCursors.slice(0, 2).map((cursor) => <span className="studio-self-avatar" key={cursor.userId} title={cursor.displayName}>{cursor.displayName.slice(0, 1).toUpperCase()}</span>)}
            <span className="studio-self-avatar is-you" aria-label={`You are drawing as ${displayName}`}>{displayName.slice(0, 1).toUpperCase()}</span>
          </div>
          <button type="button" className="button button-accent button-small" onClick={() => setSheet("export")}><Download size={14} /><span>Export</span></button>
        </div>
      </header>
      <div className="studio-workspace-tools">
        <div className="tool-group">
          <button type="button" className={`tool-button${tool === "brush" ? " selected" : ""}`} onClick={() => setTool("brush")} disabled={!editable} aria-label="Brush"><Brush size={16} /></button>
          <button type="button" className={`tool-button${tool === "eraser" ? " selected" : ""}`} onClick={() => { setTool("eraser"); setBrushPreset("hard-eraser"); }} disabled={!editable} aria-label="Eraser"><Eraser size={16} /></button>
          <button type="button" className={`tool-button${tool === "eyedropper" ? " selected" : ""}`} onClick={() => setTool("eyedropper")} disabled={!editable} aria-label="Eyedropper"><Eye size={16} /></button>
          <button type="button" className={`tool-button${tool === "bubble" ? " selected" : ""}`} onClick={() => setTool("bubble")} disabled={!editable} aria-label="Speech bubble"><MessageCircle size={16} /></button>
          <button type="button" className={`tool-button${tool === "knife" ? " selected" : ""}`} onClick={() => setTool("knife")} disabled={!editable} aria-label="Panel knife"><Scissors size={16} /></button>
          {tool === "knife" && <select aria-label="Panel split direction" value={knifeAxis} onChange={(event) => setKnifeAxis(event.target.value as "vertical" | "horizontal")}><option value="vertical">Vertical split</option><option value="horizontal">Horizontal split</option></select>}
          <span className="toolbar-divider" />
          <button type="button" className="tool-button" onClick={() => travelHistory(-1)} disabled={!editable || !canUndo} aria-label="Undo"><Undo2 size={16} /></button>
          <button type="button" className="tool-button" onClick={() => travelHistory(1)} disabled={!editable || !canRedo} aria-label="Redo"><Redo2 size={16} /></button>
          <input aria-label="Brush color" type="color" value={color} onChange={(event) => setColor(event.target.value)} disabled={!editable} />
          <select aria-label="Brush preset" value={brushPreset} onChange={(event) => chooseBrushPreset(event.target.value as NonNullable<StrokeCommand["preset"]>)} disabled={!editable}>
            <option value="g-pen">G-Pen</option><option value="maru-pen">Maru-Pen</option><option value="sketch-pencil">Sketch Pencil</option><option value="hard-eraser">Hard Eraser</option><option value="soft-eraser">Soft Eraser</option>
          </select>
          <label className="studio-range">Size<input aria-label="Brush size" type="range" min="1" max="36" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} disabled={!editable} /></label>
          <label className="studio-range">Opacity<input aria-label="Brush opacity" type="range" min="1" max="100" value={brushOpacity} onChange={(event) => setBrushOpacity(Number(event.target.value))} disabled={!editable} /></label>
          <label className="studio-range">Stabilizer<input aria-label="Brush stabilizer" type="range" min="0" max="85" value={stabilizer} onChange={(event) => setStabilizer(Number(event.target.value))} disabled={!editable} /></label>
          <label className="tool-button upload-tool" title="Import image"><ImagePlus size={16} /><input type="file" accept="image/*" onChange={(event) => void addImage(event)} disabled={!editable} /></label>
        </div>
        <div className="tool-group studio-workspace-actions">
          <select aria-label="Canvas template" value={document.layout} onChange={(event) => setLayout(event.target.value as StudioDocument["layout"])}>
            <option value="page-rtl">Manga page · B4</option><option value="page-ltr">Manga page · B4 (LTR)</option><option value="webtoon">Webtoon · 800 × 1280</option>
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
          <div className={`studio-artboard${document.layout === "webtoon" ? " is-webtoon" : ""}${document.layout === "page-rtl" ? " is-rtl" : ""}`} ref={stageRef} style={{ transform: `translate(${viewTransform.x}px, ${viewTransform.y}px) rotate(${viewTransform.rotation}deg) scale(${viewTransform.zoom})` }}>
            <div className="studio-artboard-layers" ref={layerHostRef} />
            <svg className="studio-panel-overlay" viewBox={`0 0 ${document.width} ${document.height}`} preserveAspectRatio="none" aria-hidden="true">
              <defs><clipPath id={clipId} clipPathUnits="objectBoundingBox">{document.panels.map((panel) => <rect key={`clip-${panel.id}`} x={panel.x / document.width} y={panel.y / document.height} width={panel.width / document.width} height={panel.height / document.height} />)}</clipPath></defs>
              {document.panels.map((panel) => <rect key={panel.id} x={panel.x} y={panel.y} width={panel.width} height={panel.height} fill="none" stroke="#262832" strokeWidth={panelBorder} vectorEffect="non-scaling-stroke" />)}
              {panelDraft && <rect x={panelDraft.x} y={panelDraft.y} width={panelDraft.width} height={panelDraft.height} fill="rgb(200 117 90 / 12%)" stroke="#c8755a" strokeWidth="3" strokeDasharray="9 6" vectorEffect="non-scaling-stroke" />}
            </svg>
            <div
              className={`studio-pointer-surface tool-${tool}`}
              onPointerDown={beginPointer}
              onPointerMove={drawPointerMove}
              onPointerUp={endPointer}
              onPointerCancel={endPointer}
              onDragOver={editable ? (event) => event.preventDefault() : undefined}
              onDrop={editable ? dropDialogue : undefined}
              aria-label={editable ? "Layered drawing canvas" : "Layered drawing canvas, view only"}
            />
            <div className="studio-remote-cursors" aria-hidden="true">{remoteCursors.map((cursor) => <span key={cursor.userId} style={{ left: `${cursor.x * 100}%`, top: `${cursor.y * 100}%` }}><i />{cursor.displayName}</span>)}</div>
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
            onAdd={addLayer}
            onDuplicate={duplicateLayer}
            onDelete={deleteLayer}
            thumbnailVersion={paintRevision}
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
      <aside className="studio-mobile-adjusters" aria-label="Quick brush controls">
        <label><span>Size</span><input aria-label="Quick brush size" type="range" min="1" max="36" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} disabled={!editable} /><b>{brushSize}</b></label>
        <label><span>Opacity</span><input aria-label="Quick brush opacity" type="range" min="1" max="100" value={brushOpacity} onChange={(event) => setBrushOpacity(Number(event.target.value))} disabled={!editable} /><b>{brushOpacity}%</b></label>
      </aside>
      <nav className="studio-mobile-dock" aria-label="Canvas tools">
        <button type="button" className={tool === "brush" ? "is-selected" : ""} onClick={() => setTool("brush")} aria-label="Brush"><Brush size={19} /><span>Brush</span></button>
        <button type="button" className={tool === "eraser" ? "is-selected" : ""} onClick={() => { setTool("eraser"); setBrushPreset("hard-eraser"); }} aria-label="Eraser"><Eraser size={19} /><span>Eraser</span></button>
        <button type="button" className={tool === "eyedropper" ? "is-selected" : ""} onClick={() => setTool("eyedropper")} aria-label="Eyedropper"><Eye size={19} /><span>Pick</span></button>
        <button type="button" onClick={() => setSheet(sheet === "color" ? null : "color")} aria-label="Color"><span className="studio-dock-color" style={{ backgroundColor: color }} /><span>Color</span></button>
        <button type="button" className={tool === "knife" ? "is-selected" : ""} onClick={() => { setTool("knife"); setSheet("panels"); }} aria-label="Panel cutter"><Scissors size={19} /><span>Panels</span></button>
        <button type="button" className={tool === "bubble" ? "is-selected" : ""} onClick={() => { setTool("bubble"); setSheet("brush"); }} aria-label="Speech bubble"><MessageCircle size={19} /><span>Bubble</span></button>
        <button type="button" onClick={() => setSheet(sheet === "layers" ? null : "layers")} aria-label="Open layers"><Layers3 size={19} /><span>Layers</span></button>
      </nav>
      {sheet && <section className="studio-mobile-sheet" aria-label={`${sheet} controls`}>
        <button className="studio-sheet-handle" type="button" aria-label="Drag down to close settings" onPointerDown={(event) => { sheetDragStart.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerUp={(event) => {
          const start = sheetDragStart.current;
          sheetDragStart.current = null;
          if (start !== null && event.clientY - start > 24) setSheet(null);
          else if (start !== null && Math.abs(event.clientY - start) < 8) setSheet(null);
        }}><span /></button>
        <header><strong>{sheet === "color" ? "Color" : sheet === "brush" ? "Brush & bubbles" : sheet === "layers" ? "Layers" : sheet === "panels" ? "Panel cutter" : "Export & publish"}</strong><button type="button" className="tool-button" onClick={() => setSheet(null)} aria-label="Close sheet"><X size={17} /></button></header>
        {sheet === "color" && <div className="studio-sheet-content studio-color-sheet">
          <label>Color<input type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label>
          <div className="studio-color-swatches">{["#17191f", "#c84c4c", "#e7a443", "#4b8c71", "#4777b7", "#8d62a8", "#f4f0e9"].map((swatch) => <button key={swatch} type="button" style={{ backgroundColor: swatch }} onClick={() => setColor(swatch)} aria-label={`Set color ${swatch}`} />)}</div>
        </div>}
        {sheet === "brush" && <div className="studio-sheet-content">
          <label className="studio-sheet-field">Brush preset<select value={brushPreset} onChange={(event) => chooseBrushPreset(event.target.value as NonNullable<StrokeCommand["preset"]>)}><option value="g-pen">G-Pen · tapered ink</option><option value="maru-pen">Maru-Pen · fine detail</option><option value="sketch-pencil">Sketch Pencil · graphite</option><option value="hard-eraser">Hard Eraser</option><option value="soft-eraser">Soft Eraser</option></select></label>
          <label className="studio-sheet-field">Stabilization · {stabilizer}%<input type="range" min="0" max="100" value={stabilizer} onChange={(event) => setStabilizer(Number(event.target.value))} /></label>
          <label className="studio-sheet-field">Bubble text<input value={bubbleText} onChange={(event) => setBubbleText(event.target.value)} placeholder="Tap the canvas to place" /></label>
          <label className="studio-sheet-field">Bubble style<select value={bubbleShape} onChange={(event) => setBubbleShape(event.target.value as NonNullable<BubbleCommand["shape"]>)}><option value="oval">Oval speech</option><option value="thought">Thought</option><option value="shout">Shout</option></select></label>
          <p>Two fingers pan, zoom and rotate. Two-finger tap undoes; three-finger tap redoes.</p>
        </div>}
        {sheet === "panels" && <div className="studio-sheet-content">
          <p>Tap the page to split the panel at that point. Drag to pan the page with two fingers.</p>
          <label className="studio-sheet-field">Cut direction<select value={knifeAxis} onChange={(event) => setKnifeAxis(event.target.value as "vertical" | "horizontal")}><option value="vertical">Vertical</option><option value="horizontal">Horizontal</option></select></label>
          <label className="studio-sheet-field">Gutter spacing · {gutterSpacing}px<input type="range" min="0" max="24" value={gutterSpacing} onChange={(event) => setGutterSpacing(Number(event.target.value))} /></label>
          <label className="studio-sheet-field">Border thickness · {panelBorder}px<input type="range" min="1" max="12" value={panelBorder} onChange={(event) => setPanelBorder(Number(event.target.value))} /></label>
        </div>}
        {sheet === "layers" && <div className="studio-sheet-content studio-sheet-layers"><LayerManager layers={layers} activeLayerId={activeLayerId} disabled={!editable} onSelect={setActiveLayerId} onChange={updateLayer} onMove={moveLayer} onAdd={addLayer} onDuplicate={duplicateLayer} onDelete={deleteLayer} thumbnailVersion={paintRevision} /></div>}
        {sheet === "export" && <div className="studio-sheet-content studio-export-actions">
          <button type="button" onClick={() => void exportCanvas(2).catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not export PNG."))}><Download size={17} /> High-resolution PNG</button>
          <button type="button" onClick={() => void exportCanvas(2, false, "image/jpeg").catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not export JPG."))}><Download size={17} /> High-resolution JPG</button>
          <button type="button" onClick={() => void exportCanvas(1, true).catch((reason: unknown) => setImportError(reason instanceof Error ? reason.message : "Could not export webtoon slices."))}><Download size={17} /> Webtoon slices · 800 × 1280</button>
          <button type="button" className="button button-accent" disabled={!editable || savingArtwork} onClick={() => void saveArtwork()}>{savingArtwork ? "Saving…" : "Save page artwork"}</button>
          <button type="button" onClick={() => { void closeWorkspace().then((closed) => { if (closed) window.document.getElementById("publish-controls")?.scrollIntoView({ behavior: "smooth" }); }); }}>Continue to publish chapter</button>
        </div>}
      </section>}
      {importError && <p className="studio-workspace-error" role="alert">{importError}</p>}
      {showThree && <ThreeViewport onBake={addReferenceLayer} onImportAsset={importModelAsset} onClose={() => setShowThree(false)} />}
    </div>
  );
}
