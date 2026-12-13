import { applyConstraintsToLayers } from "./document";
import { orderedLayers } from "./frames";
import { layoutText } from "./typography";
import type { Layer, Slide, SlideAutoLayout } from "./types";

type Axis = "width" | "height";
type Box = {measuredWidth?:number; layer: Layer; width:number; height:number; x:number; y:number};
function limit(layer: Layer, axis:Axis, value:number) {
  const s = layer.autoSizing;
  const min = axis === "width" ? s?.minWidth : s?.minHeight;
  const max = axis === "width" ? s?.maxWidth : s?.maxHeight;
  return Math.max(min ?? 1, Math.min(max ?? 100000,value));
}
function offset(align:string, space:number) {
  return align === "start" ? 0 : Math.max(0,space)/(align === "center" ? 2 : 1);
}

function distribute(items:Box[], axis:Axis, available:number) {
  let fill = items.filter(b => b.layer.autoSizing?.[axis] === "fill");
  let space = available - items.reduce((sum,b) => sum + (b.layer.autoSizing?.[axis] === "fill" ? 0 : b[axis]),0);
  while (fill.length) {
    const share = space/fill.length;
    const remaining: Box[] = [];
    for (const box of fill) {
      box[axis] = limit(box.layer,axis,share);
      if (box[axis] === share) remaining.push(box);
      else space -= box[axis];
    }
    if (remaining.length === fill.length) break;
    fill = remaining;
  }
}

function measureText(box:Box) {
  if (box.layer.type!=="text" || box.width===box.measuredWidth) return;
  box.height=layoutText({...box.layer,width:box.width}).height;
  box.measuredWidth=box.width;
}

function arrange(parent:Box | undefined, children:Box[], settings:SlideAutoLayout, slide:Slide) {
  const items = children.filter(b => b.layer.visible !== false && !b.layer.autoSizing?.absolute);
  const {paddingLeft:left,paddingRight:right,paddingTop:top,paddingBottom:bottom,flow,wrap} = settings;
  const vertical = flow === "vertical", grid = flow === "grid";
  const main = vertical ? "height" : "width", cross = vertical ? "width" : "height";
  const hug = (axis:Axis) => parent?.layer.autoSizing?.[axis] === "hug";
  const inner = (axis:Axis) => Math.max(1,(parent ?? slide)[axis] - (axis === "width" ? left+right : top+bottom));
  const gap = settings.autoGap && !hug(main) && !grid ? 0 : settings.gap;
  const columns = Math.min(items.length || 1,Math.max(1,Math.floor(settings.gridColumns)));
  const cell = Math.max(1,(inner("width")-gap*(columns-1))/columns);
  const lines:Box[][] = [];
  let used = 0;
  for (const box of items) {
    if (box.layer.autoSizing?.[cross] === "fill" && !hug(cross) && !wrap && !grid)
      box[cross] = limit(box.layer,cross,inner(cross));
    if (grid && box.layer.autoSizing?.width === "fill") box.width = limit(box.layer,"width",cell);
    if (vertical) measureText(box);
    const last = lines.at(-1);
    if (!last || (grid ? last.length >= columns : wrap && used+gap+box[main] > inner(main))) {
      lines.push([box]);
      used = box[main];
    } else {
      last.push(box);
      used += gap+box[main];
    }
  }
  let across = 0, longest = 0;
  for (const line of lines) {
    if (!grid && !hug(main)) distribute(line,main,inner(main)-gap*(line.length-1));
    if (!vertical) line.forEach(measureText);
    const extent = Math.max(...line.map(b => b[cross]));
    const span = line.reduce((sum,b) => sum+b[main],0);
    const spacing = settings.autoGap && !grid && !hug(main) && line.length>1 ? Math.max(0,(inner(main)-span)/(line.length-1)) : gap;
    const length = grid ? (hug("width") ? Math.max(...items.map(b=>b.width))*columns + gap*(columns-1) : inner("width")) : span+spacing*(line.length-1);
    longest = Math.max(longest,length);
    const room = !wrap && !grid && !hug(cross) ? inner(cross) : extent;
    let cursor = grid || hug(main) ? 0 : offset(vertical ? settings.alignmentY : settings.alignmentX,inner(main)-length);
    for (const b of line) {
      if ((grid || wrap) && b.layer.autoSizing?.[cross] === "fill") b[cross] = limit(b.layer,cross,room);
      const alignment = offset(vertical ? settings.alignmentX : settings.alignmentY,room-b[cross]);
      b.x = left+(vertical ? across+alignment : cursor+(grid ? offset(settings.alignmentX,cell-b.width) : 0));
      b.y = top+(vertical ? cursor : across+alignment);
      cursor += (grid ? cell : b[main])+spacing;
    }
    across += extent+settings.gap;
  }
  across = Math.max(0,across-settings.gap);
  if (parent && hug("width")) parent.width = limit(parent.layer,"width",left+right+(vertical ? across : longest));
  if (parent && hug("height")) parent.height = limit(parent.layer,"height",top+bottom+(vertical ? longest : across));
}

export function applySlideAutoLayout(slide:Slide):Slide {
  if (!slide.autoLayout && !slide.layers.some(l=>l.autoSizing || (l.type==="shape" && l.autoLayout))) return slide;
  const ordered = orderedLayers(slide.layers);
  const boxes = new Map<string,Box>();
  const children = new Map<string,Box[]>();
  for (const layer of ordered) {
    const parent = boxes.get(layer.parentId ?? "")?.layer;
    const box = {layer, x:layer.x-(parent?.x ?? 0), y:layer.y-(parent?.y ?? 0),
      width:limit(layer,"width",layer.width),height:layer.type==="text" ? layer.fontSize*layer.lineHeight : limit(layer,"height",layer.height)};
    if (layer.type==="text" && layer.autoSizing?.width==="hug") {
      const {runs} = layoutText({...layer,width:100000,align:"left"});
      box.width = limit(layer,"width",Math.ceil(runs.reduce((n,r)=>Math.max(n,r.x+r.width),0)));
    }
    boxes.set(layer.id,box);
    const key = layer.parentId ?? "";
    if (!children.has(key)) children.set(key,[]);
    children.get(key)!.push(box);
  }
  const frames = ordered.filter(l => l.type==="shape" && l.isFrame && l.autoLayout);
  const layout = (layer:Layer) => {
    if (layer.type==="shape" && layer.autoLayout) arrange(boxes.get(layer.id),children.get(layer.id) ?? [],layer.autoLayout,slide);
  };
  // Measure intrinsic sizes inside out, allocate widths outside in, then remeasure wrapped text.
  for (let pass=0;pass<2;pass++) {
    for (let i=frames.length-1;i>=0;i--) layout(frames[i]);
    if (slide.autoLayout) arrange(undefined,children.get("") ?? [],slide.autoLayout,slide);
    frames.forEach(layout);
  }
  for (const b of boxes.values()) {
    const parent = boxes.get(b.layer.parentId ?? "");
    if (!parent || parent.layer.type !== "shape") continue;
    const p = parent.layer;
    if ((!p.autoLayout || b.layer.autoSizing?.absolute) && (parent.width!==p.width || parent.height!==p.height)) {
      const [resized] = applyConstraintsToLayers({...slide,width:p.width,height:p.height,layers:[{...b.layer,parentId:undefined,x:b.x,y:b.y}]},parent.width,parent.height);
      b.x=resized.x; b.y=resized.y; b.width=limit(b.layer,"width",resized.width);
      if ("height" in resized) b.height=limit(b.layer,"height",resized.height);
    }
    b.x+=parent.x; b.y+=parent.y;
  }
  return {...slide,layers:slide.layers.map(l=>{
    const b=boxes.get(l.id);
    if (!b || (b.x===l.x && b.y===l.y && b.width===l.width && (!("height" in l) || b.height===l.height))) return l;
    return {...l,x:b.x,y:b.y,width:b.width,...("height" in l ? {height:b.height} : {})};
  })};
}
