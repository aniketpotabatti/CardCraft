import { useExportJob } from "../../export/jobs";
import { CarouselEditor } from "./CarouselEditor";
import { useMemo, useState } from "react";
import { nanoid } from "nanoid";
import { Button, Field, Input, Modal, NativeSelect } from "../../app/ui";
import { exportMultiFormatQueue } from "../../export/queue";
import { readStoredJson, writeStoredValue } from "../../lib/safe-storage";
import { pageName } from "../../model/names";
import { ASPECT_PRESETS } from "../../model/presets";
import { mapColumns, csvBindings, csvPageCopies, parseCsv, resizePageCopies } from "../../model/production-pages";
import { activeSlide, useEditorStore } from "../../model/store";
import type { AspectId, DesignVariable, Slide } from "../../model/types";
import { ResizeReview } from "./ResizeReview";
import { isSlide, MAX_PROJECT_PAGES } from "../../model/validation";
import { SlidePreview } from "./SlidePreview";

export type ProductionTool = "carousel" | "variables" | "resize" | "export" | "csv";

export function ProductionTools({ mode, close, review, previewCarousel, section }: {
  previewCarousel: () => void; section?: string; mode: ProductionTool; close: () => void; review: () => void;

}) {
  const title = { carousel:"Carousel editor", variables: "Design variables", resize: "Resize into formats", export: "Batch export profiles", csv: "Generate pages from CSV or Excel" }[mode];
  const [exporting, setExporting] = useState(false);
  return <Modal open title={title} onOpenChange={open => { if (!open && !exporting) close(); }}>
    {mode === "carousel" ? <CarouselEditor preview={previewCarousel} running={exporting} setRunning={setExporting} close={close}/> : mode === "variables" ? <Variables />
      : mode === "export" ? <ExportProfiles close={close} section={section} running={exporting} setRunning={setExporting} />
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

const formatLabels = new Map([["ig-square","Instagram square"],["ig-portrait","Instagram portrait"],["story","Instagram Story"],["x-single","X post"]]);

function GeneratePages({ mode, review }: { mode: "resize" | "csv"; review: () => void }) {
  const page = useEditorStore(activeSlide);
  const project = useEditorStore(state => state.project);
  const assets = useEditorStore(state => state.assets);
  const [formats, setFormats] = useState<AspectId[]>(["ig-square", "ig-portrait", "story"]);
  const [custom, setCustom] = useState({ width: 1080, height: 1080 });
  const [csv, setCsv] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Slide[]>([]);
  const [mapping,setMapping] = useState<Record<string,string>>({});
  const [loading,setLoading] = useState(false);
  const columns = useMemo(() => {
    try { return [...(parseCsv(csv,()=>{}).find(Boolean)?.keys() ?? [])]; }
    catch { return []; }
  },[csv]);
  const generate = () => {
    if (!page) return;
    setError("");
    try {
      const remaining = MAX_PROJECT_PAGES - project.slides.length;
      const names = new Map(Object.entries(assets).flatMap(([id, asset]) => asset.name && !asset.isFont
        ? [[asset.name.trim().toLowerCase(), id] as const] : []));
      const problems: string[] = [];
      const rows = mode === "csv" ? parseCsv(csv, (number, message) => problems.push(`Row ${number}: ${message}`)) : [];
      const template = mapColumns(page,mapping);
      const bindings = csvBindings(template);
      if(mode==="csv" && !bindings.length) throw Error("Map a column to a layer or add a {{Column}} placeholder.");
      let validRows = 0;
      const copies = mode === "resize" ? resizePageCopies(page, formats.map(id => id === "custom" ? {id, label: "Custom", ...custom} : id), assets) : rows.flatMap((row, index) => {
        if (!row) return [];
        try {
          const missing = bindings.find(binding => !row.get(binding.column)?.trim());
          if (missing) throw new Error("Missing value for " + missing.column);
          if (validRows > remaining) return [];
          const result = csvPageCopies(template, [row], names, index);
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
    {mode === "resize" ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {[...ASPECT_PRESETS.filter(p => p.id !== "x-grid"), {id:"custom" as const, label:"Custom", ...custom}].map(preset =>
        <label key={preset.id} className="flex items-center gap-2 rounded-md border border-[var(--border-base)] p-2 text-xs">
          <input type="checkbox" checked={formats.includes(preset.id)} onChange={event => {
            setFormats(event.target.checked ? [...formats,preset.id] : formats.filter(id => id !== preset.id));
            setPreview([]); setError("");
          }} />
          <span>{formatLabels.get(preset.id) ?? preset.label}
            <small className="block text-[var(--text-muted)]">{preset.width} x {preset.height}</small></span>
        </label>)}
      {formats.includes("custom") && (["width","height"] as const).map(axis =>
        <Field key={axis} label={"Custom "+axis}><Input type="number" min={64} max={16384} value={custom[axis] || ""}
          onChange={event => {setCustom({...custom,[axis]:Number(event.target.value)}); setPreview([]); setError("");}} /></Field>)}
    </div> : <>
      <p className="text-xs">Import CSV or Excel (.xlsx, first worksheet). Map columns below or use {"{{Column}}"} placeholders. Match image filenames to Your media.</p>
      <Field label="CSV or Excel file"><input type="file" disabled={loading} accept=".csv,.xlsx,text/csv" onChange={async event => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        event.currentTarget.value="";
        setPreview([]); setCsv(""); setMapping({}); setLoading(true); setError("");
        try {
          if(file.size>1_000_000) throw Error("Choose a file under 1 MB.");
          const data = /[.]xlsx$/i.test(file.name) ? await workbookCsv(file) : await file.text();
          if(data.length>1_000_000) throw Error("Reduce the worksheet to one million characters.");
          setCsv(data);
        } catch(e) { setError(e instanceof Error?e.message:"Could not import this file."); }
        finally { setLoading(false); }
      }}/></Field>
      <Field label="CSV data"><textarea className="min-h-28 rounded border border-[var(--border-base)] bg-[var(--bg-input)] p-2 font-mono text-xs"
        disabled={loading} value={csv} maxLength={1_000_000} onChange={event => { setMapping({}); setCsv(event.target.value); setPreview([]); }} /></Field>
    </>}
    {mode==="csv" && page && columns.length>0 && <details open>
      <summary>Column mapping</summary>
      <div className="grid max-h-48 gap-2 overflow-auto py-2">
        {page.layers.map((l,i)=>l.type==="shape" ? null :
          <Field key={l.id} label={i+1+" · "+(l.name || (l.type==="text"?l.text.slice(0,32):"Image"))}>
            <NativeSelect value={mapping[l.id]??""} onChange={e=>{
              setMapping({...mapping,[l.id]:e.target.value}); setPreview([]); setError("");
            }}>
              <option value="">Keep template</option>
              {columns.map(c=><option key={c}>{c}</option>)}
            </NativeSelect>
          </Field>)}
      </div>
    </details>}
    {error && <p role="alert" className="max-h-32 overflow-auto whitespace-pre-line text-xs text-rose-500">{error}</p>}
    {preview.length > 0 && <>
      <p role="status" className="text-xs text-[var(--text-muted)]">{preview.length} pages ready</p>
      {mode === "csv" && <details><summary>Longest text</summary><p>{preview.flatMap(page => page.layers.flatMap(layer => layer.type === "text" ? [layer.text] : [])).reduce((a, b) => a.length >= b.length ? a : b, "")}</p></details>}
      {mode === "resize" ? <ResizeReview key={preview[0].id} pages={preview} onChange={setPreview} /> : <div className="grid max-h-56 grid-cols-3 gap-2 overflow-auto">{preview.slice(0, 12).map((item, index) =>
        <div key={item.id}><SlidePreview slide={item} className="h-24" /><p className="truncate text-[10px]">{pageName(item, index)}</p></div>)}</div>}
    </>}
    <div className="flex justify-end gap-2"><Button onClick={generate} disabled={!page || (mode === "csv" ? !csv.trim() : !formats.length)}>Preview pages</Button>
      <Button variant="accent" disabled={!preview.length || (mode === "resize" && !preview.every(isSlide)) || preview.length + project.slides.length > MAX_PROJECT_PAGES} onClick={() => {
        useEditorStore.getState().appendGeneratedPages(preview); review();
      }}>Add {preview.length || ""} {preview.length === 1 ? "page" : "pages"}</Button></div>
  </div>;
}

type ExportProfile = { id: string; name: string; filename: string; format: "png" | "webp" | "jpeg" | "both"; scale: number; pages: string[]; all: boolean };
function ExportProfiles({ running, setRunning, section, close }: {
  section?: string; close: () => void;
 running: boolean; setRunning: (running: boolean) => void;
}) {
  const project = useEditorStore(state => state.project);
  const key = `cardcraft:export-profiles:${project.id}`;
  const page = useEditorStore(activeSlide);
  const [profiles, setProfiles] = useState(() => readStoredJson<ExportProfile[]>(key, []));
  const busy=useExportJob(state=>!!state.controller);
  const [failed,setFailed]=useState(false);
  const [last]=useState(()=>readStoredJson<Partial<ExportProfile>>(key+":last",{}));
  const [draft, setDraft] = useState<ExportProfile>({ id: "", name: "", filename: project.name, format: last.format ?? "png", scale: last.scale ?? 1, all: !section, pages: section ? project.slides.filter(page => page.section === section).map(page => page.id) : [] });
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
    const controller=new AbortController();
    if(useExportJob.getState().controller) return;
    if(useEditorStore.getState().project.id!==project.id) {
      useExportJob.setState({message:"Reopen the original project to retry."});
      return;
    }
    useExportJob.setState({controller,message:"Preparing export…",retry:undefined});
    setFailed(false);
    setRunning(true);
    try {
      writeStoredValue(key+":last", JSON.stringify({scale:draft.scale,format:draft.format}));
      const formats = draft.format === "both" ? ["image/png", "image/webp"] as const
        : [draft.format === "jpeg" ? "image/jpeg" : draft.format === "webp" ? "image/webp" : "image/png"] as const;
      const result = await exportMultiFormatQueue(draft.scale, (done,total,current)=>{ const message=current+" · "+done+"/"+total; setStatus(message); useExportJob.setState({message}); }, formats,
        { pageIds: ids, filename: draft.filename },controller.signal);
      useExportJob.setState({message:result.clamped?"Export ready · Size limited by browser":"Export ready."});
      setStatus(result.clamped ? "Exported at the browser’s maximum available size." : "Export ready.");
    } catch (error) {
      setFailed(true);
      useExportJob.setState({message:controller.signal.aborted?"Export cancelled.":error instanceof Error?error.message:"Export failed.",retry:()=>void run()});
      setStatus(controller.signal.aborted ? "Export cancelled." : error instanceof Error ? error.message : "Export failed.");
    } finally {
      useExportJob.setState({controller:undefined});
      setRunning(false);
    }
  };
  return <><fieldset className="grid gap-3" disabled={running}>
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
        <option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option><option value="both">PNG and WebP</option>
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
      <Button variant="accent" disabled={!draft.filename.trim() || !ids.size || busy || running || missingMedia} onClick={() => void run()}>{failed?"Retry export":"Export ZIP"}</Button>
    </div>
  </fieldset>{running && <div className="flex gap-2"><Button onClick={close}>Continue in background</Button><Button onClick={()=>useExportJob.getState().controller?.abort()}>Cancel export</Button></div>}</>;
}
import { useExportIssues } from "../../export/preflight";
import { clampPixelRatio } from "../../export/pixel-ratio";

async function workbookCsv(file:File) {
  const {default:read} = await import("read-excel-file");
  const rows = await read(file);
  return rows.map(row=>row.map(value=>{
    const text=value instanceof Date ? value.toISOString().slice(0,10) : String(value??"");
    return '"'+text.replaceAll('"','""')+'"';
  }).join(",")).join("\n");
}
