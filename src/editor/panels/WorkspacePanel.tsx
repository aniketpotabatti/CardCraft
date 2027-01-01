import { isolate, leaveIsolation, scopedSlide, useIsolation } from "../../model/isolation";
import { readStoredJson, writeStoredValue } from "../../lib/safe-storage";
import { BrandManager } from "./BrandManager";
import { pageName, layerName } from "../../model/names";
import { frameAncestors, isFrame, isGroup, layerIsLocked, orderedLayers, subtreeIds } from "../../model/frames";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, Eye, EyeOff, Lock, Plus, Trash2, Unlock, ChevronDown, ChevronRight, Hash, Image as ImageIcon, Type as TypeIcon, Circle } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Button, Field, Input, Modal } from "../../app/ui";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { MAX_PROJECT_PAGES } from "../../model/validation";
import { activeLayers, activeSlide, useEditorStore } from "../../model/store";
import { SlidePreview } from "./SlidePreview";
import { Fragment, useEffect, useState, useRef } from "react";
import type { Slide } from "../../model/types";

export function FigmaLeftSidebar({ onOpenPage, active, onExportSection }: { onExportSection: (name: string) => void; onOpenPage: () => void; active: boolean }) {
  const [query, setQuery] = useState("");
  const [split, setSplit] = useState(() => {
    const value = readStoredJson<number>("cardcraft:page-split", 40);
    return Number.isFinite(value) ? Math.min(75, Math.max(20, value)) : 40;
  });
  const [pagesCollapsed, setPagesCollapsed] = useState(false);
  const [layersCollapsed, setLayersCollapsed] = useState(false);
  const slides = useEditorStore(state => state.project.slides);
  const selected = useEditorStore(state => state.selectedLayerIds);
  const results = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const [lastSelection, setLastSelection] = useState(selected);
  if (lastSelection !== selected) {
    setLastSelection(selected);
    if (selected.length) setLayersCollapsed(false);
  }
  const reveal = (pageId: string, layerId?: string) => {
    const state = useEditorStore.getState();
    state.selectSlide(pageId);
    if (layerId) state.selectLayer(layerId);
    setQuery("");
    setPagesCollapsed(false);
    setLayersCollapsed(false);
    onOpenPage();
    search.current?.focus();
  };
  const match = term ? slides.flatMap((page, index) => {
    const name = pageName(page, index);
    const pages = (name.toLowerCase().includes(term) || page.section?.toLowerCase().includes(term))
      ? [{ pageId: page.id, label: name, layerId: undefined, detail: page.section ?? "Page" }] : [];
    return [...pages, ...orderedLayers(page.layers, true).filter(layer => layerName(layer).toLowerCase().includes(term))
      .map(layer => ({ pageId: page.id, layerId: layer.id, label: layerName(layer), detail: name }))];
  }) : [];

  return <div className="flex h-full min-h-0 flex-col text-[var(--text-secondary)]" onKeyDown={event => {
    if (event.key === "Escape" && query) {
      event.preventDefault();
      setQuery("");
      search.current?.focus();
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && term) {
      const buttons = Array.from(results.current?.querySelectorAll("button") ?? []);
      if (!buttons.length) return;
      event.preventDefault();
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "ArrowUp" && i <= 0) search.current?.focus();
      else buttons[Math.min(buttons.length - 1, i + (event.key === "ArrowDown" ? 1 : -1))]?.focus();
    }
  }}>
    <div className="border-b border-[var(--border-base)] p-2">
      <Input ref={search} aria-label="Search pages and layers" placeholder="Search pages and layers" data-workspace-search
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && match[0]) reveal(match[0].pageId, match[0].layerId); }} />
    </div>
    {term && <div ref={results} className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="File search results">
      {match.map(result => <button type="button" key={result.pageId + (result.layerId ?? "")} onClick={() => reveal(result.pageId, result.layerId)}
        className="grid w-full gap-0.5 rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--bg-surface-elevated)]">
        <span className="truncate">{result.label}</span><span className="truncate text-[10px] text-[var(--text-muted)]">{result.detail}</span>
      </button>)}
      {!match.length && <p role="status" className="p-2 text-xs">No matching pages or layers.</p>}
    </div>}
    <div hidden={Boolean(term)} className={term ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
      <section className="flex min-h-0 flex-col border-b border-[var(--border-base)]"
        style={{ flex: pagesCollapsed ? "none" : layersCollapsed ? 1 : "0 0 " + split + "%" }}>
        <div className="flex items-center justify-between px-3 py-2">
          <button type="button" aria-expanded={!pagesCollapsed} onClick={() => setPagesCollapsed(!pagesCollapsed)}
            className="flex items-center gap-1.5 text-xs font-semibold">
            {pagesCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />} Pages
          </button>
          <PagesHeaderActions onOpenPage={onOpenPage} />
        </div>
        <div hidden={pagesCollapsed} className="min-h-0 flex-1 overflow-y-auto"><PagesList onExportSection={onExportSection} onOpenPage={onOpenPage} /></div>
      </section>
      {!pagesCollapsed && !layersCollapsed && (
        <div role="separator" aria-label="Resize pages and layers" aria-orientation="horizontal"
          aria-valuenow={split} aria-valuemin={20} aria-valuemax={75} tabIndex={0}
          className="flex h-2 shrink-0 touch-none cursor-row-resize items-center justify-center hover:bg-sky-500/15 focus-visible:ring-1 focus-visible:ring-sky-500"
          onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const rect = event.currentTarget.parentElement!.getBoundingClientRect();
            setSplit(Math.min(75, Math.max(20, Math.round(100 * (event.clientY - rect.top) / rect.height))));
          }}
          onLostPointerCapture={() => writeStoredValue("cardcraft:page-split", String(split))}
          onKeyDown={event => {
            if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const next = event.key === "Home" ? 20 : event.key === "End" ? 75 :
              Math.min(75, Math.max(20, split + (event.key === "ArrowUp" ? -5 : 5)));
            setSplit(next);
            writeStoredValue("cardcraft:page-split", String(next));
          }}>
          <span className="h-0.5 w-8 rounded bg-[var(--border-strong)]" />
        </div>
      )}
      <section className={layersCollapsed ? "shrink-0" : "flex min-h-0 flex-1 flex-col"}>
        <div className="flex items-center px-3 py-2">
          <button type="button" aria-expanded={!layersCollapsed} onClick={() => setLayersCollapsed(!layersCollapsed)}
            className="flex items-center gap-1.5 text-xs font-semibold">
            {layersCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />} Layers
          </button>
        </div>
        <div hidden={layersCollapsed} className="min-h-0 flex-1 overflow-y-auto"><LayersList onOpenPage={onOpenPage} visible={active && !layersCollapsed && !term} /></div>
      </section>
    </div>
  </div>;
}

function PagesHeaderActions({ onOpenPage }: { onOpenPage: () => void }) {
  const addSlide = useEditorStore((state) => state.addSlide);
  const count = useEditorStore(state => state.project.slides.length);
  return (
    <button
      type="button"
      onClick={() => { addSlide(); onOpenPage(); }}
      aria-label="Add page"
      title={count >= MAX_PROJECT_PAGES ? "200-page limit reached" : "Add page"}
      disabled={count >= MAX_PROJECT_PAGES}
      className="grid size-5 place-items-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
    >
      <Plus className="size-3.5" />
    </button>
  );
}

function PagesList({ onOpenPage, onExportSection }: { onExportSection: (name: string) => void; onOpenPage: () => void }) {
  const slides = useEditorStore((state) => state.project.slides);
  const deleted = useEditorStore(state => state.project.deletedPages);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [showDeleted, setShowDeleted] = useState(false);
  const [lastDeleted, setLastDeleted] = useState<string>();
  const [edit, setEdit] = useState<{ id: string; kind: "name" | "section" }>();
  const editing = slides.find(page => page.id === edit?.id);
  const full = slides.length >= MAX_PROJECT_PAGES;
  const restore = (id: string) => {
    useEditorStore.getState().restoreDeletedPage(id);
    setLastDeleted(undefined);
    onOpenPage();
  };
  const remove = (id: string) => {
    if (slides.length <= 1) return;
    useEditorStore.getState().deleteSlide(id);
    setLastDeleted(id);
  };
  const selectedId = useEditorStore((state) => state.selectedSlideId);
  const selectSlide = useEditorStore((state) => state.selectSlide);
  const reorderSlides = useEditorStore((state) => state.reorderSlides);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const onDragEnd = (event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id) return;
    const from = slides.findIndex((slide) => slide.id === event.active.id);
    const to = slides.findIndex((slide) => slide.id === event.over?.id);
    if (from >= 0 && to >= 0) reorderSlides(from, to);
  };

  return (
    <div className="px-2 pb-2">
      {full && <p role="status" className="px-2 py-1 text-[10px] text-[var(--text-muted)]">This project has reached 200 pages.</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={slides.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <div className="grid gap-1">
            {slides.map((slide, index) => {
              const isSelected = slide.id === selectedId;
              const title =
                pageName(slide, index);
              return (
                <Fragment key={slide.id}>
                {(slide.section || index > 0) && slide.section !== slides[index - 1]?.section &&
                  <div className="flex items-center justify-between px-2"><h3 className="min-w-0 truncate text-xs">
                  {slide.section ? <button aria-expanded={!collapsed.includes(slide.section)} onClick={() => setCollapsed(old => old.includes(slide.section!) ? old.filter(name => name !== slide.section) : [...old, slide.section!])}>{slide.section}<span aria-hidden="true" className="ml-2 opacity-60">{slides.filter(page => page.section === slide.section).length}</span></button> : "Unsectioned"}</h3>
                  {slide.section && <Menu.Root><Menu.Trigger aria-label={`Actions for section ${slide.section}`}><MoreHorizontal size={15}/></Menu.Trigger><Menu.Portal><Menu.Content className="workspace-actions-menu">{(["duplicate", "up", "down"] as const).map(action => <Menu.Item key={action}
                              disabled={(action === "duplicate" && slides.length + slides.filter(page => page.section === slide.section).length > MAX_PROJECT_PAGES)
                                || (action === "up" && slides[0].section === slide.section)
                                || (action === "down" && slides.at(-1)?.section === slide.section)}
                              onSelect={() => useEditorStore.getState().arrangePageSection(slide.section!, action)}>
                              {action === "duplicate" ? "Duplicate section" : `Move section ${action}`}
                            </Menu.Item>)}
                          
                    <Menu.Item onSelect={() => onExportSection(slide.section!)}>Export section…</Menu.Item>
                  </Menu.Content></Menu.Portal></Menu.Root>}</div>}
                {(!slide.section || !collapsed.includes(slide.section)) && <SortablePageItem
                  slide={slide}
                  title={title}
                  isSelected={isSelected}
                  onSelect={() => { selectSlide(slide.id); onOpenPage(); }}
                  onDelete={() => remove(slide.id)}
                  actions={<Menu.Root>
                    <Menu.Trigger asChild><button type="button" aria-label={`Actions for ${title}`} className="grid size-7 shrink-0 place-items-center rounded hover:bg-[var(--bg-surface-elevated)]"><MoreHorizontal size={15} /></button></Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Content align="start" sideOffset={4} className="workspace-actions-menu">
                        <Menu.Item onSelect={() => setEdit({ id: slide.id, kind: "name" })}>Rename page</Menu.Item>
                        <Menu.Item disabled={full} onSelect={() => { useEditorStore.getState().duplicateActiveSlide(slide.id); onOpenPage(); }}>Duplicate page</Menu.Item>
                        <Menu.Item onSelect={() => setEdit({ id: slide.id, kind: "section" })}>Move to section</Menu.Item>
                        <Menu.Item disabled={index === 0} onSelect={() => reorderSlides(index, index - 1)}>Move page up</Menu.Item>
                        <Menu.Item disabled={index === slides.length - 1} onSelect={() => reorderSlides(index, index + 1)}>Move page down</Menu.Item>
                        <Menu.Item disabled={slides.length <= 1} onSelect={() => remove(slide.id)}>Delete page</Menu.Item>

                      </Menu.Content>
                    </Menu.Portal>
                  </Menu.Root>}
                />}
                </Fragment>
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
      {lastDeleted && deleted?.some(item => item.page.id === lastDeleted) && <div role="status" className="flex items-center justify-between gap-2 px-2 py-1 text-xs">
        Page deleted <Button variant="ghost" className="h-6 px-1" disabled={full} onClick={() => restore(lastDeleted)}>Undo page deletion</Button>
      </div>}
      <button type="button" aria-expanded={showDeleted} onClick={() => setShowDeleted(value => !value)} className="px-2.5 py-2 text-left text-[11px]">
        Recently deleted{deleted?.length ? ` (${deleted.length})` : ""}
      </button>
      {showDeleted && <ul className="grid gap-1 px-2">
        {!deleted?.length && <li className="text-[10px] text-[var(--text-muted)]">No deleted pages.</li>}
        {deleted?.map(item => <li key={item.page.id} className="flex items-center justify-between gap-1 text-[11px]">
          <span className="min-w-0 truncate">{pageName(item.page, item.index)}</span>
          <Button variant="ghost" className="h-6 px-1" disabled={full} aria-label={`Restore ${pageName(item.page, item.index)}`} onClick={() => restore(item.page.id)}>Restore</Button>
        </li>)}
      </ul>}
      <Modal open={Boolean(editing && edit)} title={edit?.kind === "section" ? "Move page to section" : "Rename page"}
        onOpenChange={open => { if (!open) setEdit(undefined); }}>
        {edit && editing && <form key={edit.id + edit.kind} className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("value") ?? "");
          const state = useEditorStore.getState();
          if (edit.kind === "name") state.renamePage(edit.id, value); else state.setPageSection(edit.id, value);
          setEdit(undefined);
        }}>
          <Field label={edit.kind === "name" ? "Page name" : "Section name"}>
            <Input name="value" autoFocus defaultValue={edit.kind === "name" ? editing.name : editing.section}
              maxLength={edit.kind === "name" ? 256 : 80} required={edit.kind === "name"} />
          </Field>
          <Button variant="accent" type="submit">Save</Button>
        </form>}
      </Modal>
    </div>
  );
}

function SortablePageItem({
  slide,
  title,
  isSelected,
  onSelect,
  onDelete,
  actions,
}: {
  slide: Slide;
  title: string;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  actions: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: slide.id,
  });

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`flex items-center ${isDragging ? "relative z-10" : ""}`}>
    <button
      type="button"
      onClick={onSelect}
      {...attributes}
      {...listeners}
      aria-current={isSelected ? "page" : undefined}
      onKeyDown={event => { if (event.key === "Delete") { event.preventDefault(); onDelete(); } }}
      className={`group flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
        isSelected
          ? "bg-[#0c8ce9]/12 font-medium text-[#0c8ce9]"
          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
      } ${isDragging ? "z-10 opacity-70 shadow-lg" : ""}`}
    >
      <span className="size-2 rounded-full border border-current opacity-70" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
    </button>
    {actions}
    </div>
  );
}

function LayersList({ onOpenPage, visible }: { onOpenPage: () => void; visible: boolean }) {
  const live = useEditorStore(state => activeSlide(state));
  const scope = useIsolation(state => state.scope);
  const slide = scopedSlide(live, scope);
  useEffect(() => {
    if (scope && (scope.page !== live?.id || live === slide)) leaveIsolation();
  }, [scope, live, slide]);
  const selected = useEditorStore((state) => state.selectedLayerIds);
  const selectLayer = useEditorStore((state) => state.selectLayer);
  const toggleLayer = useEditorStore((state) => state.toggleLayer);
  const updateLayer = useEditorStore((state) => state.updateLayer);
  const layers = slide?.layers ?? [];
  const byId = new Map(layers.map(layer => [layer.id, layer]));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string>();
  const anchor = useRef<string | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const selectLayers = useEditorStore(state => state.selectLayers);
  const [filter, setFilter] = useState("all");
  const filtered = orderedLayers(layers, true).filter(layer => {
    if (filter === "all") return !frameAncestors(layer, byId).some(parent => collapsed.has(parent.id));
    if (filter === "hidden") return layer.visible === false;
    if (filter === "locked") return layerIsLocked(layer, byId);
    if (filter === "selected") return selected.includes(layer.id);
    return (isGroup(layer) ? "group" : isFrame(layer) ? "frame" : layer.type) === filter;
  });
  function setVisibility(visible: boolean) {
    useEditorStore.getState().updateLayers(selected.map(id => ({ id, patch: { visible } })));
  }

  const virtual=filtered.length>80;
  const rowHeight=36;
  const [first,setFirst]=useState(0);
  const startRow=virtual?Math.min(first,Math.max(0,filtered.length-48)):0;
  const shown=virtual?filtered.slice(startRow,startRow+48):filtered;
  useEffect(()=>{
    const list=rows.current;
    const viewport=list?.closest<HTMLElement>(".overflow-y-auto");
    if(!visible || !virtual || !list || !viewport) return;
    const measure=()=>{
      const offset=viewport.getBoundingClientRect().top-list.getBoundingClientRect().top;
      setFirst(Math.max(0,Math.floor(offset/rowHeight)-8));
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(viewport);
    viewport.addEventListener("scroll",measure,{passive:true});
    return ()=>{observer.disconnect();viewport.removeEventListener("scroll",measure);};
  },[virtual,visible,slide?.id,filtered.length]);

  const [revealed, setRevealed] = useState({ selected, page: slide?.id });
  if (revealed.selected !== selected || revealed.page !== slide?.id) {
    setRevealed({ selected, page: slide?.id });
    const parents = selected.flatMap(id => byId.has(id) ? frameAncestors(byId.get(id)!, byId) : []);
    if (parents.some(parent => collapsed.has(parent.id))) {
      setCollapsed(new Set([...collapsed].filter(id => !parents.some(parent => parent.id === id))));
    }
  }
  useEffect(() => {
    if (selected.length) pending.current = true;
  }, [selected, slide?.id]);
  useEffect(() => {
    if (!visible || !pending.current) return;
    const row = rows.current?.querySelector('[data-selected="true"]');
    if (!row && virtual && rows.current) {
      const index=filtered.findIndex(layer=>selected.includes(layer.id));
      const viewport=rows.current.closest<HTMLElement>(".overflow-y-auto");
      if(viewport && index>=0) {
        viewport.scrollTop+=rows.current.getBoundingClientRect().top-viewport.getBoundingClientRect().top+index*rowHeight;
        setFirst(Math.max(0,index-8));
      }
      return;
    }
    if (!row) return;
    row.scrollIntoView({ block: "nearest", inline: "nearest" });
    pending.current = false;
  }, [visible, selected, collapsed, startRow, virtual, filtered]);

  function selectRow(event: React.MouseEvent, id: string) {
    onOpenPage();
    const start = filtered.findIndex(item => item.id === anchor.current);
    const end = filtered.findIndex(item => item.id === id);
    if (event.shiftKey && start >= 0) {
      selectLayers(filtered.slice(Math.min(start, end), Math.max(start, end) + 1).map(item => item.id));
    } else {
      if (event.ctrlKey || event.metaKey) toggleLayer(id); else selectLayer(id);
      anchor.current = id;
    }
  }

  return (
    <div className="flex h-full flex-col px-2 pb-2">
      <div className="mb-1 flex shrink-0 items-center gap-1">
        <select aria-label="Filter layers" value={filter} onChange={event => {
          setFilter(event.target.value);
          event.target.closest(".overflow-y-auto")?.scrollTo(0, 0);
        }} className="h-7 min-w-0 flex-1 rounded-md bg-[var(--bg-input)] px-2 text-xs">
          <option value="all">All layers</option>
          {["text", "image", "shape", "frame", "group", "locked", "hidden", "selected"].map(value =>
            <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
        </select>
        {scope ? <button className="text-xs text-sky-500" onClick={leaveIsolation}>Exit isolation</button>
          : selected.length > 0 && slide && <button title="Isolate selection" className="text-xs"
            onClick={() => { onOpenPage(); isolate(slide.id, selected); }}>Isolate</button>}
        {selected.length > 1 && [true, false].map(show => (
          <button key={String(show)} title={show ? "Show selected layers" : "Hide selected layers"}
            className="rounded p-1.5 hover:bg-sky-500/10" onClick={() => setVisibility(show)}>
            {show ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
        ))}
      </div>
      <div ref={rows}>
        {filtered.length ? (
          <div className="grid gap-0.5" style={virtual?{
            paddingTop:startRow*rowHeight,paddingBottom:(filtered.length-startRow-shown.length)*rowHeight,
            gridAutoRows:rowHeight-2
          }:undefined}>
            {shown.map((layer) => {
              const isSelected = selected.includes(layer.id);
              const label = layerName(layer);
              const locked = layerIsLocked(layer, byId);
              const descendants = subtreeIds(layers, [layer.id]);
              const frames = layers.filter(isFrame).filter(frame => !frame.isGroup && !frame.isMask &&
                !descendants.has(frame.id) && layer.parentId !== frame.id && !layerIsLocked(frame, byId));
              return (
                <div
                  key={layer.id}
                  data-layer-row={layer.id} data-selected={isSelected}
                  style={{ boxShadow: layer.labelColor ? "inset 3px 0 " + layer.labelColor : undefined, paddingInlineStart: 6 + frameAncestors(layer, byId).length * 12 }}
                  className={`group flex min-w-0 items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
                    isSelected
                      ? "bg-[#0c8ce9]/12 font-medium text-[#0c8ce9]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
                  }`}
                >
                  {layer.type === "shape" && layer.isFrame && layers.some(child => child.parentId === layer.id) && <button type="button"
                    aria-label={`${collapsed.has(layer.id) ? "Expand" : "Collapse"} ${isGroup(layer) ? "group" : "frame"}`} aria-expanded={!collapsed.has(layer.id)}
                    onClick={() => setCollapsed(previous => { const next = new Set(previous); if (next.has(layer.id)) next.delete(layer.id); else next.add(layer.id); return next; })}>
                    {collapsed.has(layer.id) ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                  </button>}
                  {renaming === layer.id ? <input autoFocus aria-label={isGroup(layer) ? "Group name" : "Layer name"} defaultValue={label} maxLength={256}
                    className="min-w-0 flex-1 rounded bg-[var(--bg-input)] px-1 text-xs"
                    onBlur={event => {
                      const name = event.currentTarget.value.trim();
                      if (name && name !== label) updateLayer(layer.id, { name });
                      setRenaming(undefined);
                    }}
                    onKeyDown={event => {
                      if (event.key === "Enter") event.currentTarget.blur();
                      if (event.key === "Escape") { event.stopPropagation(); event.currentTarget.value = label; event.currentTarget.blur(); }
                    }} /> : <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={event => selectRow(event, layer.id)}
                    onDoubleClick={isGroup(layer) && !locked ? () => setRenaming(layer.id) : undefined}
                    onKeyDown={event => {
                      if (locked) return;
                      if (event.key === "F2") { event.preventDefault(); setRenaming(layer.id); }
                      if (event.altKey && ["ArrowUp", "ArrowDown"].includes(event.key)) {
                        event.preventDefault();
                        useEditorStore.getState().moveLayer(layer.id, event.key === "ArrowUp" ? "up" : "down");
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 truncate text-left text-xs"
                  >
                    <span className="shrink-0 text-[var(--text-muted)] group-hover:text-inherit">
                      {layer.type === "text" ? (
                        <TypeIcon className="size-3.5" />
                      ) : layer.type === "image" ? (
                        <ImageIcon className="size-3.5" />
                      ) : layer.shape === "ellipse" ? (
                        <Circle className="size-3.5" />
                      ) : (
                        isGroup(layer) ? <span aria-hidden="true">▧</span> : <Hash className="size-3.5" />
                      )}
                    </span>
                    <span
                      className={`truncate ${
                        layer.visible === false ? "line-through opacity-45" : ""
                      }`}
                    >
                      {label}
                    </span>
                  </button>}

                  <div className="flex items-center opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => updateLayer(layer.id, { visible: layer.visible === false })}
                      title={layer.visible === false ? "Show layer" : "Hide layer"}
                      className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    >
                      {layer.visible === false ? (
                        <EyeOff className="size-3" />
                      ) : (
                        <Eye className="size-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateLayer(layer.id, { locked: !layer.locked })}
                      title={layer.locked ? "Unlock layer" : "Lock layer"}
                      className={`rounded p-1 ${
                        layer.locked
                          ? "text-amber-500 opacity-100"
                          : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                      }`}
                    >
                      {layer.locked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                    </button>
                    <Menu.Root>
                      <Menu.Trigger asChild><button type="button" aria-label={`Layer actions for ${label}`}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]"><MoreHorizontal size={13} /></button></Menu.Trigger>
                      <Menu.Portal><Menu.Content className="workspace-actions-menu" sideOffset={4}>
                        <Menu.Sub>
                          <Menu.SubTrigger disabled={locked}>Color label <ChevronRight size={12} /></Menu.SubTrigger>
                          <Menu.Portal><Menu.SubContent className="workspace-actions-menu">
                            {Object.entries({ Red: "#ef4444", Orange: "#f97316", Green: "#22c55e", Blue: "#3b82f6", Violet: "#a855f7", None: "" }).map(([name, color]) =>
                              <Menu.Item key={name} onSelect={() => updateLayer(layer.id, { labelColor: color || undefined })}>
                                <span className="size-3 rounded-full" style={{ background: color }} />{name}
                              </Menu.Item>)}
                          </Menu.SubContent></Menu.Portal>
                        </Menu.Sub>
                        <Menu.Item disabled={locked} onSelect={() => useEditorStore.getState().moveLayer(layer.id, "up")}>Move layer up</Menu.Item>
                        <Menu.Item disabled={locked} onSelect={() => useEditorStore.getState().moveLayer(layer.id, "down")}>Move layer down</Menu.Item>
                        <Menu.Item disabled={locked || !layer.parentId} onSelect={() =>
                          useEditorStore.getState().reparentLayers([layer.id], layer.parentId ? byId.get(layer.parentId)?.parentId : undefined)}>Move out of frame</Menu.Item>
                        <Menu.Sub>
                          <Menu.SubTrigger disabled={locked || !frames.length}>Move into frame <ChevronRight size={12} /></Menu.SubTrigger>
                          <Menu.Portal><Menu.SubContent className="workspace-actions-menu" sideOffset={4}>
                            {frames.map(frame => <Menu.Item key={frame.id} onSelect={() =>
                              useEditorStore.getState().reparentLayers([layer.id], frame.id)}>{layerName(frame)}</Menu.Item>)}
                          </Menu.SubContent></Menu.Portal>
                        </Menu.Sub>
                      </Menu.Content></Menu.Portal>
                    </Menu.Root>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid h-32 place-items-center text-center text-xs text-[var(--text-muted)]">
            {layers.length ? "No layers match search." : "No layers on this page."}
          </div>
        )}
      </div>
    </div>
  );
}

export function PagesPanel() {
  const slides = useEditorStore((state) => state.project.slides);
  const selectedId = useEditorStore((state) => state.selectedSlideId);
  const selectSlide = useEditorStore((state) => state.selectSlide);
  const addSlide = useEditorStore((state) => state.addSlide);
  const duplicateSlide = useEditorStore((state) => state.duplicateActiveSlide);
  const deleteSlide = useEditorStore((state) => state.deleteSlide);
  const reorderSlides = useEditorStore((state) => state.reorderSlides);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const onDragEnd = (event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id) return;
    const from = slides.findIndex((slide) => slide.id === event.active.id);
    const to = slides.findIndex((slide) => slide.id === event.over?.id);
    if (from >= 0 && to >= 0) reorderSlides(from, to);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[var(--border-base)] px-3 py-2.5">
        <span className="text-[10px] text-[var(--text-muted)]">
          {slides.length} {slides.length === 1 ? "page" : "pages"}
        </span>
        <div className="flex gap-1">
          <Button variant="ghost" className="h-7 w-7 p-0" onClick={addSlide} title="Add page">
            <Plus className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            className="h-7 w-7 p-0"
            onClick={() => duplicateSlide()}
            title="Duplicate current page"
          >
            <Copy className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            className="h-7 w-7 p-0 text-rose-400"
            onClick={() => deleteSlide(selectedId)}
            disabled={slides.length <= 1}
            title="Delete current page"
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext
            items={slides.map((slide) => slide.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="grid gap-2">
              {slides.map((slide, index) => (
                <SortablePage
                  key={slide.id}
                  slide={slide}
                  index={index}
                  total={slides.length}
                  selected={slide.id === selectedId}
                  onSelect={() => selectSlide(slide.id)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}

function SortablePage({
  slide,
  index,
  total,
  selected,
  onSelect,
}: {
  slide: Slide;
  index: number;
  total: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: slide.id,
  });
  const title = pageName(slide, index);
  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onSelect}
      {...attributes}
      {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group flex items-center gap-2.5 rounded-lg border p-2 text-left transition ${
        selected
          ? "border-sky-500/60 bg-sky-500/10 ring-1 ring-sky-500/20"
          : "border-[var(--border-base)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-elevated)]"
      } ${isDragging ? "z-10 opacity-70 shadow-xl" : ""}`}
      aria-current={selected ? "page" : undefined}
    >
      <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border-base)] bg-[var(--bg-app)]">
        <SlidePreview
          slide={slide}
          className="size-full"
          style={{ aspectRatio: `${slide.width} / ${slide.height}` }}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11px] font-medium text-[var(--text-main)]">{title}</div>
        <div className="mt-1 text-[10px] text-[var(--text-muted)]">
          Page {index + 1} <span className="opacity-50">/</span> {total}
        </div>
        <div className="text-[9px] text-[var(--text-muted)]">
          {slide.width} × {slide.height}
        </div>
      </div>
    </button>
  );
}

export function LayersPanel() {
  const slide = useEditorStore((state) => activeSlide(state));
  const selected = useEditorStore((state) => state.selectedLayerIds);
  const active = useEditorStore(useShallow(activeLayers));
  const selectLayer = useEditorStore((state) => state.selectLayer);
  const toggleLayer = useEditorStore((state) => state.toggleLayer);
  const updateLayer = useEditorStore((state) => state.updateLayer);
  const [query, setQuery] = useState("");
  const layers = slide?.layers ?? [];
  const byId = new Map(layers.map(layer => [layer.id, layer]));
  const filtered = orderedLayers(layers, true)
    .filter((layer) => layerName(layer).toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[var(--border-base)] px-3 py-2.5">
        <p className="text-[10px] text-[var(--text-muted)]">
          {layers.length} {layers.length === 1 ? "layer" : "layers"} on this page
        </p>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a layer"
          aria-label="Search layers"
          className="mt-2 h-7"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {filtered.length ? (
          <div className="grid gap-0.5">
            {filtered.map((layer) => {
              const isSelected = selected.includes(layer.id);
              const label = layerName(layer);
              return (
                <div
                  key={layer.id}
                  style={{ paddingInlineStart: 6 + frameAncestors(layer, byId).length * 12 }}
                  className={`flex min-w-0 items-center gap-1 rounded-md border px-1 ${
                    isSelected
                      ? "border-sky-500/40 bg-sky-500/10"
                      : "border-transparent hover:border-[var(--border-base)] hover:bg-[var(--bg-surface-elevated)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={(event) =>
                      event.shiftKey || event.ctrlKey || event.metaKey
                        ? toggleLayer(layer.id)
                        : selectLayer(layer.id)
                    }
                    title={label}
                    className="flex min-w-0 flex-1 items-center gap-2 truncate px-1.5 py-2 text-left text-[11px] text-[var(--text-main)]"
                  >
                    <span className="grid size-5 shrink-0 place-items-center rounded bg-[var(--bg-input)] text-[9px] font-semibold uppercase text-[var(--text-muted)]">
                      {layer.type === "text"
                        ? "T"
                        : layer.type === "image"
                        ? "▧"
                        : layer.shape === "ellipse"
                        ? "○"
                        : "□"}
                    </span>
                    <span className={`truncate ${layer.visible === false ? "opacity-45" : ""}`}>
                      {label}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLayer(layer.id, { visible: layer.visible === false })}
                    title={layer.visible === false ? "Show layer" : "Hide layer"}
                    aria-label={`${layer.visible === false ? "Show" : "Hide"} ${label}`}
                    className="rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    {layer.visible === false ? (
                      <EyeOff className="size-3.5" />
                    ) : (
                      <Eye className="size-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLayer(layer.id, { locked: !layer.locked })}
                    title={layer.locked ? "Unlock layer" : "Lock layer"}
                    aria-label={`${layer.locked ? "Unlock" : "Lock"} ${label}`}
                    className={`rounded p-1.5 ${
                      layer.locked
                        ? "text-amber-500"
                        : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {layer.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid h-32 place-items-center text-center text-[11px] text-[var(--text-muted)]">
            {layers.length ? "No layers match your search." : "This page has no layers yet."}
          </div>
        )}
      </div>
      <div className="border-t border-[var(--border-base)] px-3 py-2 text-[10px] text-[var(--text-muted)]">
        {active.length > 1
          ? `${active.length} selected · Shift-click to change selection`
          : "Shift-click to select multiple layers"}
      </div>
    </div>
  );
}

export function StylesPanel({ query = "" }: { query?: string } = {}) {
  const brand = useEditorStore((state) => state.project.brand);
  const selectedIds = useEditorStore((state) => state.selectedLayerIds);
  const slide = useEditorStore((state) => activeSlide(state));
  const updateBrand = useEditorStore((state) => state.updateBrand);
  const updateLayer = useEditorStore((state) => state.updateLayer);
  const updateSlide = useEditorStore((state) => state.updateSlide);
  const [colorDraft, setColorDraft] = useState("#2563EB");

  const applyColor = (value: string) => {
    if (!/^#[\da-f]{6}$/i.test(value)) return;
    const selected = slide?.layers.filter((layer) => selectedIds.includes(layer.id)) ?? [];
    if (selected.length)
      for (const layer of selected) {
        if (layer.type === "text") updateLayer(layer.id, { color: value });
        if (layer.type === "shape") updateLayer(layer.id, { fill: value });
      }
    else updateSlide({ background: { kind: "solid", color: value } });
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="border-b border-[var(--border-base)] px-3 py-2.5">
        <p className="text-[10px] text-[var(--text-muted)]">Reusable brand tokens and defaults</p>
        <BrandManager/>
      </div>
      <section className="grid gap-2 border-b border-[var(--border-base)] p-3">
        <div className="flex items-center justify-between">
          <h4 className="text-[11px] font-semibold text-[var(--text-main)]">Brand colors</h4>
          <span className="text-[9px] text-[var(--text-muted)]">{brand.palette.length} tokens</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {[...new Set([...brand.palette, ...(brand.namedColors ?? []).map(color => color.color)])].filter(value => (value + " " + (brand.namedColors?.find(color => color.color.toLowerCase() === value.toLowerCase())?.name ?? "")).toLowerCase().includes(query.trim().toLowerCase())).map((value, index) => (
            <button
              key={`${value}-${index}`}
              type="button"
              onClick={() => {
                setColorDraft(value);
                applyColor(value);
              }}
              title={`Apply ${value}`}
              aria-label={`Apply ${value}`}
              className="size-7 rounded-md border border-white/15 shadow-sm ring-offset-2 ring-offset-[var(--bg-surface)] hover:ring-2 hover:ring-sky-400"
              style={{ background: value }}
            />
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            type="color"
            value={colorDraft}
            onChange={(event) => setColorDraft(event.target.value)}
            className="h-8 w-9 cursor-pointer rounded border border-[var(--border-base)] bg-transparent p-0.5"
            aria-label="Choose a brand color"
          />
          <Input
            value={colorDraft}
            onChange={(event) => setColorDraft(event.target.value)}
            aria-label="Color hex value"
            className="h-8 font-mono"
          />
          <Button
            variant="ghost"
            className="h-8 px-2"
            onClick={() => {
              if (!/^#[\da-f]{6}$/i.test(colorDraft)) return;
              const normalized = colorDraft.toUpperCase();
              updateBrand({
                palette: brand.palette.includes(normalized)
                  ? brand.palette
                  : [...brand.palette, normalized],
              });
              applyColor(normalized);
              setColorDraft(normalized);
            }}
          >
            Save
          </Button>
        </div>
        <p className="text-[9px] leading-relaxed text-[var(--text-muted)]">
          Click a swatch to apply it to selected layers, or to the page background if nothing is
          selected.
        </p>
      </section>
      <section className="grid gap-2 border-b border-[var(--border-base)] p-3">
        <h4 className="text-[11px] font-semibold text-[var(--text-main)]">Text defaults</h4>
        <label className="grid gap-1 text-[10px] text-[var(--text-muted)]">
          Default font for new text
          <select
            value={brand.defaultFont}
            onChange={(event) => updateBrand({ defaultFont: event.target.value })}
            className="h-8 rounded-md border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-main)]"
          >
            <option>Inter</option>
            <option>DM Sans</option>
            <option>Space Grotesk</option>
            <option>Playfair Display</option>
            <option>Libre Baskerville</option>
            <option>Instrument Serif</option>
            <option>Source Serif 4</option>
            <option>IBM Plex Sans</option>
          </select>
        </label>
      </section>
      <section className="grid gap-2 p-3">
        <h4 className="text-[11px] font-semibold text-[var(--text-main)]">Spacing rhythm</h4>
        <p className="text-[9px] text-[var(--text-muted)]">Applies to the active page and its layout.</p>
        <div className="grid grid-cols-3 gap-1">
          {[
            { label: "Compact", padding: 48, gap: 20 },
            { label: "Balanced", padding: 72, gap: 32 },
            { label: "Airy", padding: 104, gap: 48 },
          ].map((space) => (
            <button
              key={space.label}
              type="button"
              onClick={() => updateSlide({ padding: space.padding, gap: space.gap })}
              className="rounded-md border border-[var(--border-base)] px-1 py-2 text-[9px] text-[var(--text-secondary)] hover:border-sky-500/40 hover:text-[var(--text-main)]"
            >
              {space.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
