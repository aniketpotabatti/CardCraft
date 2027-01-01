import type Konva from "konva";
import type { RefObject } from "react";
import type { useEditorStore } from "../../model/store";
import { frameAncestors } from "../../model/frames";
import { isImageLayer, isShapeLayer, isTextLayer, type Layer as CanvasLayer, type Slide } from "../../model/types";

type Update = ReturnType<typeof useEditorStore.getState>["updateLayer"];
type Nodes = RefObject<Record<string, Konva.Node | null>>;

export function commitTransform(
  tr: Konva.Transformer | null, boundNodes: Nodes, slide: Slide | undefined, updateLayer: Update,
) {
  if (!tr) return;
  const nodes = tr.getNodes();
  if (!nodes.length) return;
  const nodeToLayerId = new Map<Konva.Node, string>();
  for (const [id, node] of Object.entries(boundNodes.current)) {
    if (node) nodeToLayerId.set(node, id);
  }
  for (const node of nodes) {
    const layerId = nodeToLayerId.get(node);
    if (!layerId || !slide) continue;
    const layer = slide.layers.find((l) => l.id === layerId);
    if (!layer) continue;
    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    const signX = Math.sign(scaleX) || 1;
    const signY = Math.sign(scaleY) || 1;
    node.scaleX(signX);
    node.scaleY(signY);
    if (isTextLayer(layer)) {
      updateLayer(layerId, {
        x: node.x(),
        y: node.y(),
        rotation: node.rotation(),
        width: Math.max(40, layer.width * Math.abs(scaleX)),
        fontSize: Math.max(12, layer.fontSize * Math.abs(scaleY)),
      });
    } else if (isShapeLayer(layer) || isImageLayer(layer)) {
      updateLayer(layerId, {
        x: node.x(),
        y: node.y(),
        rotation: node.rotation(),
        width: Math.max(1, layer.width * Math.abs(scaleX)),
        height: Math.max(1, layer.height * Math.abs(scaleY)),
      });
    }
  }
  tr.getLayer()?.batchDraw();
}

export function cropWheel(
  event: Konva.KonvaEventObject<WheelEvent>, selected: CanvasLayer | undefined, updateLayer: Update,
) {
  if (!event.evt.altKey || event.evt.ctrlKey || event.evt.metaKey || !selected || !isImageLayer(selected)) return;
  event.evt.preventDefault();
  const currentCrop = selected.crop ?? { x: 0.5, y: 0.5, zoom: 1 };
  const next = Math.min(4, Math.max(1, currentCrop.zoom + (event.evt.deltaY > 0 ? -0.08 : 0.08)));
  updateLayer(selected.id, { crop: { ...currentCrop, zoom: next } });
}

export function hitLayers(
  stage: Konva.Stage, point: { x: number; y: number }, renderLayers: CanvasLayer[],
  layersById: Map<string, CanvasLayer>, boundNodes: Nodes, locked: (layer: CanvasLayer) => boolean,
) {
  return [...renderLayers].reverse().filter(layer => {
    const node = boundNodes.current[layer.id];
    if (!node?.isVisible() || locked(layer)) return false;
    const inside = (node: Konva.Node) => {
      const box = node.getClientRect({ relativeTo: stage, skipShadow: true });
      return point.x >= box.x && point.y >= box.y && point.x <= box.x + box.width && point.y <= box.y + box.height;
    };
    return inside(node) && frameAncestors(layer, layersById).every(parent => {
      const clip = boundNodes.current[parent.id];
      return !parent.clipContent || Boolean(clip && inside(clip));
    });
  });
}

