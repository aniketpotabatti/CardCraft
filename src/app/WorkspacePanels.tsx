import { useRef } from "react";
import { readStoredValue } from "../lib/safe-storage";

export type PanelSide = "left" | "right";
type WorkspacePanelPreferences = {
  leftWidth: number;
  rightWidth: number;
  leftOpen: boolean;
  rightOpen: boolean;
};
export const PANEL_PREFERENCES_KEY = "cardcraft:workspace-panel-preferences:v1";


const PANEL_LIMITS = {
  left: { min: 200, max: 440, default: 256 },
  right: { min: 240, max: 480, default: 280 },
} as const;

export function readWorkspacePanelPreferences(): WorkspacePanelPreferences {
  const compactViewport = typeof window !== "undefined" && window.innerWidth <= 900;
  const defaults = {
    leftWidth: PANEL_LIMITS.left.default,
    rightWidth: typeof window !== "undefined" && window.innerWidth < 1280 ? 288 : PANEL_LIMITS.right.default,
    leftOpen: !compactViewport,
    rightOpen: !compactViewport,
  };
  try {
    const saved = readStoredValue(PANEL_PREFERENCES_KEY);
    if (!saved) return defaults;
    const value: unknown = JSON.parse(saved);
    if (!value || typeof value !== "object") return defaults;
    const preferences = value as Partial<WorkspacePanelPreferences>;
    return {
      leftWidth: typeof preferences.leftWidth === "number" ? Math.min(PANEL_LIMITS.left.max, Math.max(PANEL_LIMITS.left.min, preferences.leftWidth)) : defaults.leftWidth,
      rightWidth: typeof preferences.rightWidth === "number" ? Math.min(PANEL_LIMITS.right.max, Math.max(PANEL_LIMITS.right.min, preferences.rightWidth)) : defaults.rightWidth,
      leftOpen: compactViewport ? false : typeof preferences.leftOpen === "boolean" ? preferences.leftOpen : defaults.leftOpen,
      rightOpen: compactViewport ? false : typeof preferences.rightOpen === "boolean" ? preferences.rightOpen : defaults.rightOpen,
    };
  } catch {
    return defaults;
  }
}

export function PanelResizeHandle({ side, width, onResize }: { side: PanelSide; width: number; onResize: (width: number) => void }) {
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  const limits = PANEL_LIMITS[side];
  const changeWidth = (nextWidth: number) => onResize(Math.min(limits.max, Math.max(limits.min, nextWidth)));
  return <div
    role="separator"
    aria-label={`Resize ${side} panel`}
    aria-orientation="vertical"
    aria-valuemin={limits.min}
    aria-valuemax={limits.max}
    aria-valuenow={Math.round(width)}
    tabIndex={0}
    title="Drag to resize · Double-click to reset"
    onPointerDown={(event) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragStart.current = { x: event.clientX, width };
    }}
    onPointerMove={(event) => {
      if (!dragStart.current) return;
      const direction = side === "left" ? 1 : -1;
      changeWidth(dragStart.current.width + (event.clientX - dragStart.current.x) * direction);
    }}
    onPointerUp={() => { dragStart.current = null; }}
    onPointerCancel={() => { dragStart.current = null; }}
    onLostPointerCapture={() => { dragStart.current = null; }}
    onDoubleClick={() => changeWidth(limits.default)}
    onKeyDown={(event) => {
      const direction = side === "left" ? 1 : -1;
      if (event.key === "ArrowRight") { event.preventDefault(); changeWidth(width + 16 * direction); }
      if (event.key === "ArrowLeft") { event.preventDefault(); changeWidth(width - 16 * direction); }
      if (event.key === "Home") { event.preventDefault(); changeWidth(limits.min); }
      if (event.key === "End") { event.preventDefault(); changeWidth(limits.max); }
    }}
    className={`absolute inset-y-0 z-30 w-1.5 touch-none cursor-col-resize outline-none transition-colors duration-150 hover:bg-sky-500/60 focus-visible:bg-sky-500/70 ${side === "left" ? "-right-[3px]" : "-left-[3px]"}`}
  />;
}
