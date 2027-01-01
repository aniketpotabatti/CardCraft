import { readShortcutBindings, DEFAULT_SHORTCUTS, type ShortcutId } from "../../app/shortcuts";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Group, Image, ImageOff, MousePointer2, ZoomIn, MoveDown, MoveUp, Trash2, Ungroup } from "lucide-react";

export interface CanvasMenuAction {
  label: string;
  icon: "copy" | "front" | "back" | "delete" | "image" | "remove-background" | "group" | "ungroup" | "zoom" | "select";
  onSelect: () => void;
  detail?: string;
  previewId?: string;
  danger?: boolean;
}

export function ContextMenu({
  x,
  y,
  actions, onPreview,
  onClose,
}: {
  x: number;
  y: number;
  actions: CanvasMenuAction[];
  onPreview?: (id?: string) => void;
  onClose: () => void;
}) {
  const [nested, setNested] = useState(false);
  const bindings = readShortcutBindings();
  const keys: Record<string, ShortcutId> = { Duplicate: "duplicate", Delete: "delete", Ungroup: "ungroup", "Group selection": "group" };
  const arrange = actions.filter(action => ["front", "back"].includes(action.icon));
  const visible = nested ? arrange : actions.filter(action => !arrange.includes(action));
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const bounds = menu.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8)),
    });
  }, [x, y, nested]);

  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector("button")?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" || (nested && event.key === "ArrowLeft")) {
        event.preventDefault();
        if (nested) {
          setNested(false);
          requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>("[aria-haspopup]")?.focus());
        } else onClose();
      }
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, [onClose, nested]);

  const icons = { copy: Copy, front: MoveUp, back: MoveDown, delete: Trash2, image: Image, "remove-background": ImageOff, group: Group, ungroup: Ungroup, zoom: ZoomIn, select: MousePointer2 };
  return createPortal((
    <div
      ref={ref}
      role="menu"
      className="fixed z-[100] max-h-[calc(100vh-16px)] min-w-44 overflow-auto rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface)] p-1 text-[var(--text-main)] shadow-2xl"
      style={{ left: position.left, top: position.top }}
      onPointerLeave={() => onPreview?.()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={event => {
        if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const items = Array.from(event.currentTarget.querySelectorAll("button"));
        const index = items.findIndex(button => button === document.activeElement);
        const step = event.key === "ArrowUp" ? -1 : 1;
        items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + step + items.length) % items.length]?.focus();
      }}
    >
      {nested && <button role="menuitem" className="w-full p-2 text-left text-xs" onClick={() => setNested(false)}>‹ Arrange</button>}
      {visible.map((action, index) => {
        const key = keys[action.label];
        const Icon = icons[action.icon];
        return (
          <button
            key={index}
            type="button"
            role="menuitem"
            className={`flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-surface-elevated)] ${action.danger ? "text-rose-500" : "text-[var(--text-secondary)]"}`}
            aria-label={action.label}
            aria-description={action.detail}
            onPointerEnter={() => onPreview?.(action.previewId)}
            onFocus={() => onPreview?.(action.previewId)}
            onClick={() => { action.onSelect(); onClose(); }}
          >
            <Icon className="size-3.5" /><span>{action.label}{action.detail && <small className="block text-[var(--text-muted)]">{action.detail}</small>}</span>
            {key && <kbd className="ml-auto pl-4 text-[10px] opacity-70">{bindings[key] ?? DEFAULT_SHORTCUTS[key][0]}</kbd>}
          </button>
        );
      })}
      {!nested && arrange.length > 0 && <button role="menuitem" aria-haspopup="menu"
        className="flex w-full justify-between rounded px-2.5 py-2 text-xs hover:bg-[var(--bg-surface-elevated)]"
        onKeyDown={event => { if (event.key === "ArrowRight") event.currentTarget.click(); }}
        onClick={() => { setNested(true); requestAnimationFrame(() => ref.current?.querySelectorAll("button")[1]?.focus()); }}>
        Arrange <span aria-hidden>›</span>
      </button>}
    </div>
  ), document.body);
}
