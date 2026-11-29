import { useState } from "react";
import { Button, Field, Input, Modal } from "../../app/ui";
import { frameAncestors } from "../../model/frames";
import { layerName, pageName } from "../../model/names";
import { textReplacements } from "../../model/project-text";
import { activeSlide, useEditorStore } from "../../model/store";

export function ProjectTextDialog({ mode, close }: { mode: "replace" | "rename"; close: () => void }) {
  const project = useEditorStore(state => state.project);
  const selected = useEditorStore(state => state.selectedLayerIds);
  const slide = useEditorStore(activeSlide);
  const [pageIds, setPageIds] = useState(() => new Set(slide ? [slide.id] : []));
  const [search, setSearch] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [prefix, setPrefix] = useState("");
  const [renameMode, setRenameMode] = useState<"number" | "replace">("number");
  const layers = slide?.layers ?? [];
  const byId = new Map(layers.map(layer => [layer.id, layer]));
  const selectedLayers = layers.filter(layer => selected.includes(layer.id) && !layer.locked &&
    !frameAncestors(layer, byId).some(parent => parent.locked));
  const renames = selectedLayers.map((layer, index) => {
    const old = layerName(layer);
    const next = renameMode === "number" ? prefix.trim() && `${prefix.trim()} ${String(index + 1).padStart(2, "0")}`
      : search.trim() ? old.replaceAll(search, () => replacement).trim() : "";
    return { id: layer.id, old, next: next.slice(0, 256) };
  }).filter(item => item.next && item.next !== item.old);
  const changes = mode === "replace" ? textReplacements(project.slides, pageIds, search, replacement, matchCase) : [];
  const count = changes.reduce((sum, item) => sum + item.count, 0);
  const oversized = changes.some(item => item.text.length > 100_000);
  return <Modal open onOpenChange={open => { if (!open) close(); }} title={mode === "replace" ? "Find and replace text" : "Rename selected layers"}>
    <form className="grid gap-3" onSubmit={event => {
      event.preventDefault();
      const state = useEditorStore.getState();
      if (mode === "replace" && count && !oversized) state.replaceProjectText(pageIds, search, replacement, matchCase);
      else if (mode === "rename" && renames.length) state.updateLayers(renames.map(item => ({ id: item.id, patch: { name: item.next } })));
      else return;
      close();
    }}>
      {mode === "rename" && <Field label="Rename method">
        <select className="rounded border border-[var(--border-base)] p-1 text-xs" value={renameMode} onChange={event => setRenameMode(event.target.value as typeof renameMode)}>
          <option value="number">Prefix and number</option><option value="replace">Search and replace</option>
        </select>
      </Field>}
      {mode === "rename" && renameMode === "number"
        ? <Field label="Name prefix"><Input value={prefix} maxLength={240} onChange={event => setPrefix(event.target.value)} /></Field>
        : <>
          <Field label="Find"><Input value={search} onChange={event => setSearch(event.target.value)} maxLength={256} /></Field>
          <Field label="Replace with"><Input value={replacement} onChange={event => setReplacement(event.target.value)} maxLength={256} /></Field>
        </>}
      {mode === "replace" && <>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={matchCase} onChange={event => setMatchCase(event.target.checked)} /> Match case</label>
        <fieldset className="grid max-h-44 gap-1 overflow-auto rounded border border-[var(--border-base)] p-2">
          <legend className="px-1 text-xs">Pages to search</legend>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={pageIds.size === project.slides.length} onChange={event => setPageIds(new Set(event.target.checked ? project.slides.map(page => page.id) : []))} /> All pages</label>
          {project.slides.map((page, index) => <label key={page.id} className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={pageIds.has(page.id)} onChange={event => setPageIds(previous => {
              const next = new Set(previous);
              if (event.target.checked) next.add(page.id); else next.delete(page.id);
              return next;
            })} /> {pageName(page, index)}
          </label>)}
        </fieldset>
      </>}
      {mode === "rename" && renames.length > 0 && <ul className="max-h-40 overflow-auto text-xs">{renames.map(item => <li key={item.id} className="truncate">{item.old} → {item.next}</li>)}</ul>}
      <p role="status" className="text-xs text-[var(--text-muted)]">{mode === "replace"
        ? oversized ? "A resulting text layer would exceed its length limit." : `${count} matches in ${new Set(changes.map(item => item.pageId)).size} pages`
        : `${renames.length} layers will be renamed`}</p>
      <div className="flex justify-end gap-2"><Button type="button" onClick={close}>Cancel</Button>
        <Button type="submit" variant="accent" disabled={mode === "replace" ? !count || oversized : !renames.length}>{mode === "replace" ? "Replace matches" : "Rename layers"}</Button></div>
    </form>
  </Modal>;
}
