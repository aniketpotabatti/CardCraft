import {useEffect,useState} from "react";
import type {Paint} from "../../model/types";
import {imageAdjustments} from "../../model/paints";
import {adjustedImage} from "./paint-rendering";

type Result={image:HTMLImageElement; key:string; canvas:HTMLCanvasElement};
const cache=new WeakMap<HTMLImageElement,Result>();

// Only interactive previews use scaled sources. Export and comparison stay independent.
export function useEditingImage(image:HTMLImageElement|undefined,settings:Paint["adjustments"],editing:boolean) {
  const [result,setResult]=useState<Result>();
  const key=JSON.stringify(settings??{});
  const active=settings && imageAdjustments.some(k=>settings[k]);
  const large=image && Math.max(image.naturalWidth,image.naturalHeight)>1536;
  const proxy=editing && (active || large);
  useEffect(()=>{
    if(!image || !proxy || cache.get(image)?.key===key) return;
    const canvas=document.createElement("canvas");
    const ratio=Math.min(1,1536/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext("2d");
    if(!ctx) return;
    const publish=()=>{
      const entry={image,key,canvas};
      cache.set(image,entry);
      setResult(entry);
    };
    if(settings?.blur) ctx.filter="blur("+Math.max(0,settings.blur)*Math.min(canvas.width,canvas.height)/5000+"px)";
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    if(!active) { publish(); return; }
    let worker:Worker|undefined;
    const fallback=()=>{
      worker?.terminate();
      const adjusted=adjustedImage(image,settings,1536);
      ctx!.filter="none";
      ctx!.clearRect(0,0,canvas.width,canvas.height);
      ctx!.drawImage(adjusted,0,0,canvas.width,canvas.height);
      publish();
    }
    try {
      worker=new Worker(new URL("./image.worker.ts",import.meta.url),{type:"module"});
      worker.onmessage=({data})=>{worker?.terminate();ctx.putImageData(data,0,0);publish();};
      worker.onerror=fallback;
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      worker.postMessage({pixels,settings},[pixels.data.buffer]);
    } catch { fallback(); }
    return ()=>worker?.terminate();
  },[image,proxy,key,active,settings]);
  if(!image) return;
  if(!editing) return adjustedImage(image,settings);
  if(!proxy) return image;
  const current=cache.get(image);
  return current?.key===key?current.canvas:result?.image===image?result.canvas:image;
}
