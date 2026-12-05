"use client";

import { useEffect, useRef } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Lock, Plus, Trash2, Unlock } from "lucide-react";
import type { BlendMode, Layer } from "@/lib/studio/model";

type Props = {
  layers: Layer[];
  activeLayerId: string;
  disabled?: boolean;
  onSelect: (id: string) => void;
  onChange: (id: string, change: Partial<Layer>) => void;
  onMove: (id: string, targetIndex: number) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  thumbnailVersion: number;
};

const blendModes: BlendMode[] = ["normal", "multiply", "screen", "overlay"];

function LayerThumbnail({ layer, thumbnailVersion }: { layer: Layer; thumbnailVersion: number }) {
  const thumbnailRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const source = window.document.querySelector<HTMLCanvasElement>(`canvas[data-layer-id="${CSS.escape(layer.id)}"]`);
    const target = thumbnailRef.current;
    const context = target?.getContext("2d");
    if (!source || !target || !context) return;
    context.clearRect(0, 0, target.width, target.height);
    const scale = Math.min(target.width / source.width, target.height / source.height);
    const width = source.width * scale;
    const height = source.height * scale;
    context.drawImage(source, (target.width - width) / 2, (target.height - height) / 2, width, height);
  }, [layer.id, layer.visible, layer.opacity, layer.blendMode, thumbnailVersion]);

  return <canvas className="studio-layer-thumbnail" width={36} height={46} ref={thumbnailRef} aria-hidden="true" />;
}

export function LayerManager({ layers, activeLayerId, disabled = false, onSelect, onChange, onMove, onAdd, onDuplicate, onDelete, thumbnailVersion }: Props) {
  return (
    <section className="studio-layer-manager" aria-label="Layer manager">
      <header><strong>Layers</strong><span>{layers.length}</span><button type="button" onClick={onAdd} disabled={disabled} aria-label="Add layer"><Plus size={15} /></button></header>
      <div className="studio-layer-list">
        {layers.map((layer, index) => (
          <div
            className={`studio-layer-row${layer.id === activeLayerId ? " is-active" : ""}`}
            key={layer.id}
            draggable={!disabled}
            onDragStart={(event) => event.dataTransfer.setData("text/studio-layer", layer.id)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const movedId = event.dataTransfer.getData("text/studio-layer");
              const from = layers.findIndex((entry) => entry.id === movedId);
              if (from >= 0 && from !== index) onMove(movedId, index);
            }}
          >
            <button type="button" className="studio-layer-name" onClick={() => onSelect(layer.id)} disabled={disabled}>
              <LayerThumbnail layer={layer} thumbnailVersion={thumbnailVersion} />
              <span className={`studio-layer-swatch layer-${layer.kind}`} />
              <span className="studio-layer-label">{layer.name}</span>
            </button>
            <div className="studio-layer-actions">
              <button type="button" aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`} onClick={() => onChange(layer.id, { visible: !layer.visible })} disabled={disabled}>
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              <button type="button" aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`} onClick={() => onChange(layer.id, { locked: !layer.locked })} disabled={disabled}>
                {layer.locked ? <Lock size={13} /> : <Unlock size={13} />}
              </button>
              <button type="button" aria-label={`Move ${layer.name} up`} onClick={() => onMove(layer.id, index - 1)} disabled={disabled || index === 0}><ArrowUp size={13} /></button>
              <button type="button" aria-label={`Move ${layer.name} down`} onClick={() => onMove(layer.id, index + 1)} disabled={disabled || index === layers.length - 1}><ArrowDown size={13} /></button>
              <button type="button" aria-label={`Duplicate ${layer.name}`} onClick={() => onDuplicate(layer.id)} disabled={disabled}><Copy size={13} /></button>
              <button type="button" aria-label={`Delete ${layer.name}`} onClick={() => onDelete(layer.id)} disabled={disabled || layers.length <= 1}><Trash2 size={13} /></button>
            </div>
            <label className="studio-layer-setting">Opacity
              <input aria-label={`${layer.name} opacity`} type="range" min="0" max="100" value={Math.round(layer.opacity * 100)} onChange={(event) => onChange(layer.id, { opacity: Number(event.target.value) / 100 })} disabled={disabled} />
              <span>{Math.round(layer.opacity * 100)}%</span>
            </label>
            <label className="studio-layer-setting">Blend
              <select aria-label={`${layer.name} blend mode`} value={layer.blendMode} onChange={(event) => onChange(layer.id, { blendMode: event.target.value as BlendMode })} disabled={disabled}>
                {blendModes.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
              </select>
            </label>
            <label className="studio-layer-toggle"><input type="checkbox" checked={Boolean(layer.alphaLocked)} onChange={(event) => onChange(layer.id, { alphaLocked: event.target.checked })} disabled={disabled} /> Alpha lock</label>
            <label className="studio-layer-toggle"><input type="checkbox" checked={Boolean(layer.clipped)} onChange={(event) => onChange(layer.id, { clipped: event.target.checked })} disabled={disabled || index === layers.length - 1} /> Clipping mask</label>
          </div>
        ))}
      </div>
    </section>
  );
}
