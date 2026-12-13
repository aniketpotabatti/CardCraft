import { InspectorNumber } from "../../app/InspectorNumber";
import { useEditorStore } from "../../model/store";
import type { Layer, LayerAutoSizing, Slide } from "../../model/types";

export function ResponsiveSizing({layer,slide}:{layer:Layer;slide:Slide}) {
  const parent = slide.layers.find(l => l.id === layer.parentId);
  const managed = parent?.type === "shape" ? parent.autoLayout : slide.autoLayout;
  const container = layer.type === "shape" && layer.autoLayout;
  const sizing = layer.autoSizing ?? {};
  const update = (patch:LayerAutoSizing) => useEditorStore.getState().updateLayer(layer.id,{autoSizing:{...sizing,...patch}});
  if (!managed && !container && !layer.autoSizing) return null;
  return <div className="grid gap-2 text-xs">
    {managed && <label className="flex gap-2"><input type="checkbox" checked={!!sizing.absolute}
      onChange={e=>update({absolute:e.target.checked,width:"fixed",height:"fixed"})}/>Absolute position</label>}
    <div className="grid grid-cols-2 gap-2">
      {(["width","height"] as const).map(axis => layer.type==="text" && axis==="height" ?
        <span key={axis} className="self-end py-1">Hug text</span> :
        <label key={axis} className="grid gap-1 capitalize">{axis} sizing
          <select className="min-w-0 rounded border border-[var(--border-base)] bg-[var(--bg-surface)] p-1"
            value={sizing[axis] ?? "fixed"} onChange={e=>update({[axis]:e.target.value})}>
            <option value="fixed">Fixed</option>
            {(container || layer.type==="text") && <option value="hug">Hug content</option>}
            {managed && !sizing.absolute && <option value="fill">Fill container</option>}
          </select>
        </label>)}
    </div>
    <details>
      <summary className="cursor-pointer">Size limits</summary>
      <div className="grid grid-cols-2 gap-1 py-1">
        {(["Width","Height"] as const).map(axis => layer.type==="text" && axis==="Height" ? null :
          (["min","max"] as const).map(bound=>{
            const key = (bound+axis) as "minWidth"|"minHeight"|"maxWidth"|"maxHeight";
            const min = sizing[axis==="Width"?"minWidth":"minHeight"] ?? 1;
            const max = sizing[axis==="Width"?"maxWidth":"maxHeight"] ?? 100000;
            return <InspectorNumber key={key} label={bound+" "+axis.toLowerCase()} value={bound==="min"?min:max}
              min={bound==="min"?1:min} max={bound==="min"?max:100000} onChange={n=>update({[key]:n})}/>;
          }))}
      </div>
      <button onClick={()=>update({minWidth:undefined,minHeight:undefined,maxWidth:undefined,maxHeight:undefined})}>Clear limits</button>
    </details>
  </div>;
}
