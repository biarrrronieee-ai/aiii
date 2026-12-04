export type LayerKind = "raster" | "ink" | "tone" | "text" | "reference";
export type BlendMode = "normal" | "multiply" | "overlay";

export type Layer = {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendMode;
};

export type StrokePoint = {
  x: number;
  y: number;
  pressure: number;
  tiltX: number;
  tiltY: number;
};

export type StrokeCommand = {
  type: "stroke";
  layerId: string;
  color: string;
  size: number;
  erase: boolean;
  points: StrokePoint[];
};

export type BubbleCommand = {
  type: "bubble";
  layerId: string;
  text: string;
  x: number;
  y: number;
  tailX: number;
  tailY: number;
};

export type ImageCommand = {
  type: "image";
  layerId: string;
  assetId: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PanelRegion = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PanelSplitCommand = {
  type: "panel-split";
  layerId: "panels";
  panelId: string;
  axis: "vertical" | "horizontal";
  coordinate: number;
};

export type CanvasCommand = StrokeCommand | BubbleCommand | ImageCommand | PanelSplitCommand;

export type StudioAsset = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
};

export type StudioDocument = {
  id: string;
  width: number;
  height: number;
  layout: "page-rtl" | "page-ltr" | "webtoon";
  panels: PanelRegion[];
  layers: Layer[];
  assets: StudioAsset[];
  commands: CanvasCommand[];
  cursor: number;
  revision: number;
};

export const DEFAULT_LAYERS: Layer[] = [
  { id: "text", name: "Text & bubbles", kind: "text", visible: true, locked: false, opacity: 1, blendMode: "normal" },
  { id: "tone", name: "Screentone / fill", kind: "tone", visible: true, locked: false, opacity: 1, blendMode: "normal" },
  { id: "ink", name: "Vector ink", kind: "ink", visible: true, locked: false, opacity: 1, blendMode: "multiply" },
  { id: "sketch", name: "Raster sketch", kind: "raster", visible: true, locked: false, opacity: 1, blendMode: "normal" },
];

export function createStudioDocument(id: string): StudioDocument {
  return {
    id,
    width: 760,
    height: 1040,
    layout: "page-rtl",
    panels: [{ id: "panel-0", x: 18, y: 18, width: 724, height: 1004 }],
    layers: DEFAULT_LAYERS.map((layer) => ({ ...layer })),
    assets: [],
    commands: [],
    cursor: 0,
    revision: 0,
  };
}

export function appendCommand(document: StudioDocument, command: CanvasCommand): StudioDocument {
  const commands = document.commands.slice(0, document.cursor);
  commands.push(command);
  return {
    ...document,
    commands,
    cursor: commands.length,
    revision: document.revision + 1,
  };
}
