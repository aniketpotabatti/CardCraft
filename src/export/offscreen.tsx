import { createRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type Konva from "konva";

import { pickLogoTone } from "../lib/luminance";
import { rasterizeSvg, watermarkBox } from "../lib/svg-raster";
import { useEditorStore } from "../model/store";
import type { Slide, LogoTone } from "../model/types";

type Source = Pick<ReturnType<typeof useEditorStore.getState>, "project" | "assets">;
export interface RenderSnapshot extends Source {
  slide: Slide;
  media: Map<string, HTMLImageElement>;
  ref: React.RefObject<Konva.Stage | null>;
  tone: LogoTone;
  logo?: HTMLCanvasElement;
}

async function prepare(slide:Slide, assets:Source["assets"], signal?:AbortSignal) {
  const ids=new Set<string>();
  const fonts:Promise<FontFace[]>[]=[];
  if(slide.background.kind==="image" && slide.backgroundVisible!==false) ids.add(slide.background.assetId);
  for(const owner of [slide,...slide.layers]) {
    if("type" in owner) {
      if(owner.visible===false) continue;
      if(owner.type==="image") ids.add(owner.assetId);
      if(owner.type==="text") {
        for(const style of [owner,...(owner.spans??[])]) {
          const spec=(owner.italic?"italic ":"")+(style.fontWeight??owner.fontWeight)+" 16px "+JSON.stringify(owner.fontFamily);
          fonts.push(document.fonts.load(spec,owner.text));
        }
      }
    }
    for(const paint of [...(owner.fills??[]),...(owner.strokes??[])]) {
      if(!paint.visible) continue;
      if(paint.kind==="image" && paint.assetId) ids.add(paint.assetId);
      if(paint.kind==="video" && paint.posterId) ids.add(paint.posterId);
    }
  }
  if(slide.watermark.enabled) fonts.push(document.fonts.load('700 16px Inter'),document.fonts.load('400 16px Inter'));
  const media=new Map<string,HTMLImageElement>();
  await Promise.all([...fonts,...Array.from(ids,async id=>{
    const asset=assets[id];
    if(!asset) throw Error("Restore missing media before exporting: "+id);
    const image=new Image();
    image.crossOrigin="anonymous";
    image.src=asset.url;
    const abort=()=>image.removeAttribute("src");
    signal?.addEventListener("abort",abort,{once:true});
    try { await image.decode(); media.set(id,image); }
    catch { signal?.throwIfAborted(); throw Error("Could not decode "+(asset.name||id)); }
    finally { signal?.removeEventListener("abort",abort); }
  })]);
  await document.fonts.ready;
  return media;
}

export async function renderPage<T>(slide:Slide,capture:(stage:Konva.Stage)=>T,source:Source=useEditorStore.getState(),signal?:AbortSignal) {
  signal?.throwIfAborted();
  const {StageCanvas}=await import("../editor/canvas/StageCanvas");
  signal?.throwIfAborted();
  const ready=prepare(slide,source.assets,signal);
  const media=signal ? await new Promise<Map<string,HTMLImageElement>>((resolve,reject)=>{
    const cancel=()=>reject(signal.reason);
    signal.addEventListener("abort",cancel,{once:true});
    ready.then(resolve,reject).finally(()=>signal.removeEventListener("abort",cancel));
  }) : await ready;
  signal?.throwIfAborted();
  const ref=createRef<Konva.Stage>();
  const root=createRoot(document.createElement("div"));
  const wm=slide.watermark;
  let tone:LogoTone=wm.tone==="auto"?"light":wm.tone;
  function draw(logo?:HTMLCanvasElement) {
    const snapshot={project:source.project,assets:source.assets,slide,media,ref,tone,logo};
    flushSync(()=>root.render(<StageCanvas snapshot={snapshot} stroke={{weight:1,color:"#000000"}}/>));
    if(!ref.current) throw Error("Failed to initialize the export canvas.");
    ref.current.draw();
    return ref.current;
  }
  try {
    let logo:HTMLCanvasElement|undefined;
    if(wm.enabled) {
      const custom=wm.brandName?.trim()||wm.socialHandle?.trim();
      if(wm.tone==="auto") tone=pickLogoTone(draw(),watermarkBox(slide.width,slide.height,wm.size,wm.position,custom?4:undefined));
      if(!custom) logo=await rasterizeSvg(tone==="light"?source.project.brand.logoLight:source.project.brand.logoDark,wm.size,2);
    }
    signal?.throwIfAborted();
    return await capture(draw(logo));
  } finally { root.unmount(); }
}
