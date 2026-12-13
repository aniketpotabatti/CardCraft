import { useMemo } from "react";
import { Button } from "../../app/ui";
import { layerIsLocked } from "../../model/frames";
import { componentDefaults, linkedRoot } from "../../model/linked-components";
import { layerName, pageName } from "../../model/names";
import { useEditorStore } from "../../model/store";
import type { LinkedComponent, Project, ShapeLayer, Slide } from "../../model/types";

const hidden = new Set(["id","parentId","componentLink","componentPartId","type","isGroup","isFrame"]);
export function InstanceControls({root,component,page,project}:{
  root:ShapeLayer;component:LinkedComponent;page:Slide;project:Project;
}) {
  const variant=component.variants.find(v=>v.id===root.componentLink?.variantId);
  const defaults=useMemo(()=>variant && componentDefaults(page,root,variant),[page,root,variant]);
  const assets=useEditorStore(s=>s.assets);
  const byId=new Map(page.layers.map(l=>[l.id,l]));
  const instances=project.slides.flatMap((slide,index)=>slide.layers.flatMap(layer=>
    linkedRoot(layer)?.componentLink?.id===component.id ? [{slide,index,layer}] : []));
  const get=useEditorStore.getState;
  const field="min-w-0 w-full rounded border border-[var(--border-base)] bg-[var(--bg-surface)] p-1.5";
  return <div className="grid min-w-0 gap-1.5 text-xs">
    <strong className="truncate">{component.mainId===root.id ? "Main component" : "Instance"} · {component.name}</strong>
    <details>
      <summary className="cursor-pointer py-1">Instance properties</summary>
      {page.layers.map(item=>{
        const base=defaults?.get(item.id);
        if (!base) return null;
        const keys=Object.keys({...base,...item}).filter(key=>!hidden.has(key) &&
          JSON.stringify(Reflect.get(base,key))!==JSON.stringify(Reflect.get(item,key)));
        return <fieldset key={item.id} disabled={layerIsLocked(item,byId)}
          className="grid min-w-0 gap-1 border-t border-[var(--border-base)] py-2 disabled:opacity-60">
          <label className="flex items-center gap-1">
            <input aria-label={"Show "+layerName(item)} type="checkbox" checked={item.visible!==false}
              onChange={e=>get().updateLayer(item.id,{visible:e.target.checked})}/>
            <span className="truncate">{layerName(item)}</span>
          </label>
          {item.type==="text" && <textarea aria-label={"Text property "+layerName(item)} className={field}
            value={item.text} maxLength={100000} onChange={e=>get().updateLayer(item.id,{text:e.target.value})}/>}
          {item.type==="image" && !item.videoAssetId && <select aria-label={"Image property "+layerName(item)}
            className={field} value={item.assetId} onChange={e=>get().updateLayer(item.id,{assetId:e.target.value})}>
            {Object.entries(assets).filter(([,asset])=>!asset.isFont).map(([id,asset])=>
              <option key={id} value={id}>{asset.name ?? id}</option>)}
          </select>}
          {keys.map(key=><button key={key} className="text-left text-[11px] text-sky-500 hover:underline"
            onClick={()=>get().updateLayer(item.id,{[key]:Reflect.get(base,key)})}>Reset {key==="assetId" ? "image" : key.replace(/[A-Z]/g,c=>" "+c.toLowerCase())}</button>)}
        </fieldset>;
      })}
    </details>
    <details>
      <summary className="cursor-pointer py-1">Find instances ({instances.length})</summary>
      {instances.map(({slide,index,layer})=><button key={slide.id+layer.id} className="block w-full truncate py-1 text-left hover:underline"
        onClick={()=>{get().selectSlide(slide.id);get().selectLayer(layer.id);}}>
        {pageName(slide,index)} · {layer.id===component.mainId ? "Main" : layerName(layer)}
      </button>)}
    </details>
    {(project.components?.length ?? 0)>1 && <select aria-label="Swap component" className={field} value=""
      onChange={e=>{if(e.target.value && window.confirm("Swap this instance? Unmatched properties will be removed.")) get().changeComponent(root.id,e.target.value);}}>
      <option value="">Swap component…</option>
      {project.components?.filter(c=>c.id!==component.id).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select>}
    <Button onClick={()=>get().changeComponent(root.id)}>Detach instance</Button>
  </div>;
}
