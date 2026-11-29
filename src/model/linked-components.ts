import { nanoid } from "nanoid";
import { groupTransform, isGroup, orderedLayers, subtreeIds } from "./frames";
import { remapPaintSources } from "./paints";
import type { ComponentVariant, Layer, ShapeLayer, Slide } from "./types";

function neutralGroup(root: ShapeLayer, variant: Pick<ComponentVariant, "width" | "height">) {
  return { ...root, x: 0, y: 0, width: variant.width, height: variant.height, rotation: 0 };
}

export function collectComponentVariant(page: Slide, root: ShapeLayer, id: string, name: string): ComponentVariant {
  const descendants = subtreeIds(page.layers, [root.id]);
  const items = orderedLayers(page.layers).filter(layer => descendants.has(layer.id) && layer.id !== root.id);
  const partIds = new Map(items.map(layer => [layer.id, layer.componentPartId ?? layer.id]));
  const local = groupTransform(root, neutralGroup(root, root));
  const layers = items.map(layer => ({
    ...local.apply(layer), ...remapPaintSources(layer, partIds),
    id: partIds.get(layer.id)!, parentId: layer.parentId ? partIds.get(layer.parentId) : undefined,
    componentLink: undefined, componentPartId: undefined,
  }));
  return { id, name, width: root.width, height: root.height, layers };
}

export function updateComponentInstance(page: Slide, root: ShapeLayer, before: ComponentVariant | undefined, after: ComponentVariant): Slide {
  const ids = subtreeIds(page.layers, [root.id]);
  const existing = page.layers.filter(layer => layer.id !== root.id && ids.has(layer.id));
  const parts = new Map(existing.flatMap(layer => layer.componentPartId ? [[layer.componentPartId, layer] as const] : []));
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
    return { ...next, id: partIds.get(source.id)!, componentPartId: source.id,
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
