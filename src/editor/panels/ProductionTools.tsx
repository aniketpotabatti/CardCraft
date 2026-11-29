import { useMemo, useState } from "react";
import { nanoid } from "nanoid";
import { Button, Field, Input, Modal, NativeSelect } from "../../app/ui";
import { exportMultiFormatQueue } from "../../export/queue";
import { readStoredJson, writeStoredValue } from "../../lib/safe-storage";
import { pageName } from "../../model/names";
import { ASPECT_PRESETS } from "../../model/presets";
import { csvPageCopies, parseCsv, resizePageCopies } from "../../model/production-pages";
import { activeSlide, useEditorStore } from "../../model/store";
import type { AspectId, DesignVariable, Slide } from "../../model/types";
import { MAX_PROJECT_PAGES } from "../../model/validation";
import { SlidePreview } from "./SlidePreview";

export type ProductionTool = "variables" | "resize" | "export" | "csv";

export function ProductionTools({ mode, close, review, prepareExport }: {
  mode: ProductionTool; close: () => void; review: () => void;
  prepareExport: () => Promise<(() => void) | undefined>;
}) {
  const title = { variables: "Design variables", resize: "Resize into formats", export: "Batch export profiles", csv: "Generate pages from CSV" }[mode];
  const [exporting, setExporting] = useState(false);
  return <Modal open title={title} onOpenChange={open => { if (!open && !exporting) close(); }}>
    {mode === "variables" ? <Variables />
      : mode === "export" ? <ExportProfiles prepare={prepareExport} running={exporting} setRunning={setExporting} />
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
      const rows = mode === "csv" ? parseCsv(csv) : [];
      if ((mode === "resize" ? formats.length : rows.length) > remaining) throw new Error(`Only ${remaining} more pages fit in this project.`);
      const copies = mode === "resize" ? resizePageCopies(page, formats) : csvPageCopies(page, rows, names);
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
    {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
    {preview.length > 0 && <>
      <p role="status" className="text-xs text-[var(--text-muted)]">{preview.length} pages ready</p>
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
function ExportProfiles({ prepare, running, setRunning }: {
  prepare: () => Promise<(() => void) | undefined>; running: boolean; setRunning: (running: boolean) => void;
}) {
  const project = useEditorStore(state => state.project);
  const key = `cardcraft:export-profiles:${project.id}`;
  const [profiles, setProfiles] = useState(() => readStoredJson<ExportProfile[]>(key, []));
  const [draft, setDraft] = useState<ExportProfile>({ id: "", name: "", filename: project.name, format: "png", scale: 1, all: true, pages: [] });
  const [status, setStatus] = useState("");
  const ids = useMemo(() => new Set(project.slides.filter(page => draft.all || draft.pages.includes(page.id)).map(page => page.id)), [draft, project.slides]);
  const assets = useEditorStore(state => state.assets);
  const sections = [...new Set(project.slides.flatMap(page => page.section ? [page.section] : []))];
  const issues = project.slides.flatMap((page, index) => {
    if (!ids.has(page.id)) return [];
    const missing = projectAssetIds({ ...project, slides: [page], deletedPages: [], components: [], fonts: [] }).filter(id => !assets[id]);
    const reduced = clampPixelRatio(page.width, page.height, draft.scale).clamped;
    return missing.length || reduced ? [{ id: page.id, name: pageName(page, index), missing: missing.length, reduced }] : [];
  });
  const missingMedia = issues.some(issue => issue.missing);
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
    <div className="grid grid-cols-2 gap-2">
      <Field label="Format"><NativeSelect value={draft.format} onChange={event => setDraft({ ...draft, format: event.target.value as ExportProfile["format"] })}>
        <option value="png">PNG</option><option value="webp">WebP</option><option value="both">PNG and WebP</option>
      </NativeSelect></Field>
      <Field label="Scale"><NativeSelect value={draft.scale} onChange={event => setDraft({ ...draft, scale: Number(event.target.value) })}>
        {[1, 2, 3].map(scale => <option key={scale} value={scale}>{scale}×</option>)}
      </NativeSelect></Field>
    </div>
    <div className="grid max-h-40 gap-1 overflow-auto">
      {sections.length > 0 && <Field label="Select carousel section"><NativeSelect value="" onChange={event => {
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
      {issues.length > 0 && <ul className="max-h-24 overflow-auto">
        {issues.map(issue => <li key={issue.id}>{issue.name} · {[
          issue.missing ? `${issue.missing} missing media ${issue.missing === 1 ? "asset" : "assets"}` : "",
          issue.reduced ? "Resolution will be reduced" : "",
        ].filter(Boolean).join(" · ")}</li>)}
      </ul>}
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
import { projectAssetIds } from "../../lib/idb";
import { clampPixelRatio } from "../../export/pixel-ratio";
