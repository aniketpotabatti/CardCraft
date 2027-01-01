import { useEffect, useMemo } from "react";
import { readStoredJson, writeStoredValue } from "../lib/safe-storage";
import { useEditorStore } from "../model/store";

type Point = { x: number; y: number };
type Saved = { boardZoom: number; pageZoom: number; pan: Point; positions: Record<string, Point> };
function valid(point?: Point): point is Point {
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
}
function zoom(value?: number) {
  return value && Number.isFinite(value) ? Math.min(2.5, Math.max(0.001, value)) : 1;
}

export function useProjectViewport(id: string, hydrated: boolean, board: boolean) {
  const key = "cardcraft:viewport:" + id;
  const view = useMemo(() => {
    const saved = readStoredJson<Partial<Saved>>(key, {}) ?? {};
    return {
      positions: new Map(Object.entries(saved.positions ?? {}).filter(([, point]) => valid(point))),
      pan: { current: valid(saved.pan) ? saved.pan : { x: 0, y: 0 } },
      modes: { current: { board: true, boardZoom: zoom(saved.boardZoom), pageZoom: zoom(saved.pageZoom) } },
    };
  }, [key]);
  useEffect(() => {
    if (!hydrated) return;
    const modes = view.modes.current;
    modes.board = board;
    const field = board ? "boardZoom" : "pageZoom";
    useEditorStore.getState().setZoom(modes[field]);
    function save() {
      const state = useEditorStore.getState();
      if (state.project.id === id && modes.board === board && !state.cleanView) modes[field] = state.zoom;
      writeStoredValue(key, JSON.stringify({ ...modes, pan: view.pan.current, positions: Object.fromEntries(view.positions) }));
    }
    const unsubscribe = useEditorStore.subscribe((state, previous) => {
      if (state.project.id === id && !state.cleanView && state.zoom !== previous.zoom && modes.board === board)
        modes[field] = state.zoom;
    });
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    return () => {
      unsubscribe();
      save();
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", save);
    };
  }, [key, id, view, hydrated, board]);
  return view;
}
