import { useEffect, type RefObject } from "react";
import { useEditorStore } from "../../model/store";

type Point = { x: number; y: number };

export function useViewport(root: RefObject<HTMLDivElement | null>, move: (update: (pan: Point) => Point) => void,
  board?: RefObject<HTMLDivElement | null>, disabled = false) {
  useEffect(() => {
    const element = root.current;
    if (!element || disabled) return;
    const wheel = (event: WheelEvent) => {
      if ((event.target as HTMLElement).closest("input, textarea, [contenteditable=true], [role=menu]")) return;
      if (!board && event.altKey && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      const dy = event.deltaY * unit;
      if (!event.ctrlKey && !event.metaKey) {
        move(pan => ({ x: pan.x - event.deltaX * unit, y: pan.y - dy }));
        return;
      }
      const bounds = element.getBoundingClientRect();
      const x = event.clientX - bounds.left - bounds.width / 2;
      const y = event.clientY - bounds.top - bounds.height / 2;
      const state = useEditorStore.getState();
      state.setZoom(Math.max(board ? 0.001 : 0.4, state.zoom * Math.exp(-dy * 0.004)));
      const ratio = useEditorStore.getState().zoom / state.zoom;
      move(pan => ({ x: x + (pan.x - x) * ratio, y: y + (pan.y - y) * ratio }));
    };
    const fit = () => {
      const grid = board?.current;
      const zoom = grid ? Math.min((element.clientWidth - 32) / grid.offsetWidth,
        (element.clientHeight - 100) / grid.offsetHeight) : 1;
      useEditorStore.getState().setZoom(zoom);
      move(() => ({ x: 0, y: grid ? -24 : 0 }));
    };
    element.addEventListener("wheel", wheel, { passive: false, capture: true });
    window.addEventListener("cardcraft:fit", fit);
    return () => {
      element.removeEventListener("wheel", wheel, true);
      window.removeEventListener("cardcraft:fit", fit);
    };
  }, [root, move, board, disabled]);
}
