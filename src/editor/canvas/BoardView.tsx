import { useViewport } from "./useViewport";
import { pageName } from "../../model/names";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Move } from "lucide-react";
import { SlidePreview } from "../panels/SlidePreview";
import { useEditorStore } from "../../model/store";

export function BoardView({ zoom, onOpenPage, memory }: { memory: {current: {x:number; y:number}}; zoom: number; onOpenPage: () => void }) {
  const project = useEditorStore((state) => state.project);
  const selectedId = useEditorStore((state) => state.selectedSlideId);
  const selectSlide = useEditorStore((state) => state.selectSlide);
  const [pan, setPan] = useState(memory.current);
  const dragStart = useRef<{ id: number; x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const root = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  useViewport(root, setPan, grid);
  useEffect(() => { memory.current = pan; }, [memory, pan]);
  const columns = Math.ceil(Math.sqrt(project.slides.length));
  return <div ref={root}
    aria-label="Infinite canvas"
    className="relative h-full w-full touch-none select-none overflow-hidden bg-inherit cursor-grab active:cursor-grabbing"
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      suppressClick.current = false;
      dragStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, moved: false };
    }}
    onPointerMove={(event) => {
      const start = dragStart.current;
      if (!start || start.id !== event.pointerId) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (!start.moved) {
        if (Math.hypot(x, y) < 5) return;
        start.moved = true;
        suppressClick.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      memory.current = { x: start.panX + x, y: start.panY + y };
      setPan(memory.current);
    }}
    onPointerUp={() => { dragStart.current = null; }}
    onPointerCancel={() => { dragStart.current = null; }}
    onPointerLeave={() => { if (!dragStart.current?.moved) dragStart.current = null; }}
    onLostPointerCapture={() => { dragStart.current = null; }}
    onClickCapture={event => {
      if (suppressClick.current && event.detail > 0) event.stopPropagation();
    }}
    onDoubleClickCapture={event => {
      if (suppressClick.current) event.stopPropagation();
    }}
    onDragStart={event => event.preventDefault()}
  >
    <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-1.5 rounded-md border border-[var(--border-base)] bg-[var(--bg-surface)]/90 px-2.5 py-1.5 text-[10px] text-[var(--text-muted)] shadow-sm backdrop-blur-sm">
      <Move className="size-3" /> Infinite canvas · drag to pan · Ctrl/⌘ + scroll to zoom
    </div>
    <div ref={grid} className="absolute left-1/2 top-1/2 grid w-max gap-x-12 gap-y-12 p-12" style={{ gridTemplateColumns: `repeat(${columns}, auto)`, transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`, transformOrigin: "center" }}>
      {project.slides.map((slide, index) => {
        const selected = slide.id === selectedId;
        const width = slide.width > slide.height ? 300 : 220;
        const label = pageName(slide, index);
        return <article key={slide.id} className="w-[220px]" style={{ width }}>
          <button type="button" onClick={() => selectSlide(slide.id)} onDoubleClick={() => { selectSlide(slide.id); onOpenPage(); }} aria-pressed={selected} className={`group relative block w-full overflow-hidden rounded-lg border bg-[var(--bg-surface)] p-1.5 text-left shadow-lg transition ${selected ? "border-sky-400 ring-2 ring-sky-400/30" : "border-[var(--border-strong)] hover:border-sky-400/60"}`}>
            <SlidePreview slide={slide} className="w-full rounded" style={{ aspectRatio: `${slide.width} / ${slide.height}` }} />
            <span className="absolute right-3 top-3 grid size-7 place-items-center rounded-md bg-black/65 text-white opacity-0 transition group-hover:opacity-100" aria-hidden="true"><ArrowUpRight className="size-4" /></span>
          </button>
          <div className="mt-2 flex items-baseline justify-between gap-2 px-1">
            <span onDoubleClick={() => { selectSlide(slide.id); onOpenPage(); }} className={`truncate text-[11px] ${selected ? "font-semibold text-sky-300" : "text-[var(--text-secondary)]"}`}>{index + 1}. {label}</span>
            <span className="shrink-0 text-[9px] text-[var(--text-muted)]">{slide.width}×{slide.height}</span>
          </div>
        </article>;
      })}
    </div>
    {project.slides.length > 2 && <div aria-label="Board minimap" role="group"
      className="absolute right-3 top-3 grid w-28 gap-1 rounded-md border border-[var(--border-base)] bg-[var(--bg-surface)]/95 p-2"
      style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }} onPointerDown={event => event.stopPropagation()}>
      {project.slides.map((slide, index) => <button key={slide.id} title={pageName(slide, index)}
        aria-pressed={slide.id === selectedId} className="aspect-square rounded-sm bg-[var(--text-muted)] hover:bg-sky-400 aria-pressed:bg-sky-500"
        onClick={() => {
          const board = grid.current!;
          const card = board.children[index] as HTMLElement;
          selectSlide(slide.id);
          setPan({ x: (board.offsetWidth / 2 - card.offsetLeft - card.offsetWidth / 2) * zoom,
            y: (board.offsetHeight / 2 - card.offsetTop - card.offsetHeight / 2) * zoom });
        }}/>)}
    </div>}
  </div>;
}
