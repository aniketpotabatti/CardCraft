import { frameAncestors } from "./frames";
import type { Slide } from "./types";

export function textReplacements(slides: Slide[], pageIds: ReadonlySet<string>, search: string, replacement: string, matchCase: boolean) {
  if (!search.trim()) return [];
  const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "gu" : "giu");
  return slides.filter(slide => pageIds.has(slide.id)).flatMap(slide => {
    const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
    return slide.layers.flatMap(layer => {
      if (layer.type !== "text" || layer.role === "counter" || layer.locked || frameAncestors(layer, byId).some(parent => parent.locked)) return [];
      let count = 0;
      const text = layer.text.replace(pattern, () => {
        count++;
        return replacement;
      });
      return count && text !== layer.text ? [{ pageId: slide.id, id: layer.id, text, count }] : [];
    });
  });
}
