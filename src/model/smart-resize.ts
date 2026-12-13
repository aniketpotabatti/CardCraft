import { coverCrop } from "../lib/crop";
import { duplicateSlide } from "./document";
import { orderedLayers } from "./frames";
import { aspectById, type AspectPreset } from "./presets";
import { applySlideAutoLayout } from "./responsive-layout";
import type { AspectId, Crop, Layer, Slide, SlideAutoLayout } from "./types";

type Assets = Record<string,{width?:number;height?:number}>;
export type Target = Exclude<AspectId,"custom"> | AspectPreset;
const clamp = (n:number,max=100000,min=1) => Math.max(min,Math.min(max,n));
const size = (value:number | undefined,scale:number) => value===undefined ? undefined : clamp(value*scale);

function scaleLayout(layout:SlideAutoLayout | undefined,scale:number) {
  if (!layout) return;
  const next = {...layout};
  for (const key of ["gap","paddingTop","paddingRight","paddingBottom","paddingLeft"] as const)
    next[key] = clamp(layout[key]*scale,100000,0);
  return next;
}

// Keep the same source pixel at the center whenever the new crop permits it.
function refocus(asset:Assets[string] | undefined,crop:Crop,from:{width:number;height:number},to:{width:number;height:number}) {
  if (!asset?.width || !asset.height) return {...crop};
  const {width,height} = asset;
  const old = coverCrop(width,height,from.width,from.height,crop);
  const next = coverCrop(width,height,to.width,to.height,crop);
  return {...crop,
    x:width===next.width ? crop.x : clamp((old.x+(old.width-next.width)/2)/(width-next.width),1,0),
    y:height===next.height ? crop.y : clamp((old.y+(old.height-next.height)/2)/(height-next.height),1,0)};
}

export function resizePageCopies(source:Slide, formats:Target[], assets:Assets={}) {
  return formats.map(format=>{
    const target = typeof format==="string" ? aspectById(format) : format;
    if (![target.width,target.height].every(n=>Number.isInteger(n) && n>=64 && n<=16384))
      throw new Error("Use whole dimensions between 64 and 16,384 pixels.");
    return adaptPage(duplicateSlide(source),target,assets);
  });
}

function adaptPage(source:Slide,target:AspectPreset,assets:Assets):Slide {
  const {width,height}=target;
  const sx=width/source.width, sy=height/source.height;
  const scale=Math.min(sx,sy);
  const placed=new Map<string,Layer>();
  const original=new Map(source.layers.map(l=>[l.id,l]));
  for (const layer of orderedLayers(source.layers)) {
    const parent=original.get(layer.parentId ?? "");
    const anchor=placed.get(layer.parentId ?? "");
    const xScale=parent && anchor ? anchor.width/parent.width : sx;
    const yScale=parent && anchor && "height" in parent && "height" in anchor ? anchor.height/parent.height : sy;
    const k=Math.min(xScale,yScale);
    // Keep symbols, rotated artwork and component subtrees in proportion.
    const rigid=!!layer.rotation || (layer.type==="shape" && (layer.isGroup || layer.isMask || layer.shape!=="rect" || layer.glyphs));
    const dx=rigid ? k : xScale, dy=rigid ? k : yScale;
    const w=clamp(layer.width*dx);
    const h="height" in layer ? clamp(layer.height*dy) : 0;
    const x=(anchor?.x ?? 0)+(layer.x-(parent?.x ?? 0))*xScale+(layer.width*xScale-w)/2;
    const y=(anchor?.y ?? 0)+(layer.y-(parent?.y ?? 0))*yScale+("height" in layer ? (layer.height*yScale-h)/2 : 0);
    const sizing=layer.autoSizing;
    const common={x,y,width:w,autoSizing:sizing && {...sizing,minWidth:size(sizing.minWidth,dx),
      maxWidth:size(sizing.maxWidth,dx),minHeight:size(sizing.minHeight,dy),maxHeight:size(sizing.maxHeight,dy)}};
    if (layer.type==="text") {
      const fontScale=Math.min(Math.sqrt(xScale*yScale),k*1.2);
      placed.set(layer.id,{...layer,...common,slotId:null,fontSize:clamp(layer.fontSize*fontScale,10000),
        letterSpacing:layer.letterSpacing*fontScale,fitHeight:size(layer.fitHeight,dy),
        indent:layer.indent && layer.indent*dx,paragraphGap:layer.paragraphGap && layer.paragraphGap*k,
        spans:layer.spans?.map(span=>({...span,fontSize:span.fontSize && clamp(span.fontSize*fontScale,10000)}))});
    } else if (layer.type==="image") {
      placed.set(layer.id,{...layer,...common,slotId:undefined,height:h,cornerRadius:layer.cornerRadius*k,
        crop:refocus(assets[layer.assetId],layer.crop,layer,{width:w,height:h})});
    } else {
      placed.set(layer.id,{...layer,...common,height:h,cornerRadius:layer.cornerRadius*k,autoLayout:scaleLayout(layer.autoLayout,k)});
    }
  }
  const bg=source.background;
  const background=bg.kind==="image" ? {...bg,crop:refocus(assets[bg.assetId],bg.crop ?? {x:.5,y:.5,zoom:1},source,target)} : bg;
  return applySlideAutoLayout({...source,aspect:target.id,width,height,background,
    name:(source.name || "Page").slice(0,210)+" · "+target.label,
    padding:source.padding*scale,paddingX:(source.paddingX ?? source.padding)*sx,paddingY:(source.paddingY ?? source.padding)*sy,
    gap:source.gap*scale,cornerRadius:source.cornerRadius*scale,autoLayout:scaleLayout(source.autoLayout,scale),
    rulerGuides:source.rulerGuides?.map(g=>({...g,position:g.position*(g.axis==="x"?sx:sy)})),
    watermark:{...source.watermark,size:Math.min(source.watermark.size*scale,width*.7,height*.8)},
    layers:source.layers.map(l=>placed.get(l.id)!)});
}
