import { create } from "zustand";
import { frameAncestors, subtreeIds } from "./frames";
import type { Slide } from "./types";

type Scope = { page: string; roots: string[] };
export const useIsolation = create<{ scope?: Scope }>(() => ({}));
export function isolate(page: string, roots: string[]) {
  useIsolation.setState({ scope: { page, roots } });
}
export function leaveIsolation() {
  useIsolation.setState({ scope: undefined });
}

// Keep ancestors for clipping and grouped effects, without including siblings.
export function scopedSlide(slide: Slide | undefined, scope?: Scope) {
  if (!scope || !slide || scope.page !== slide.id) return slide;
  const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
  const roots = scope.roots.filter(id => byId.has(id));
  if (!roots.length) return slide;
  const ids = subtreeIds(slide.layers, roots);
  for (const id of roots) {
    for (const parent of frameAncestors(byId.get(id)!, byId)) ids.add(parent.id);
  }
  return { ...slide, layers: slide.layers.filter(layer => ids.has(layer.id)) };
}
