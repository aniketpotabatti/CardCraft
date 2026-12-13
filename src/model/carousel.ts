import { resizePageCopies } from "./smart-resize";
import { createTextLayer, duplicateSlide } from "./document";
import { coverCrop } from "../lib/crop";
import { layoutText } from "./typography";
import { MAX_PROJECT_PAGES } from "./validation";
import type { Slide, TextLayer } from "./types";

export function movePages(pages: Slide[], ids: Set<string>, position: number) {
  const moving = pages.filter(p => ids.has(p.id));
  const rest = pages.filter(p => !ids.has(p.id));
  rest.splice(position, 0, ...moving);
  return rest;
}

export function copyCarousel(pages: Slide[]) {
  const copies = pages.map(duplicateSlide);
  const destinations = new Map(pages.map((page,i) => [page.id,copies[i].id]));
  for (const page of copies) {
    for (const layer of page.layers) {
      const target = layer.prototypeTargetSlideId;
      if (target && destinations.has(target)) layer.prototypeTargetSlideId = destinations.get(target);
    }
  }
  return copies;
}

export interface PageStyle {
  header: string;
  footer: string;
  numbers: boolean;
  margin: number;
  color: string;
}

export function readStyle(page:Slide):PageStyle {
  const parts=page.layers.filter((l):l is TextLayer=>l.type==="text" && !!l.carouselPart);
  return {
    header:parts.find(l=>l.carouselPart==="header")?.text ?? "",
    footer:parts.find(l=>l.carouselPart==="footer")?.text ?? "",
    numbers:parts.some(l=>l.carouselPart==="number"),
    margin:page.paddingX ?? page.padding,
    color:parts[0]?.color ?? "#ffffff"
  };
}

export function hasPageStyle(page:Slide) {
  return page.rulerGuides?.some(g=>g.carousel) || page.layers.some(l=>l.type==="text" && l.carouselPart);
}

export function stylePage(page: Slide, style: PageStyle): Slide {
  const {width,height} = page;
  const {header,footer,numbers,margin,color} = style;
  const fontSize = Math.max(1,Math.round(Math.min(width,height)*.026));
  if (margin < 0 || !Number.isFinite(margin) || 2*margin+fontSize*4 > Math.min(width,height))
    throw new Error("Reduce the margin to fit every page.");
  const layers = page.layers.filter(l => l.type !== "text" || !l.carouselPart);
  const bottom = height-margin-fontSize*1.3;
  const available = width-2*margin;
  function label(part: NonNullable<TextLayer["carouselPart"]>, text:string, x:number,y:number,w:number) {
    if (!text) return;
    const previous = page.layers.find(l=>l.type==="text" && l.carouselPart===part);
    layers.push(createTextLayer({
      ...(previous && {id:previous.id}), text, x,y,width:w,fontSize,color,
      name:"Carousel "+part,carouselPart:part,slotId:null,autoSizing:{absolute:true},
      fitHeight:fontSize*1.3,align:part==="number"?"right":"left",
      role:part==="number"?"counter":"caption",
    }));
  }
  label("header",header,margin,margin,available);
  const existing = layers.some(l=>l.type==="text" && l.role==="counter");
  label("footer",footer,margin,bottom,available*(numbers ? .73 : 1));
  if (numbers && !existing) label("number","1",margin+available*.75,bottom,available*.25);
  const rulerGuides = [
    ...(page.rulerGuides ?? []).filter(g=>!g.carousel),
    ...(["x","y"] as const).flatMap(axis=>[margin,(axis==="x"?width:height)-margin].map(position=>({axis,position,carousel:true})))
  ];
  return {...page,layers,rulerGuides,padding:margin,paddingX:margin,paddingY:margin};
}

// Slice one cover crop into adjacent source rectangles, without resampling the original.
export function panorama(pages:Slide[],assetId:string,width:number,height:number) {
  if (pages.length<2 || pages.some(p=>p.height!==pages[0].height))
    throw new Error("Select at least two consecutive pages with the same height.");
  const total=pages.reduce((sum,p)=>sum+p.width,0);
  const whole=coverCrop(width,height,total,pages[0].height,{x:.5,y:.5,zoom:1});
  const scale=whole.width/total;
  let left=whole.x;
  const fraction=(n:number,d:number)=>d < 1e-6 ? .5 : Math.max(0,Math.min(1,n/d));
  return pages.map((page):Slide=>{
    const sourceWidth=page.width*scale;
    const zoom=Math.min(width/sourceWidth,height/whole.height);
    if (zoom>100 || sourceWidth<1 || whole.height<1) throw new Error("Choose a larger image or fewer pages.");
    const crop={x:fraction(left,width-sourceWidth),y:fraction(whole.y,height-whole.height),zoom};
    left+=sourceWidth;
    return {...page,backgroundVisible:true,background:{kind:"image",assetId,crop,blur:0,dim:0}};
  });
}

export function flowText(base: Slide, text:string, style:PageStyle, fontSize:number, limit:number) {
  const {margin,color}=style;
  const y=margin+Math.min(base.width,base.height)*.055;
  const height=base.height-2*y;
  if (!text.trim() || fontSize<1 || fontSize>10000 || !Number.isFinite(fontSize) || base.width-2*margin<fontSize)
    throw new Error("Enter text and choose a font size that fits within the margins.");
  const layer=createTextLayer({text:"",x:margin,y,width:base.width-2*margin,fontSize,color,slotId:null});
  const segments=Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(text),s=>s.index);
  segments.push(text.length);
  const pages:Slide[]=[];
  let start=0;
  while(start<segments.length-1) {
    if(pages.length>=Math.min(limit,MAX_PROJECT_PAGES)) throw new Error("This text needs more pages than the project has available.");
    const chunk=(end:number)=>text.slice(segments[start],segments[end]);
    const fits=(end:number)=>layoutText({...layer,text:chunk(end)}).height<=height;
    let low=start, high=start+1;
    while(high<segments.length && fits(high)) {
      low=high;
      high=start+2*(high-start);
    }
    high=Math.min(high,segments.length);
    while(high-low>1) {
      const mid=Math.floor((low+high)/2);
      if(fits(mid)) low=mid;
      else high=mid;
    }
    if(low===start) throw new Error("Reduce the font size or margins to fit a line.");
    if(low<segments.length-1) {
      let word=low;
      while(word>start && !/\s$/u.test(text[segments[word]-1])) word--;
      if(word>start && chunk(word).trim()) low=word;
    }
    const page=duplicateSlide({...base,layers:[]});
    pages.push(stylePage({...page,autoLayout:undefined,name:"Reading "+(pages.length+1),
      layers:[createTextLayer({x:layer.x,y,width:layer.width,text:chunk(low),fontSize,color,slotId:null,fitHeight:height})]},style));
    start=low;
  }
  return pages;
}

// Reuse one layout for the whole strip. Only the viewport origin changes per page.
export function spreadDesign(source:Slide, targets:Slide[]) {
  const width=targets.reduce((sum,p)=>sum+p.width,0);
  if(targets.length<2 || targets.some(p=>p.height!==targets[0].height))
    throw new Error("Choose consecutive pages of equal height.");
  const layers=source.layers.filter(l=>l.type!=="text" || (!l.carouselPart && l.role!=="counter"));
  if(!layers.length) throw new Error("Add artwork to the source page first.");
  const [wide]=resizePageCopies({...source,layers},[{id:"custom",width,height:targets[0].height,label:"Spread"}]);
  let left=0;
  return targets.map(page=>{
    const art=duplicateSlide(wide).layers.map(l=>({...l,x:l.x-left,autoSizing:{...l.autoSizing,absolute:true}}));
    left+=page.width;
    return {...page,clipContent:true,layers:[...art,...page.layers]};
  });
}
