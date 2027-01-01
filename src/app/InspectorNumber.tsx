import { units, usePreferences } from "./EditorPreferences";
import { useRef, useState } from "react";
import { applySliderChange, beginSliderDrag } from "../model/slider-history";

// Parse arithmetic only. Reject incomplete expressions and non-finite results.
function calculate(input: string): number | undefined {
  const source = input.trim();
  if (!source || source.length > 100) return;
  const tokens = source.match(/\d+(?:\.\d*)?|\.\d+|\S/g) ?? [];
  let index = 0;
  function factor(): number {
    const token = tokens[index++];
    if (token === "-") return -factor();
    if (token === "+") return factor();
    if (token !== "(") return Number(token);
    const result = sum();
    return tokens[index++] === ")" ? result : NaN;
  }
  function product() {
    let result = factor();
    while (tokens[index] === "*" || tokens[index] === "/") {
      result = tokens[index++] === "*" ? result * factor() : result / factor();
    }
    return result;
  }
  function sum() {
    let result = product();
    while (tokens[index] === "+" || tokens[index] === "-") {
      result = tokens[index++] === "+" ? result + product() : result - product();
    }
    return result;
  }
  const result = sum();
  if (index === tokens.length && Number.isFinite(result)) return result;
}

type Props = {
  label: string;
  unit?: string;
  value?: number;
  reset?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
};

export function InspectorNumber({label, unit, value, reset, min = -100000, max = 100000, onChange}: Props) {
  const preference = usePreferences(s => s.unit);
  const display = !unit && ["X", "Y", "W", "H", "Width", "Height"].includes(label) ? preference : "px";
  const scale = units[display];
  if (scale !== 1) {
    unit = display;
    if (value !== undefined) value = Number((value / scale).toFixed(5));
    if (reset !== undefined) reset /= scale;
    min /= scale;
    max /= scale;
  }
  const [draft, setDraft] = useState<string>();
  const drag = useRef<{x: number; value: number} | null>(null);
  function change(next: number) {
    const bounded = Math.min(max, Math.max(min, next));
    if (bounded !== value) onChange(bounded * scale);
  }
  function commit() {
    if (draft === undefined) return;
    const result = calculate(draft);
    if (result !== undefined) change(result);
    setDraft(undefined);
  }
  return <label className="flex min-w-0 items-center gap-1 rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-1.5 text-[11px] text-[var(--text-muted)] focus-within:border-sky-500">
    <span className="shrink-0 touch-none select-none cursor-ew-resize py-1"
      title={reset === undefined ? "Drag to adjust" : "Drag to adjust · Double-click to reset"}
      onDoubleClick={() => { if (reset !== undefined) change(reset); }}
      onPointerDown={event => {
        if (event.currentTarget.closest("fieldset:disabled") || event.button !== 0 || value === undefined) return;
        beginSliderDrag(event);
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {x: event.clientX, value};
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerMove={event => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const step = event.shiftKey ? 10 : event.altKey ? 0.1 : 1;
        const next = drag.current.value + (event.clientX - drag.current.x) * step;
        applySliderChange(() => change(Number(next.toFixed(4))));
      }}>{label}</span>
    <input type="text" role="spinbutton" aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
      className="h-8 w-full min-w-0 bg-transparent px-1 text-xs tabular-nums text-[var(--text-main)] outline-none"
      placeholder="Mixed" value={draft ?? value ?? ""} onChange={event => setDraft(event.target.value)}
      onBlur={commit} onKeyDown={event => {
        if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === "Escape") { event.stopPropagation(); setDraft(undefined); }
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const step = event.shiftKey ? 10 : event.altKey ? 0.1 : 1;
          const base = calculate(draft ?? "") ?? value ?? 0;
          change(Number((base + (event.key === "ArrowUp" ? step : -step)).toFixed(4)));
          setDraft(undefined);
        }
      }}/>
    {unit}
  </label>;
}
