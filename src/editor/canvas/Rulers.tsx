import { useState, type PointerEvent } from "react";
import type { Slide } from "../../model/types";

type Guides = NonNullable<Slide["rulerGuides"]>;
type Axis = "x" | "y";

export function Rulers({ slide, scale, offset, save }: {
  slide: Slide;
  scale: number;
  offset: Record<Axis, number>;
  save: (guides: Guides) => void;
}) {
  const guides = slide.rulerGuides ?? [];
  const [drag, setDrag] = useState<{ axis: Axis; index: number; position: number }>();
  const step = Math.pow(10, Math.ceil(Math.log10(32 / scale)));
  const limit = (axis: Axis) => axis === "x" ? slide.width : slide.height;
  function position(event: PointerEvent, axis: Axis) {
    const rect = event.currentTarget.parentElement!.getBoundingClientRect();
    const point = axis === "x" ? event.clientX - rect.left : event.clientY - rect.top;
    return Math.round((point - offset[axis]) / scale);
  }
  function handlers(axis: Axis, index = -1) {
    return {
      onPointerDown(event: PointerEvent) {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ axis, index, position: position(event, axis) });
      },
      onPointerMove(event: PointerEvent) {
        if (drag) setDrag({ ...drag, position: position(event, axis) });
      },
      onPointerCancel() { setDrag(undefined); },
      onPointerUp(event: PointerEvent) {
        if (!drag) return;
        const next = guides.filter((_, i) => i !== index);
        const value = position(event, axis);
        if (value >= 0 && value <= limit(axis) && !next.some(g => g.axis === axis && g.position === value)) {
          next.push({ axis, position: value });
        }
        save(next);
        setDrag(undefined);
      },
    };
  }
  return <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
    {(["x", "y"] as const).map(axis => {
      const top = axis === "x";
      const start = Math.max(0, Math.ceil(-offset[axis] / step / scale));
      const count = Math.max(0, Math.min(150, Math.floor(limit(axis) / step) - start + 1));
      return <button key={axis} type="button" {...handlers(top ? "y" : "x")}
        title={top ? "Horizontal ruler" : "Vertical ruler"}
        className={"pointer-events-auto absolute left-0 top-0 touch-none overflow-hidden bg-[var(--bg-surface)] text-[9px] text-[var(--text-muted)] " +
          (top ? "h-4 w-full cursor-row-resize" : "h-full w-4 cursor-col-resize")}>
        {Array.from({length: count}, (_, i) => {
          const value = (start + i) * step;
          return <span key={value} className="absolute border-l pl-1" style={{
            [top ? "left" : "top"]: offset[axis] + value * scale, [top ? "top" : "left"]: 0,
            writingMode: top ? "horizontal-tb" : "vertical-rl",
          }}>{value}</span>;
        })}
      </button>;
    })}
    {guides.map(({ axis, position }, index) => <button key={index} {...handlers(axis, index)}
      title="Drag guide outside page to remove" aria-label={axis + " guide " + position}
      onKeyDown={event => {
        if (event.key === "Delete" || event.key === "Backspace") {
          event.stopPropagation();
          save(guides.filter((_, i) => i !== index));
        }
      }}
      className={"pointer-events-auto absolute touch-none border-cyan-400 " +
        (axis === "x" ? "top-0 h-full w-1 cursor-col-resize border-l" : "left-0 h-1 w-full cursor-row-resize border-t")}
      style={{ [axis === "x" ? "left" : "top"]: offset[axis] + position * scale, opacity: drag?.index === index ? 0 : 1 }}/>)}
    {drag && <div className={"absolute bg-cyan-400 " + (drag.axis === "x" ? "h-full w-px" : "h-px w-full")}
      style={{ [drag.axis === "x" ? "left" : "top"]: offset[drag.axis] + drag.position * scale }}/>}
  </div>;
}
