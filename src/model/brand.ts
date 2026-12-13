import type { BrandKit, Slide, TextLayer, Project } from "./types";

function family(layer:TextLayer, kit:BrandKit) {
  return (layer.role==="title" ? kit.headingFont : layer.role==="caption" ? kit.captionFont : undefined) || kit.defaultFont;
}

export function applyBrandDefaults(page:Slide, kit:BrandKit):Slide {
  const margin=kit.margin, gap=kit.spacing;
  return {...page,
    ...(margin!==undefined && {padding:margin,paddingX:margin,paddingY:margin}),
    ...(gap!==undefined && {gap}),
    autoLayout:page.autoLayout && {...page.autoLayout,
      ...(gap!==undefined && {gap}),
      ...(margin!==undefined && {paddingTop:margin,paddingBottom:margin,paddingLeft:margin,paddingRight:margin})},
    watermark:{...(kit.watermarkPreset ?? page.watermark),
      ...(kit.handle && {brandName:kit.name?.slice(0,72),socialHandle:kit.handle.slice(0,72)})}
  };
}

export function brandPage(page:Slide,kit:BrandKit):Slide {
  const colors=kit.palette;
  return {...applyBrandDefaults(page,kit),layers:page.layers.map(layer=>{
    if(layer.locked) return layer;
    if(layer.type==="text") return {...layer,fontFamily:family(layer,kit),
      color:colors[layer.role==="title"?0:1] ?? colors[0] ?? layer.color};
    if(layer.type==="shape" && !layer.isFrame && !layer.isGroup && layer.fillVisible!==false && colors[2])
      return {...layer,fill:colors[2]};
    return layer;
  })};
}

export function brandIssues(page:Slide,kit:BrandKit) {
  const issues:string[]=[];
  const palette=kit.palette.map(c=>c.toLowerCase());
  if(kit.margin!==undefined && [page.paddingX??page.padding,page.paddingY??page.padding].some(n=>n!==kit.margin)) issues.push("margin");
  if(kit.spacing!==undefined && page.gap!==kit.spacing) issues.push("gap");
  if(kit.handle && page.watermark.socialHandle!==kit.handle) issues.push("handle");
  page.layers.forEach((layer,i)=>{
    if(layer.type==="text" && layer.fontFamily!==family(layer,kit)) issues.push("font · layer "+(i+1));
    const color=layer.type==="text"?layer.color:layer.type==="shape"?layer.fill:null;
    if(color && palette.length && !palette.includes(color.toLowerCase())) issues.push("color · layer "+(i+1));
  });
  return issues;
}

export function replaceBrandColor(project:Project,from:string,to:string):Project {
  const swap=(v:string)=>v.toLowerCase()===from.toLowerCase()?to:v;
  const keys=new Set(["color","fill","stroke","shadowColor","highlight","tintColor","backgroundColor"]);
  const replace=(pages:Slide[])=>JSON.parse(JSON.stringify(pages,(key,value)=>
    keys.has(key)&&typeof value==="string"?swap(value):value)) as Slide[];
  const brand=project.brand;
  return {...project,updatedAt:Date.now(),slides:replace(project.slides),brand:{...brand,
    palette:[...new Set(brand.palette.map(swap))],
    namedColors:brand.namedColors?.map(item=>({...item,color:swap(item.color)})),
    brandTemplates:brand.brandTemplates && replace(brand.brandTemplates)}};
}
