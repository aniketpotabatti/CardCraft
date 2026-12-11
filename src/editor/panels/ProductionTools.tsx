import { useMemo, useState } from "react";
import { nanoid } from "nanoid";
import { Button, Field, Input, Modal, NativeSelect } from "../../app/ui";
import { exportMultiFormatQueue } from "../../export/queue";
import { readStoredJson, writeStoredValue } from "../../lib/safe-storage";
import { pageName } from "../../model/names";
import { ASPECT_PRESETS } from "../../model/presets";
import { csvBindings, csvPageCopies, parseCsv, resizePageCopies } from "../../model/production-pages";
import { activeSlide, useEditorStore } from "../../model/store";
import type { AspectId, DesignVariable, Slide } from "../../model/types";
import { MAX_PROJECT_PAGES } from "../../model/validation";
import { SlidePreview } from "./SlidePreview";

export type ProductionTool = "variables" | "resize" | "export" | "csv";

export function ProductionTools({ mode, close, review, prepareExport, section }: {
  section?: string; mode: ProductionTool; close: () => void; review: () => void;
  prepareExport: () => Promise<(() => void) | undefined>;
}) {
  const title = { variables: "Design variables", resize: "Resize into formats", export: "Batch export profiles", csv: "Generate pages from CSV" }[mode];
  const [exporting, setExporting] = useState(false);
  return <Modal open title={title} onOpenChange={open => { if (!open && !exporting) close(); }}>
    {mode === "variables" ? <Variables />
      : mode === "export" ? <ExportProfiles close={close} section={section} prepare={prepareExport} running={exporting} setRunning={setExporting} />
      : <GeneratePages mode={mode} review={review} />}
    <div className="mt-3 flex justify-end"><Button type="button" disabled={exporting} onClick={close}>Done</Button></div>
  </Modal>;
}

function Variables() {
  const project = useEditorStore(state => state.project);
  const save = useEditorStore(state => state.saveDesignVariable);
  const [draft, setDraft] = useState<DesignVariable>({ id: "", name: "", kind: "color", default: "#222222", alternate: "#ffffff" });
  const patchValue = (key: "default" | "alternate", raw: string) =>
    setDraft(previous => previous.kind === "color" ? { ...previous, [key]: raw } : { ...previous, [key]: Number(raw) });
  return <div className="grid gap-3">
    <Field label="Project variable mode"><NativeSelect value={project.variableMode ?? "default"} onChange={event =>
      useEditorStore.getState().setVariableMode(event.target.value as "default" | "alternate")}>
      <option value="default">Default</option><option value="alternate">Alternate</option>
    </NativeSelect></Field>
    <div className="flex flex-wrap gap-1">
      {(project.variables ?? []).map(item => <Button key={item.id} onClick={() => setDraft(item)}>{item.name}</Button>)}
      {draft.id && <Button onClick={() => setDraft({ id: "", name: "", kind: "color", default: "#222222", alternate: "#ffffff" })}>New variable</Button>}
    </div>
    <form className="grid gap-2" onSubmit={event => {
      event.preventDefault();
      if (!draft.name.trim()) return;
      const variable = { ...draft, id: draft.id || nanoid(), name: draft.name.trim() };
      save(variable);
      setDraft(variable);
    }}>
      <Field label="Variable name"><Input maxLength={80} required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></Field>
      <Field label="Variable type"><NativeSelect disabled={Boolean(draft.id)} value={draft.kind} onChange={event =>
        setDraft(event.target.value === "color" ? { ...draft, kind: "color", default: "#222222", alternate: "#ffffff" }
          : { ...draft, kind: "spacing", default: 16, alternate: 24 })}>
        <option value="color">Color</option><option value="spacing">Spacing</option>
      </NativeSelect></Field>
      <div className="grid grid-cols-2 gap-2">{(["default", "alternate"] as const).map(key =>
        <Field key={key} label={key === "default" ? "Default value" : "Alternate value"}>
          <Input type={draft.kind === "color" ? "color" : "number"} min={0} max={10000}
            value={draft[key]} onChange={event => patchValue(key, event.target.value)} />
        </Field>)}</div>
      <Button type="submit" variant="accent">Save variable</Button>
    </form>
  </div>;
}

function GeneratePages({ mode, review }: { mode: "resize" | "csv"; review: () => void }) {
  const page = useEditorStore(activeSlide);
  const project = useEditorStore(state => state.project);
  const assets = useEditorStore(state => state.assets);
  const [formats, setFormats] = useState<AspectId[]>(["ig-square", "ig-portrait", "story"]);
  const [csv, setCsv] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Slide[]>([]);
  const generate = () => {
    if (!page) return;
    setError("");
    try {
      const remaining = MAX_PROJECT_PAGES - project.slides.length;
      const names = new Map(Object.entries(assets).flatMap(([id, asset]) => asset.name && !asset.isFont
        ? [[asset.name.trim().toLowerCase(), id] as const] : []));
      const problems: string[] = [];
      const rows = mode === "csv" ? parseCsv(csv, (number, message) => problems.push(`Row ${number}: ${message}`)) : [];
      const bindings = csvBindings(page);
      let validRows = 0;
      const copies = mode === "resize" ? resizePageCopies(page, formats) : rows.flatMap((row, index) => {
        if (!row) return [];
        try {
          const missing = bindings.find(binding => !row.get(binding.column)?.trim());
          if (missing) throw new Error("Missing value for " + missing.column);
          if (validRows > remaining) return [];
          const result = csvPageCopies(page, [row], names, index);
          validRows++;
          return result;
        } catch (cause) {
          problems.push(`Row ${index + 2}: ${cause instanceof Error ? cause.message : "Invalid data"}`);
          return [];
        }
      });
      if (copies.length > remaining) throw new Error(`Only ${remaining} more pages fit in this project.`);
      setError(problems.join("\n"));
      setPreview(copies);
    } catch (error) {
      setPreview([]);
      setError(error instanceof Error ? error.message : "Could not generate pages.");
    }
  };
  return <div className="grid gap-3">
    {mode === "resize" ? <div className="grid gap-1">{ASPECT_PRESETS.filter(preset => preset.id !== "x-grid").map(preset =>
      <label key={preset.id} className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={formats.includes(preset.id)} onChange={event => {
          setFormats(previous => event.target.checked ? [...previous, preset.id] : previous.filter(id => id !== preset.id)); setPreview([]);
        }} />{preset.label}
      </label>)}</div> : <>
      <p className="text-xs">Use <code>{"{{Column}}"}</code> in text or page names. Press F2 on an image layer to name it <code>{"{{Column}}"}</code>, then supply a filename from Your media in that column.</p>
      <Field label="CSV file"><input type="file" accept=".csv,text/csv" onChange={async event => {
        const file = event.currentTarget.files?.[0];
        if (file && file.size <= 1_000_000) { setCsv(await file.text()); setError(""); setPreview([]); }
        else if (file) setError("Choose a CSV file under 1 MB.");
      }} /></Field>
      <Field label="CSV data"><textarea className="min-h-28 rounded border border-[var(--border-base)] bg-[var(--bg-input)] p-2 font-mono text-xs"
        value={csv} maxLength={1_000_000} onChange={event => { setCsv(event.target.value); setPreview([]); }} /></Field>
    </>}
    {mode === "csv" && page && <details><summary>Column mapping</summary>{csvBindings(page).map((binding, i) =>
      <p key={i}>{binding.column} → {binding.target}</p>)}</details>}
    {error && <p role="alert" className="max-h-32 overflow-auto whitespace-pre-line text-xs text-rose-500">{error}</p>}
    {preview.length > 0 && <>
      <p role="status" className="text-xs text-[var(--text-muted)]">{preview.length} pages ready</p>
      {mode === "csv" && <details><summary>Longest text</summary><p>{preview.flatMap(page => page.layers.flatMap(layer => layer.type === "text" ? [layer.text] : [])).reduce((a, b) => a.length >= b.length ? a : b, "")}</p></details>}
      <div className="grid max-h-56 grid-cols-3 gap-2 overflow-auto">{preview.slice(0, 12).map((item, index) =>
        <div key={item.id}><SlidePreview slide={item} className="h-24" /><p className="truncate text-[10px]">{pageName(item, index)}</p></div>)}</div>
    </>}
    <div className="flex justify-end gap-2"><Button onClick={generate} disabled={!page || (mode === "csv" ? !csv.trim() : !formats.length)}>Preview pages</Button>
      <Button variant="accent" disabled={!preview.length || preview.length + project.slides.length > MAX_PROJECT_PAGES} onClick={() => {
        useEditorStore.getState().appendGeneratedPages(preview); review();
      }}>Add {preview.length || ""} pages</Button></div>
  </div>;
}

type ExportProfile = { id: string; name: string; filename: string; format: "png" | "webp" | "both"; scale: number; pages: string[]; all: boolean };
function ExportProfiles({ prepare, running, setRunning, section, close }: {
  section?: string; close: () => void;
  prepare: () => Promise<(() => void) | undefined>; running: boolean; setRunning: (running: boolean) => void;
}) {
  const project = useEditorStore(state => state.project);
  const key = `cardcraft:export-profiles:${project.id}`;
  const page = useEditorStore(activeSlide);
  const [profiles, setProfiles] = useState(() => readStoredJson<ExportProfile[]>(key, []));
  const [draft, setDraft] = useState<ExportProfile>({ id: "", name: "", filename: project.name, format: "png", scale: 1, all: !section, pages: section ? project.slides.filter(page => page.section === section).map(page => page.id) : [] });
  const [status, setStatus] = useState("");
  const ids = useMemo(() => new Set(project.slides.filter(page => draft.all || draft.pages.includes(page.id)).map(page => page.id)), [draft, project.slides]);
  const assets = useEditorStore(state => state.assets);
  const sections = [...new Set(project.slides.flatMap(page => page.section ? [page.section] : []))];
  const dismissedKey = "cardcraft:preflight-dismissed:" + project.id;
  const [dismissed, setDismissed] = useState(() => readStoredJson<string[]>(dismissedKey, []));
  const allIssues = useExportIssues(project.slides, ids, assets, draft.scale);
  const issues = allIssues.filter(issue => !issue.crop || !dismissed.includes(issue.key));
  const missingMedia = issues.some(issue => issue.blocking);
  const run = async () => {
    let restore: (() => void) | undefined;
    setRunning(true);
    try {
      restore = await prepare();
      const formats = draft.format === "both" ? ["image/png", "image/webp"] as const
        : [draft.format === "webp" ? "image/webp" : "image/png"] as const;
      const result = await exportMultiFormatQueue(draft.scale, (done, total) => setStatus(`${done} of ${total} files`), formats,
        { pageIds: ids, filename: draft.filename });
      setStatus(result.clamped ? "Exported at the browser’s maximum available size." : "Export ready.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Export failed.");
    } finally {
      restore?.();
      setRunning(false);
    }
  };
  return <fieldset className="grid gap-3" disabled={running}>
    <div className="flex flex-wrap gap-1">{profiles.map(profile => <Button key={profile.id} onClick={() => setDraft(profile)}>{profile.name}</Button>)}</div>
    <Field label="Profile name"><Input value={draft.name} maxLength={80} onChange={event => setDraft({ ...draft, name: event.target.value })} /></Field>
    <Field label="Output filename"><Input value={draft.filename} maxLength={80} onChange={event => setDraft({ ...draft, filename: event.target.value })} /></Field>
    <small>Use {"{index}"} for carousel order and {"{page}"} for the page name.</small>
    {page && <details><summary>Publishing copy</summary>
      <Field label="Page"><NativeSelect value={page.id} onChange={event => useEditorStore.getState().selectSlide(event.target.value)}>
        {project.slides.map((item, index) => <option key={item.id} value={item.id}>{pageName(item, index)}</option>)}
      </NativeSelect></Field>
      <Field label="Caption"><textarea maxLength={10000} value={page.publishingCaption ?? ""} onChange={event => useEditorStore.getState().updateSlide({ publishingCaption: event.target.value })} /></Field>
      <Field label="Alt text"><textarea maxLength={2000} value={page.altText ?? ""} onChange={event => useEditorStore.getState().updateSlide({ altText: event.target.value })} /></Field>
    </details>}
    <div className="grid grid-cols-2 gap-2">
      <Field label="Format"><NativeSelect value={draft.format} onChange={event => setDraft({ ...draft, format: event.target.value as ExportProfile["format"] })}>
        <option value="png">PNG</option><option value="webp">WebP</option><option value="both">PNG and WebP</option>
      </NativeSelect></Field>
      <Field label="Scale"><NativeSelect value={draft.scale} onChange={event => setDraft({ ...draft, scale: Number(event.target.value) })}>
        {[1, 2, 3].map(scale => <option key={scale} value={scale}>{scale}×</option>)}
      </NativeSelect></Field>
    </div>
    <div className="grid max-h-40 gap-1 overflow-auto">
      <div className="flex gap-1"><Button onClick={() => setDraft({ ...draft, all: false, pages: [useEditorStore.getState().selectedSlideId] })}>Current page</Button>
      <Button onClick={() => setDraft({ ...draft, all: false, pages: [] })}>Select pages…</Button></div>
      {sections.length > 0 && <Field label="Select carousel section"><NativeSelect value={draft.all ? "" : sections.find(name => {
        const members = project.slides.filter(page => page.section === name);
        return members.length === ids.size && members.every(page => ids.has(page.id));
      }) ?? ""} onChange={event => {
        const section = event.target.value;
        if (section) setDraft({ ...draft, all: false, pages: project.slides.filter(page => page.section === section).map(page => page.id) });
      }}><option value="">Choose a section</option>{sections.map(section => <option key={section}>{section}</option>)}</NativeSelect></Field>}
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.all} onChange={event => setDraft({ ...draft, all: event.target.checked })} /> All pages</label>
      {!draft.all && project.slides.map((page, index) => <label key={page.id} className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={ids.has(page.id)} onChange={event => setDraft({ ...draft, pages: event.target.checked
          ? [...draft.pages, page.id] : draft.pages.filter(id => id !== page.id) })} /> {pageName(page, index)}
      </label>)}
    </div>
    <div className="grid gap-1 text-xs" aria-label="Export preflight">
      <p>{ids.size} {ids.size === 1 ? "page" : "pages"} selected{ids.size && !issues.length ? " · Ready to export" : ""}</p>
      <details><summary>Output dimensions</summary><ul className="max-h-24 overflow-auto">{project.slides.map((page, index) => {
        if (!ids.has(page.id)) return null;
        const ratio = clampPixelRatio(page.width, page.height, draft.scale).ratio;
        return <li key={page.id}>{pageName(page, index)} · {Math.round(page.width * ratio)} × {Math.round(page.height * ratio)} px</li>;
      })}</ul></details>
      {issues.length > 0 && <ul className="max-h-24 overflow-auto">
        {issues.map(issue => {
          const index = project.slides.findIndex(page => page.id === issue.pageId);
          const page = project.slides[index];
          const layer = page.layers.find(item => item.id === issue.layerId);
          return <li key={issue.key} className="py-1">{pageName(page, index)} · {layer && (layer.name || layer.type) + " · "}{issue.message}
            <button type="button" className="ml-2 underline" onClick={() => {
              const store = useEditorStore.getState();
              store.selectSlide(page.id);
              store.selectLayer(issue.layerId ?? null);
              close();
            }}>{layer ? "Go to layer" : "Go to page"}</button>
            {issue.crop && <button type="button" className="ml-2 underline" onClick={() => {
              const next = [...dismissed, issue.key];
              setDismissed(next); writeStoredValue(dismissedKey, JSON.stringify(next));
            }}>Allow this crop</button>}
          </li>;
        })}
      </ul>}
      {dismissed.length > 0 && <button type="button" className="justify-self-start underline" onClick={() => {
        setDismissed([]); writeStoredValue(dismissedKey, "[]");
      }}>Reset allowed crops</button>}
    </div>
    {status && <p role="status" className="text-xs">{status}</p>}
    <div className="flex justify-end gap-2">
      <Button disabled={!draft.name.trim() || !draft.filename.trim() || !ids.size} onClick={() => {
        const profile = { ...draft, id: draft.id || nanoid(), name: draft.name.trim() };
        const next = [...profiles.filter(item => item.id !== profile.id), profile];
        setProfiles(next); setDraft(profile); writeStoredValue(key, JSON.stringify(next));
      }}>Save profile</Button>
      <Button variant="accent" disabled={!draft.filename.trim() || !ids.size || running || missingMedia} onClick={() => void run()}>Export ZIP</Button>
    </div>
  </fieldset>;
}
import { useExportIssues } from "../../export/preflight";
import { clampPixelRatio } from "../../export/pixel-ratio";
