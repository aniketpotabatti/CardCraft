import { useState } from "react";
import { InspectorNumber } from "../../app/InspectorNumber";
import { Button, Field, NativeSelect } from "../../app/ui";
import { subtreeIds } from "../../model/frames";
import { layerName } from "../../model/names";
import { applySlideAutoLayout } from "../../model/responsive-layout";
import type { Crop, Layer, Slide, WatermarkPosition } from "../../model/types";
import { isSlide } from "../../model/validation";
import { SlidePreview } from "./SlidePreview";

function Focus({crop, change}: {crop:Crop; change:(value:Crop)=>void}) {
  return <div className="grid grid-cols-3 gap-2">
    {(["x","y","zoom"] as const).map(key => <Field key={key} label={key==="zoom"?"Zoom":"Focus "+key}>
      <input className="w-full" type="range" min={key==="zoom"?1:0} max={key==="zoom"?5:1} step=".01"
        value={crop[key]} onChange={e=>change({...crop,[key]:Number(e.target.value)})}/>
    </Field>)}
  </div>;
}

export function ResizeReview({pages,onChange}:{pages:Slide[];onChange:(pages:Slide[])=>void}) {
  const [initial]=useState(pages);
  const [index,setIndex]=useState(0);
  const [selected,setSelected]=useState("");
  const page=pages[index];
  const layers=page.layers.filter(l=>!l.locked && l.visible!==false);
  const layer=layers.find(l=>l.id===selected) ?? layers[0];
  const bg=page.background;
  const update=(next:Slide)=>onChange(pages.map((p,i)=>i===index?next:p));
  function edit(next:Layer) {
    const ids=subtreeIds(page.layers,[next.id]);
    const dx=next.x-layer.x, dy=next.y-layer.y;
    if(dx || dy) next={...next,autoSizing:{...next.autoSizing,absolute:true}};
    update(applySlideAutoLayout({...page,layers:page.layers.map(l=>l.id===next.id?next:
      ids.has(l.id)?{...l,x:l.x+dx,y:l.y+dy}:l)}));
  }
  return <>
    <NativeSelect aria-label="Review format" value={index} onChange={e=>{setIndex(Number(e.target.value));setSelected("");}}>
      {pages.map((p,i)=><option key={p.id} value={i}>{p.name} ({p.width} x {p.height})</option>)}
    </NativeSelect>
    <div className="grid gap-4 sm:grid-cols-2">
      <SlidePreview slide={page} className="h-64" review />
      <div className="grid content-start gap-2" key={page.id}>
        {layer && <>
          <NativeSelect aria-label="Adjust layer" value={layer.id} onChange={e=>setSelected(e.target.value)}>
            {layers.map(l=><option key={l.id} value={l.id}>{layerName(l)}</option>)}
          </NativeSelect>
          <div className="grid grid-cols-2 gap-2" key={layer.id}>
            {(["x","y"] as const).map(axis=>
              <InspectorNumber key={axis} label={axis.toUpperCase()} value={layer[axis]}
                onChange={value=>edit({...layer,[axis]:value})}/>)}
            {layer.type==="text" && (["width","fontSize"] as const).map(key=>
              <InspectorNumber key={key} label={key==="width"?"Text width":"Font size"} min={1} max={10000}
                value={layer[key]} onChange={value=>edit({...layer,[key]:value})}/>)}
          </div>
          {layer.type==="image" && <Focus crop={layer.crop} change={crop=>edit({...layer,crop})}/>}
        </>}
        {bg.kind==="image" && <><span className="text-xs">Background</span>
          <Focus crop={bg.crop ?? {x:.5,y:.5,zoom:1}} change={crop=>update({...page,background:{...bg,crop}})}/></>}
        {page.watermark.enabled && <Field label="Brand position">
          <NativeSelect value={page.watermark.position} onChange={e=>update({...page,watermark:{...page.watermark,position:e.target.value as WatermarkPosition}})}>
            {Object.entries({tl:"Top left",tr:"Top right",bl:"Bottom left",bc:"Bottom center",br:"Bottom right"}).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </NativeSelect>
        </Field>}
        <Button onClick={()=>update(initial[index])}>Reset format</Button>
      </div>
    </div>
    {!pages.every(isSlide) && <p role="alert">One or more formats exceed editor limits. Reset the affected format or choose different dimensions.</p>}
  </>;
}
