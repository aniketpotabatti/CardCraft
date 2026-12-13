import { nanoid } from "nanoid";
import { groupTransform, isGroup, orderedLayers, subtreeIds } from "./frames";
import { remapPaintSources } from "./paints";
import type { ComponentVariant, Layer, ShapeLayer, Slide } from "./types";

function neutralGroup(root: ShapeLayer, variant: Pick<ComponentVariant, "width" | "height">) {
  return { ...root, x: 0, y: 0, width: variant.width, height: variant.height, rotation: 0 };
}

// Nested instances can contain identical part IDs. Scope them to the containing instance.
function partKeys(items:Layer[]) {
  const scopes = new Map<string,string>();
  const keys = new Map<string,string>();
  for (const layer of items) {
    const prefix = scopes.get(layer.parentId ?? "") ?? "";
    const key = prefix + (layer.componentPartId ?? layer.id);
    keys.set(layer.id,key);
    scopes.set(layer.id,linkedRoot(layer) ? key + "/" : prefix);
  }
  return keys;
}

export function componentDefaults(page:Slide,root:ShapeLayer,variant:ComponentVariant) {
  const ids = subtreeIds(page.layers,[root.id]);
  const items = orderedLayers(page.layers).filter(l=>l.id!==root.id && ids.has(l.id));
  const keys = partKeys(items);
  const localIds = new Map(items.map(l=>[keys.get(l.id)!,l.id]));
  const transform = groupTransform(neutralGroup(root,variant),root);
  return new Map(variant.layers.flatMap(l=>{
    const id = localIds.get(l.id);
    return id ? [[id,{...transform.apply(l),...remapPaintSources(l,localIds)} as Layer] as const] : [];
  }));
}

export function detachInstance(page:Slide,root:ShapeLayer):Slide {
  const parts = new Set([root.id]);
  for (const layer of orderedLayers(page.layers)) {
    if (layer.parentId && parts.has(layer.parentId) && !linkedRoot(layer)) parts.add(layer.id);
  }
  return {...page,layers:page.layers.map(l=>l.id===root.id ? {...l,componentLink:undefined} :
    parts.has(l.id) || (l.parentId && parts.has(l.parentId)) ? {...l,componentPartId:undefined} : l)};
}

export function collectComponentVariant(page: Slide, root: ShapeLayer, id: string, name: string): ComponentVariant {
  const descendants = subtreeIds(page.layers, [root.id]);
  const items = orderedLayers(page.layers).filter(layer => descendants.has(layer.id) && layer.id !== root.id);
  const partIds = partKeys(items);
  const local = groupTransform(root, neutralGroup(root, root));
  const layers = items.map(layer => ({
    ...local.apply(layer), ...remapPaintSources(layer, partIds),
    id: partIds.get(layer.id)!, parentId: layer.parentId ? partIds.get(layer.parentId) : undefined,
    componentPartId: layer.componentPartId ?? layer.id,
  }));
  return { id, name, width: root.width, height: root.height, layers };
}

export function updateComponentInstance(page: Slide, root: ShapeLayer, before: ComponentVariant | undefined, after: ComponentVariant): Slide {
  const ids = subtreeIds(page.layers, [root.id]);
  const existing = orderedLayers(page.layers).filter(layer => layer.id !== root.id && ids.has(layer.id));
  const keys = partKeys(existing);
  const parts = new Map(existing.flatMap(layer => layer.componentPartId ? [[keys.get(layer.id)!, layer] as const] : []));
  const partIds = new Map(after.layers.map(layer => [layer.id, parts.get(layer.id)?.id ?? nanoid()]));
  const toCurrent = groupTransform(neutralGroup(root, before ?? after), root);
  const nextRoot = { ...root, width: after.width * toCurrent.scale, height: after.height * toCurrent.scale,
    componentLink: root.componentLink && { ...root.componentLink, variantId: after.id } };
  const toNext = groupTransform(neutralGroup(nextRoot, after), nextRoot);
  const children = after.layers.map(source => {
    const previous = before?.layers.find(layer => layer.id === source.id);
    const current = parts.get(source.id);
    const next = { ...toNext.apply(source), ...remapPaintSources(source, partIds) };
    if (previous && current && current.type === next.type) {
      const expected = { ...toCurrent.apply(previous), ...remapPaintSources(previous, new Map([...parts].map(([id, layer]) => [id, layer.id]))) };
      const ignored = new Set(["id", "parentId", "componentPartId", "componentLink", "type"]);
      for (const key of Object.keys({ ...expected, ...current }) as (keyof Layer)[]) {
        if (!ignored.has(key) && JSON.stringify(current[key]) !== JSON.stringify(expected[key])) Object.assign(next, { [key]: current[key] });
      }
    }
    return { ...next, id: partIds.get(source.id)!, componentPartId: source.componentPartId ?? source.id,
      parentId: source.parentId ? partIds.get(source.parentId) ?? nextRoot.id : nextRoot.id } as Layer;
  });
  const additions = existing.filter(layer => !layer.componentPartId && (!layer.parentId || layer.parentId === root.id ||
    children.some(child => child.id === layer.parentId) || existing.some(parent => !parent.componentPartId && parent.id === layer.parentId)));
  return { ...page, layers: page.layers.flatMap(layer =>
    layer.id === root.id ? [nextRoot, ...children, ...additions] : ids.has(layer.id) ? [] : [layer]) };
}

export function linkedRoot(layer: Layer | undefined) {
  return layer && isGroup(layer) && layer.componentLink ? layer : undefined;
}

// Published outer variants contain materialized copies of their nested instances.
// Refresh those copies too so new insertions match instances already on the canvas.
export function refreshNestedVariant(page:Slide, variant:ComponentVariant, componentId:string,
  before:ComponentVariant, after:ComponentVariant) {
  const roots = variant.layers.filter((l):l is ShapeLayer=>l.type==="shape" &&
    l.componentLink?.id===componentId && l.componentLink.variantId===before.id);
  if (!roots.length) return variant;
  const wrapper:ShapeLayer = {type:"shape",shape:"rect",id:nanoid(),x:0,y:0,width:variant.width,height:variant.height,
    rotation:0,cornerRadius:0,isGroup:true,isFrame:true,fill:"#ffffff"};
  let staging:Slide = {...page,layers:[wrapper,...variant.layers.map(l=>({...l,parentId:l.parentId ?? wrapper.id}))]};
  for (const root of roots) {
    const actual = linkedRoot(staging.layers.find(l=>l.id===root.id));
    if (actual) staging=updateComponentInstance(staging,actual,before,after);
  }
  return collectComponentVariant(staging,wrapper,variant.id,variant.name);
}
