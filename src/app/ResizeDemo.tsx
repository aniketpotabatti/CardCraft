import { useMemo, useState } from "react";
import { STARTER_TEMPLATES } from "../model/templates";
import { resizePageCopies } from "../model/smart-resize";
import { SlidePreview } from "../editor/panels/SlidePreview";

export default function ResizeDemo() {
  const [index,setIndex]=useState(0);
  const pages=useMemo(()=>{
    const original=STARTER_TEMPLATES.find(t=>t.id==="after-hours")!.createPages()[0];
    return [original,...resizePageCopies(original,["ig-square","story"])];
  },[]);
  return <div className="cc-demo">
    <div>
      <h3>Try a different format</h3>
      <div className="flex flex-wrap gap-2">
        {["Portrait","Square","Story"].map((label,i)=>
          <button key={label} aria-pressed={index===i} onClick={()=>setIndex(i)}
            className="rounded-full border border-current/30 px-4 py-2 aria-pressed:bg-blue-700 aria-pressed:text-white">{label}</button>)}
      </div>
      <p className="mt-4" aria-live="polite">{pages[index].width} × {pages[index].height} px</p>
    </div>
    <SlidePreview slide={pages[index]} review className="h-80"/>
  </div>;
}
