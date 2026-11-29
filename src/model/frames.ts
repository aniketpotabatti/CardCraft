import type { Layer, ShapeLayer } from "./types";
import { isOutline, vectorPath } from "./drawing";

export const isFrame = (layer: Layer): layer is ShapeLayer => layer.type === "shape" && layer.isFrame === true;
export const isGroup = (layer: Layer): layer is ShapeLayer => isFrame(layer) && layer.isGroup === true;

export function layerIsLocked(layer: Layer, byId: Map<string, Layer>) {
  return Boolean(layer.locked || frameAncestors(layer, byId).some(parent => parent.locked));
}

export function selectableLayerRoots(layers: Layer[]) {
  return layers.filter(layer => !layer.parentId && layer.visible !== false && !layer.locked).map(layer => layer.id);
}

export function maskCandidate(layers: Layer[], ids: string[]) {
  const candidate = groupableLayers(layers, ids)[0];
  return candidate?.type === "shape" && !candidate.isFrame && !isOutline(candidate.shape) ? candidate : undefined;
}
const height = (layer: Layer) => "height" in layer ? layer.height : layer.fontSize * layer.lineHeight;

export function frameAncestors(layer: Layer, byId: Map<string, Layer>) {
  const ancestors: ShapeLayer[] = [];
  const seen = new Set([layer.id]);
  let parent = layer.parentId && byId.get(layer.parentId);
  while (parent && isFrame(parent) && !seen.has(parent.id)) {
    ancestors.push(parent);
    seen.add(parent.id);
    parent = parent.parentId && byId.get(parent.parentId);
  }
  return ancestors;
}

export function addToFrameTree(layers: Layer[], layer: Layer) {
  const contains = (outer: Layer, inner: Layer) => inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width && inner.y + height(inner) <= outer.y + height(outer);
  const byId = new Map(layers.map(item => [item.id, item]));
  const parent = [...layers].reverse().filter(isFrame).filter(frame => !frame.isGroup && frame.visible !== false &&
    !layerIsLocked(frame, byId) && contains(frame, layer))
    .sort((a, b) => a.width * a.height - b.width * b.height)[0];
  const added = { ...layer, parentId: parent?.id };
  if (!isFrame(layer)) return [...layers, added];
  const enclosed = layers.filter(item => item.id !== parent?.id && item.parentId === parent?.id &&
    !layerIsLocked(item, byId) && contains(layer, item));
  const ids = new Set(enclosed.map(item => item.id));
  const index = enclosed.length ? layers.indexOf(enclosed[0]) : layers.length;
  return [...layers.slice(0, index), added, ...layers.slice(index)].map(item => ids.has(item.id) ? { ...item, parentId: layer.id } : item);
}

export function subtreeIds(layers: Layer[], roots: string[]) {
  const byId = new Map(layers.map(layer => [layer.id, layer]));
  const ids = new Set(roots);
  for (const layer of layers) if (frameAncestors(layer, byId).some(parent => ids.has(parent.id))) ids.add(layer.id);
  return ids;
}

export function groupableLayers(layers: Layer[], ids: string[]) {
  const selected = new Set(ids);
  const byId = new Map(layers.map(item => [item.id, item]));
  const roots = layers.filter(layer => selected.has(layer.id) &&
    !frameAncestors(layer, byId).some(parent => selected.has(parent.id)));
  return roots.length >= 2 && roots.every(layer => layer.parentId === roots[0].parentId && !layerIsLocked(layer, byId)) ? roots : [];
}

export function groupTransform(before: ShapeLayer, after: ShapeLayer) {
  const sx = after.width / before.width;
  const sy = after.height / before.height;
  const scale = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy;
  const angle = after.rotation - before.rotation;
  const radians = angle * Math.PI / 180;
  const cosine = Math.cos(radians) * scale;
  const sine = Math.sin(radians) * scale;
  const centered = before.isMask && before.shape === "ellipse";
  const fromX = before.x + (centered ? before.width / 2 : 0);
  const fromY = before.y + (centered ? before.height / 2 : 0);
  const toX = after.x + (centered ? before.width * scale / 2 : 0);
  const toY = after.y + (centered ? before.height * scale / 2 : 0);
  return {
    scale,
    apply(layer: Layer): Layer {
      const ellipse = layer.type === "shape" && layer.shape === "ellipse";
      const ox = layer.width * (ellipse ? 0.5 : layer.flipX ? 1 : 0);
      const oy = ("height" in layer ? layer.height : layer.fontSize * layer.lineHeight) *
        (ellipse ? 0.5 : layer.flipY ? 1 : 0);
      const x = layer.x + ox - fromX;
      const y = layer.y + oy - fromY;
      const position = {
        x: toX + x * cosine - y * sine - ox * scale,
        y: toY + x * sine + y * cosine - oy * scale,
        width: layer.width * scale,
        rotation: layer.rotation + angle,
      };
      return layer.type === "text"
        ? { ...layer, ...position, fontSize: layer.fontSize * scale, letterSpacing: layer.letterSpacing * scale }
        : { ...layer, ...position, height: layer.height * scale, cornerRadius: layer.cornerRadius * scale };
    },
  };
}

export function orderedLayers(layers: Layer[], frontFirst = false) {
  const children = new Map<string | undefined, Layer[]>();
  for (const layer of frontFirst ? [...layers].reverse() : layers) {
    const siblings = children.get(layer.parentId);
    if (siblings) siblings.push(layer); else children.set(layer.parentId, [layer]);
  }
  const result: Layer[] = [], visited = new Set<string>();
  const visit = (layer: Layer) => {
    if (visited.has(layer.id)) return;
    visited.add(layer.id); result.push(layer);
    children.get(layer.id)?.forEach(visit);
  };
  children.get(undefined)?.forEach(visit);
  layers.forEach(visit);
  return result;
}

export function frameTransform(frame: ShapeLayer) {
  if (frame.isMask && frame.shape === "ellipse") {
    return new DOMMatrix().translate(frame.x + frame.width / 2, frame.y + frame.height / 2)
      .rotate(frame.rotation).scale(frame.flipX ? -1 : 1, frame.flipY ? -1 : 1)
      .translate(-frame.width / 2, -frame.height / 2);
  }
  const x = frame.x + (frame.flipX ? frame.width : 0);
  const y = frame.y + (frame.flipY ? frame.height : 0);
  return new DOMMatrix().translate(x, y).rotate(frame.rotation).scale(frame.flipX ? -1 : 1, frame.flipY ? -1 : 1);
}

export function frameClipPath(frame: ShapeLayer) {
  const outline = frame.isMask ? vectorPath(frame) : undefined;
  const local = new Path2D(outline);
  if (frame.isMask && frame.shape === "ellipse") {
    local.ellipse(frame.width / 2, frame.height / 2, frame.width / 2, frame.height / 2, 0, 0, Math.PI * 2);
  } else if (!outline) local.roundRect(0, 0, frame.width, frame.height, Math.max(0, frame.cornerRadius));
  const path = new Path2D();
  path.addPath(local, frameTransform(frame));
  return path;
}
