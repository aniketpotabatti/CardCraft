import type { ReactNode } from "react";
import { Group } from "react-konva";
import type { Layer as CanvasLayer } from "../../model/types";
import { frameAncestors, frameClipPath, isFrame } from "../../model/frames";
import { bindEffectGroup } from "./effect-rendering";

export function renderTree(
  renderLayers: CanvasLayer[],
  layersById: Map<string, CanvasLayer>,
  renderArtwork: (layer: CanvasLayer) => ReactNode,
) {
  const children = new Map<string | undefined, CanvasLayer[]>();
  for (const layer of renderLayers) {
    if (layer.visible === false) continue;
    const parent = layer.parentId && layersById.has(layer.parentId) ? layer.parentId : undefined;
    const siblings = children.get(parent);
    if (siblings) siblings.push(layer);
    else children.set(parent, [layer]);
  }
  const visited = new Set<string>();
  function render(layer: CanvasLayer): ReactNode {
    if (visited.has(layer.id)) return null;
    visited.add(layer.id);
    const frame = isFrame(layer) ? layer : undefined;
    const effects = frame?.isMask ? [] : layer.effects ?? [];
    const filtered = effects.some(effect => effect.visible && !effect.legacy);
    const clips = frameAncestors(layer, layersById).filter(parent => parent.clipContent);
    const clip = (content: ReactNode) => clips.reduceRight<ReactNode>((child, parent) =>
      <Group key={layer.id} name="artwork-clip" clipFunc={() => [frameClipPath(parent)]}>{child}</Group>, content);
    const artwork = <Group key={layer.id} name="artwork-layer" exportLayerId={layer.id}
      ref={frame ? undefined : node => bindEffectGroup(node, { effects, blend: layer.blendMode })}>
      {renderArtwork(frame?.isMask ? { ...frame, fillVisible: false, strokeVisible: false, fills: [], strokes: [],
        additionalFills: [], shadow: 0, shadowEnabled: false } : layer)}
    </Group>;
    if (!frame) return clip(artwork);
    return clip(<Group key={layer.id} name="frame-stack" frameOwner={layer.id}
      isolated={Boolean(frame.isolated && !filtered)}
      globalCompositeOperation={frame.isolated && !filtered ? frame.blendMode : undefined}
      ref={node => bindEffectGroup(node, { effects, blend: frame.blendMode, frame })}>
      {artwork}
      {(children.get(layer.id) ?? []).map(render)}
    </Group>);
  }
  return [...(children.get(undefined) ?? []).map(render), ...renderLayers.filter(layer => layer.visible !== false && !visited.has(layer.id)).map(render)];
}
