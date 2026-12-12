import { useState } from "react";
import { Button, Field, Range } from "../../app/ui";
import { InspectorNumber } from "../../app/InspectorNumber";
import { replaceLayerImage } from "../../lib/replace-layer-image";
import { frameAncestors } from "../../model/frames";
import { imageAdjustments } from "../../model/paints";
import { useEditorStore } from "../../model/store";
import type { ImageLayer, Slide } from "../../model/types";

export function ImageCrop({layer, slide}: {layer: ImageLayer; slide: Slide}) {
  const [replacementError, setReplacementError] = useState("");
  const assets = useEditorStore(state => state.assets);
  const patchLayer = (patch: Partial<ImageLayer>) => useEditorStore.getState().updateLayer(layer.id, patch);
  return (
    <div className="grid gap-2.5">
      {!layer.videoAssetId && <label className="flex items-center gap-2 text-xs">
        <img src={assets[layer.assetId]?.url} alt="" className="size-9 rounded object-cover" />
        <span className="relative rounded border border-[var(--border-base)] px-2 py-1 focus-within:ring-2">
          Replace image<input type="file" aria-label="Replace selected image" accept="image/*"
            disabled={[layer, ...frameAncestors(layer, new Map(slide.layers.map(item => [item.id, item])))].some(item => item.locked)}
            className="absolute inset-0 w-full cursor-pointer opacity-0" onChange={async event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              setReplacementError("");
              try { await replaceLayerImage(file, slide.id, layer.id); }
              catch { setReplacementError("Choose a supported image file."); }
            }} />
        </span>
      </label>}
      {replacementError && <span role="alert">{replacementError}</span>}
      <Field label={`Crop zoom ${(layer.crop.zoom ?? 1).toFixed(2)}×`}>
        <Range
          value={layer.crop.zoom}
          min={1}
          max={4}
          step={0.05}
          onChange={(zoom) => patchLayer({ crop: { ...layer.crop, zoom } })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={`Focus X ${Math.round(layer.crop.x * 100)}%`}>
          <Range
            value={layer.crop.x}
            min={0}
            max={1}
            step={0.01}
            onChange={(x) => patchLayer({ crop: { ...layer.crop, x } })}
          />
        </Field>
        <Field label={`Focus Y ${Math.round(layer.crop.y * 100)}%`}>
          <Range
            value={layer.crop.y}
            min={0}
            max={1}
            step={0.01}
            onChange={(y) => patchLayer({ crop: { ...layer.crop, y } })}
          />
        </Field>
      </div>
      <button
        type="button"
        onClick={() => patchLayer({ crop: { x: 0.5, y: 0.5, zoom: 1 } })}
        className="rounded-md border border-[var(--border-base)] py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
      >
        Reset image crop
      </button>
    </div>
  );
}

export function ImageAdjustments({layer}: {layer: ImageLayer}) {
  const update = (adjustments: ImageLayer["adjustments"]) => useEditorStore.getState().updateLayer(layer.id, {adjustments});
  return <div className="grid gap-2">
    {imageAdjustments.map(key => <InspectorNumber key={key} label={key[0].toUpperCase() + key.slice(1)}
      min={-100} max={100} reset={0} value={layer.adjustments?.[key] ?? 0}
      onChange={value => update({ ...layer.adjustments, [key]: value })}/>)}
    <Button onClick={() => update(undefined)}>Reset adjustments</Button>
  </div>;
}
