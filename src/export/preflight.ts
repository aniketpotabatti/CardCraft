import { layoutText, styled } from "../model/typography";
import { useEffect, useMemo, useState } from "react";
import { Text } from "konva/lib/shapes/Text";
import type { AssetInfo } from "../model/store";
import type { Slide } from "../model/types";
import { clampPixelRatio } from "./pixel-ratio";
import { frameAncestors, frameTransform } from "../model/frames";

export function useExportIssues(pages: Slide[], selected: Set<string>, assets: Record<string, AssetInfo>, scale: number) {
  const [sizes, setSizes] = useState<Record<string, [number, number]>>({});
  const images = useMemo(() => {
    const urls = new Set<string>();
    for (const page of pages.filter(page => selected.has(page.id))) {
      const ids = [page.background.kind === "image" && page.background.assetId,
        ...page.layers.map(layer => layer.type === "image" && layer.assetId),
        ...[page, ...page.layers].flatMap(owner => [...owner.fills ?? [], ...owner.strokes ?? []].map(p => p.posterId ?? p.assetId))];
      for (const id of ids) if (id && assets[id] && !assets[id].width) urls.add(assets[id].url);
    }
    return [...urls];
  }, [pages, selected, assets]);
  useEffect(() => {
    let active = true;
    for (const url of images) {
      const img = new Image();
      img.onload = () => { if (active) setSizes(previous => ({ ...previous, [url]: [img.naturalWidth, img.naturalHeight] })); };
      img.src = url;
    }
    return () => { active = false; };
  }, [images]);
  return useMemo(() => {
    const issues: { pageId: string; layerId?: string; message: string; key: string; blocking: boolean; crop: boolean }[] = [];
    for (const page of pages.filter(page => selected.has(page.id))) {
      const { ratio, clamped } = clampPixelRatio(page.width, page.height, scale);
      const byId = new Map(page.layers.map(layer => [layer.id, layer]));
      const visible = page.layers.filter(layer => layer.visible !== false && frameAncestors(layer, byId).every(parent => parent.visible !== false));
      const warn = (message: string, layerId?: string, blocking = false, crop = false, signature = "") => {
        const key = JSON.stringify([page.id, layerId, message, signature]);
        if (!issues.some(issue => issue.key === key)) issues.push({ pageId: page.id, layerId, message, blocking, crop, key });
      };
      if (clamped) warn("Output dimensions exceed the browser limit");
      const media = (id: string, layerId?: string, width?: number, height?: number, zoom = 1, contain = false) => {
        const asset = assets[id];
        if (!asset) { warn("Missing media: " + id, layerId, true); return; }
        const [w, h] = asset.width && asset.height ? [asset.width, asset.height] : sizes[asset.url] ?? [];
        if (w && h && width && height && (contain ? Math.min : Math.max)(width / w, height / h) * zoom * ratio > 1.001)
          warn("Image may look blurry at this export size", layerId);
      };
      if (page.background.kind === "image") media(page.background.assetId, undefined, page.width, page.height, page.background.crop?.zoom);
      for (const owner of [page, ...visible]) {
        const id = owner === page ? undefined : owner.id;
        for (const paint of [...owner.fills ?? [], ...owner.strokes ?? []]) {
          if (paint.assetId) media(paint.assetId, id, owner.width, "height" in owner ? owner.height : undefined, paint.crop?.zoom, paint.fit === "contain");
          if (paint.posterId) media(paint.posterId, id);
        }
      }
      for (const layer of visible) {
        if (layer.type === "image") {
          media(layer.assetId, layer.id, layer.width, layer.height, layer.crop.zoom);
          if (layer.videoAssetId) media(layer.videoAssetId, layer.id);
        }
        if (layer.type !== "text" || layer.visible === false || !layer.text.trim()) continue;
        const node = new Text({ x: layer.x, y: layer.y, rotation: layer.rotation, width: layer.width,
          fontSize: layer.fontSize, fontFamily: layer.fontFamily, lineHeight: layer.lineHeight,
          letterSpacing: layer.letterSpacing, align: layer.align, text: layer.uppercase ? layer.text.toUpperCase() : layer.text,
          fontStyle: (layer.italic ? "italic " : "") + layer.fontWeight });
        const bounds = node.getSelfRect();
        const layout = styled(layer) ? layoutText(layer) : undefined;
        if (layout) bounds.height = layout.height;
        const overflow = layout && (layout.overflow || (layer.fitHeight && layout.height > layer.fitHeight));
        const transform = new DOMMatrix().translate(layer.x, layer.y).rotate(layer.rotation);
        const corners = [[0, 0], [bounds.width, 0], [0, bounds.height], [bounds.width, bounds.height]]
          .map(([x, y]) => transform.transformPoint({ x, y }));
        node.destroy();
        const outside = (points: DOMPoint[], width: number, height: number) =>
          points.some(p => p.x < -0.5 || p.y < -0.5 || p.x > width + 0.5 || p.y > height + 0.5);
        const clipped = frameAncestors(layer, byId).find(parent => {
          if (!parent.clipContent) return false;
          const inverse = frameTransform(parent).inverse();
          return outside(corners.map(p => inverse.transformPoint(p)), parent.width, parent.height);
        });
        if (overflow || clipped || outside(corners, page.width, page.height))
          warn("Text may be clipped", layer.id, false, true, JSON.stringify([corners, page.width, page.height, clipped?.id, layer.text]));
      }
    }
    return issues;
  }, [pages, selected, assets, sizes, scale]);
}
