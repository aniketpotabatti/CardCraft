import { vectorPath } from "../../model/drawing";
import { cropGeometry, useImageComparison } from "../canvas/image-edit";
import { readStoredJson, writeStoredValue } from "../../lib/safe-storage";
import { useEffect, useState } from "react";
import { Button, Field, Range } from "../../app/ui";
import { InspectorNumber } from "../../app/InspectorNumber";
import { replaceLayerImage } from "../../lib/replace-layer-image";
import { frameAncestors } from "../../model/frames";
import { useEditorStore } from "../../model/store";
import type { ImageLayer, Slide } from "../../model/types";

export function ImageCrop({layer, slide}: {layer: ImageLayer; slide: Slide}) {
  const [replacementError, setReplacementError] = useState("");
  const assets = useEditorStore(state => state.assets);
  const asset = assets[layer.assetId];
  const geometry = asset?.width && asset.height ? cropGeometry(layer,asset.width,asset.height) : null;
  const masks = [
    {name:"Ellipse", path:"M0 50 A50 50 0 1 0 100 50 A50 50 0 1 0 0 50Z"},
    {name:"Diamond", path:"M50 0L100 50L50 100L0 50Z"},
    ...slide.layers.flatMap(shape => {
      if (shape.type !== "shape" || shape.shape === "line" || shape.shape === "arrow") return [];
      const r = Math.min(50,100*shape.cornerRadius/Math.max(1,Math.min(shape.width,shape.height)));
      const rect = `M${r} 0H${100-r}Q100 0 100 ${r}V${100-r}Q100 100 ${100-r} 100H${r}Q0 100 0 ${100-r}V${r}Q0 0 ${r} 0Z`;
      const path = vectorPath({...shape,width:100,height:100}) ?? (shape.shape === "rect" ? rect : undefined);
      return path && path.length <= 100000 ? [{name:((shape.isFrame ? "Frame: " : "Path: ")+(shape.name || shape.shape)).slice(0,256),path}] : [];
    }),
  ];
  if (layer.imageMask && !masks.some(mask => mask.path === layer.imageMask?.path)) masks.push(layer.imageMask);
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
      {geometry && geometry.crop.width < geometry.w - 0.5 &&
        <p role="status" className="text-xs text-amber-600">Low resolution at this crop. Reduce zoom or use a larger image.</p>}
      {!layer.videoAssetId && <>
        <div className="grid grid-cols-2 gap-2">
          <InspectorNumber label="Crop width" min={1} max={100000} value={layer.width} onChange={width => patchLayer({width})}/>
          <InspectorNumber label="Crop height" min={1} max={100000} value={layer.height} onChange={height => patchLayer({height})}/>
        </div>
        <div className="flex flex-wrap gap-1">
          {["1:1","4:5","3:2","9:16","16:9"].map(ratio => <Button key={ratio} onClick={() => {
            const [w,h] = ratio.split(":").map(Number);
            const width = Math.max(1,Math.round(Math.min(layer.width,layer.height*w/h)));
            const height = Math.max(1,Math.round(width*h/w));
            patchLayer({width,height,x:layer.x+(layer.width-width)/2,y:layer.y+(layer.height-height)/2});
          }}>{ratio}</Button>)}
        </div>
        <InspectorNumber label="Crop rotation" min={-180} max={180} reset={0} value={layer.cropAngle ?? 0} onChange={cropAngle => patchLayer({cropAngle})}/>
        <label className="grid gap-1 text-xs">Mask
          <select className="min-w-0 rounded border border-[var(--border-base)] bg-[var(--bg-surface)] p-1.5"
            value={masks.findIndex(mask => mask.path === layer.imageMask?.path)}
            onChange={e => patchLayer({imageMask:masks[Number(e.target.value)]})}>
            <option value={-1}>None</option>
            {masks.map((mask,index) => <option key={index} value={index}>{mask.name}</option>)}
          </select>
        </label>
      </>}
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
        onClick={() => patchLayer({ cropAngle:0, imageMask:undefined, crop: { x: 0.5, y: 0.5, zoom: 1 } })}
        className="rounded-md border border-[var(--border-base)] py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
      >
        Reset image crop
      </button>
    </div>
  );
}

type Settings = NonNullable<ImageLayer["adjustments"]>;
type Preset = {name:string; settings:Settings};
const presetKey = "cardcraft:image-presets";
const groups = {
  Light:["brightness","exposure","contrast","highlights","shadows"],
  Color:["temperature","tint","saturation","vibrance"],
  Detail:["sharpness","clarity","grain"],
  Effects:["blur","vignette","duotone","backgroundRemoval"],
} as const;
let clipboard: Settings | undefined;

export function ImageAdjustments({layer}: {layer: ImageLayer}) {
  const update = (adjustments: ImageLayer["adjustments"]) => useEditorStore.getState().updateLayer(layer.id, {adjustments});
  const [presets,setPresets] = useState(() => readStoredJson<Preset[]>(presetKey,[]));
  const [copied,setCopied] = useState(!!clipboard);
  const comparing = useImageComparison(s => s.id === layer.id);
  useEffect(() => () => { useImageComparison.setState({id:undefined}); },[layer.id]);
  const save = (items:Preset[]) => {
    setPresets(items);
    writeStoredValue(presetKey, JSON.stringify(items));
  };
  return <div className="grid gap-2">
    <Button aria-pressed={comparing} onClick={() => useImageComparison.setState({id:comparing ? undefined : layer.id})}>
      {comparing ? "Show edits" : "Show original"}
    </Button>
    <div className="grid grid-cols-2 gap-1">
      <Button onClick={() => {clipboard = {...layer.adjustments}; setCopied(true);}}>Copy edits</Button>
      <Button disabled={!copied} onClick={() => update({...clipboard})}>Paste edits</Button>
    </div>
    <details>
      <summary className="cursor-pointer py-1 text-xs">Adjustment presets</summary>
      {presets.map(({name,settings}) => <div key={name} className="flex gap-1">
        <Button className="min-w-0 flex-1 truncate" onClick={() => update({...settings})}>{name}</Button>
        <Button aria-label={"Delete "+name} onClick={() => save(presets.filter(p => p.name !== name))}>×</Button>
      </div>)}
      <Button onClick={() => {
        const name = window.prompt("Name this preset")?.trim().slice(0,60);
        if (!name || (presets.some(p => p.name === name) && !window.confirm("Replace this preset?"))) return;
        save([...presets.filter(p => p.name !== name), {name, settings:{...layer.adjustments}}]);
      }}>Save preset</Button>
    </details>
    <fieldset disabled={comparing} className="grid min-w-0 gap-2 disabled:opacity-50">
      {Object.entries(groups).map(([title,keys]) => <div className="grid gap-1.5 border-t border-[var(--border-base)] pt-2" key={title}>
        <strong className="text-xs">{title}</strong>
        {keys.map(key => <InspectorNumber key={key} label={key === "backgroundRemoval" ? "Remove backdrop" : key[0].toUpperCase()+key.slice(1)}
          min={["blur","grain","sharpness","duotone","backgroundRemoval"].includes(key) ? 0 : -100} max={100}
          reset={0} value={layer.adjustments?.[key] ?? 0}
          onChange={value => update({...layer.adjustments,[key]:value})}/>)}
      </div>)}
      <p className="text-[11px]">For plain backdrops, raise tolerance to remove edge pixels matching the top-left corner.</p>
      <Button onClick={() => update(undefined)}>Reset adjustments</Button>
    </fieldset>
  </div>;
}
