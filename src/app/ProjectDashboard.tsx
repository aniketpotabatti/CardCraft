import { useEffect, useMemo, useState } from "react";
import { Archive, Copy, Download, Grid2X2, List, Pin, Plus, Star, Trash2, Upload, X } from "lucide-react";
import { SlidePreview } from "../editor/panels/SlidePreview";
import { readStoredJson, writeStoredValue } from "../lib/safe-storage";
import { createProject } from "../model/document";
import { STARTER_TEMPLATES } from "../model/templates";
import type { Project } from "../model/types";
import { Button, Input } from "./ui";

type Details = {
  collections?: string[];
  folder?: string;
  pinned?: boolean;
  favorite?: boolean;
  status?: "Archive" | "Trash";
};

type Props = {
  current: Project;
  projects: Project[];
  loading: boolean;
  error: string;
  close: () => void;
  open: (project: Project) => Promise<void>;
  create: (project: Project) => Promise<void>;
  remove: (project: Project) => Promise<void>;
  backup: (project: Project) => Promise<void>;
  upload: () => void;
};

const key = "cardcraft:workspace";
const tabs = ["Projects", "Favorites", "Templates", "Archive", "Trash"];
const control = "rounded-md border border-[var(--border-base)] bg-[var(--bg-surface)] p-2";
const icon = "rounded-md p-1.5 hover:bg-[var(--bg-surface-elevated)] aria-pressed:text-sky-500";

export function ProjectDashboard({ current, projects, loading, error, close, open, create, remove, backup, upload }: Props) {
  const [details, setDetails] = useState(() => readStoredJson<Record<string, Details>>(key, {}));
  const [list, setList] = useState(() => readStoredJson(key + ":list", false));
  const [startup, setStartup] = useState(() => readStoredJson("cardcraft:home", false));
  const [tab, setTab] = useState("Projects");
  const [collection, setCollection] = useState("");
  const [folder, setFolder] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("Last edited");
  const [custom, setCustom] = useState(false);
  const [usage, setUsage] = useState("");
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");
  const templates = useMemo(() => STARTER_TEMPLATES.map(item => ({ ...item, pages: item.createPages() })), []);

  useEffect(() => {
    navigator.storage?.estimate?.().then(({ usage, quota }) => {
      if (quota && usage !== undefined) setUsage(Math.ceil(usage / 1048576) + " MB used of " + (quota / 1073741824).toFixed(1) + " GB");
    }).catch(() => setUsage(""));
    const sync = (event: StorageEvent) => {
      if (event.key === key) setDetails(readStoredJson(key, {}));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function persist<T>(name: string, value: T, apply: (value: T) => void) {
    if (writeStoredValue(name, JSON.stringify(value))) {
      apply(value);
      setWarning("");
    } else setWarning("Browser storage is unavailable. This change could not be saved.");
  }

  function update(id: string, patch: Details) {
    const latest = readStoredJson(key, details);
    persist(key, { ...latest, [id]: { ...latest[id], ...patch } }, setDetails);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try { await action(); }
    finally { setBusy(false); }
  }

  const all = [current, ...projects.filter(p => p.id !== current.id && p.slides.length)];
  const collections = [...new Set(all.flatMap(p => details[p.id]?.collections ?? []))].sort();
  const folders = [...new Set(all.map(p => details[p.id]?.folder).filter(Boolean))].sort();
  const matches = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const visible = all.filter(p => {
    const meta = details[p.id] ?? {};
    if (collection && !meta.collections?.includes(collection)) return false;
    if (!matches(p.name) || (folder && folder !== meta.folder)) return false;
    if (meta.status) return tab === meta.status;
    return tab === "Projects" || (tab === "Favorites" && meta.favorite);
  }).sort((a, b) => {
    const pinned = Number(!!details[b.id]?.pinned) - Number(!!details[a.id]?.pinned);
    return pinned || (sort === "Name" ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt);
  });
  const results = templates.filter(t => matches(t.title + " " + t.category));
  const gallery = tab === "Templates";

  return <fieldset disabled={busy} className="min-w-0 space-y-4 text-xs disabled:opacity-60">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" onClick={upload}><Upload size={15}/> Import</Button>
      <Button className="ml-auto" aria-expanded={custom} onClick={() => setCustom(!custom)}>Custom size</Button>
      <Button variant="accent" onClick={() => run(() => create(createProject()))}><Plus size={15}/> New project</Button>
      <button className={icon} title="Return to editor" onClick={close}><X size={18}/></button>
    </div>
    {custom && <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const project = createProject();
      const width = Number(data.get("Width"));
      const height = Number(data.get("Height"));
      project.name = width + " × " + height;
      Object.assign(project.slides[0], { width, height, layers: [], padding: Math.min(72, Math.floor(Math.min(width, height) / 10)) });
      void run(() => create(project));
    }}>
      {["Width", "Height"].map((label,i) => <label key={label}>{label} (px)
        <Input className="w-28" required type="number" name={label} min={1} max={16384} defaultValue={i ? 1350 : 1080}/>
      </label>)}
      <Button type="submit">Create blank project</Button>
    </form>}
    <nav className="flex flex-wrap gap-1 border-b border-[var(--border-base)] pb-3">
      {tabs.map(name => <button key={name} aria-pressed={tab === name}
        className="rounded-md px-3 py-2 font-medium hover:bg-[var(--bg-surface-elevated)] aria-pressed:bg-sky-500/15 aria-pressed:text-sky-500"
        onClick={() => { setTab(name); setCollection(""); setFolder(""); setQuery(""); }}>{name}</button>)}
    </nav>
    <div className="flex flex-wrap items-center gap-2">
      <Input className="min-w-32 flex-1" placeholder={gallery ? "Search templates" : "Search projects"} value={query} onChange={e => setQuery(e.target.value)}/>
      {!gallery && <>
        <select className={control} aria-label="Collection" value={collection} onChange={e => setCollection(e.target.value)}>
          <option value="">All collections</option>
          {collections.map(name => <option key={name}>{name}</option>)}
        </select>
        <select className={control} aria-label="Folder" value={folder} onChange={e => setFolder(e.target.value)}>
          <option value="">All folders</option>{folders.map(f => <option key={f}>{f}</option>)}
        </select>
        <select className={control} aria-label="Sort projects" value={sort} onChange={e => setSort(e.target.value)}>
          <option>Last edited</option><option>Name</option>
        </select>
        <button className={icon} title={list ? "Grid view" : "List view"} onClick={() => persist(key + ":list", !list, setList)}>
          {list ? <Grid2X2 size={18}/> : <List size={18}/>}
        </button>
      </>}
    </div>
    {(error || warning) && <p role="alert">{error || warning}</p>}
    <div className={"grid min-h-48 content-start gap-3 " + (list && !gallery ? "" : "sm:grid-cols-2 md:grid-cols-3")}>
      {gallery ? results.map(t => <button key={t.id} className="space-y-2 rounded-lg p-2 text-left hover:bg-[var(--bg-surface-elevated)]"
        onClick={() => run(() => create({ ...createProject(), name: t.title, slides: t.pages }))}>
        <SlidePreview slide={t.pages[0]} className="h-44"/>
        <strong>{t.title}</strong> · {t.pages.length} {t.pages.length === 1 ? "page" : "pages"}
      </button>) : visible.map(p => {
        const meta = details[p.id] ?? {};
        const active = p.id === current.id;
        const trash = meta.status === "Trash";
        const enter = () => active ? close() : run(() => open(p));
        return <article key={p.id} className={control + " flex flex-wrap items-center gap-1 hover:border-sky-500/60"}>
          <button disabled={!!meta.status} onClick={enter} className={list ? "w-16" : "w-full"} title={p.name}>
            <SlidePreview slide={p.slides[0]} className={list ? "h-14" : "h-40"}/>
          </button>
          <div className="min-w-24 flex-1 truncate p-1">
            <div className="truncate font-semibold" title={p.name}>{p.name}</div>
            <div className="mt-1 text-[var(--text-muted)]">{p.slides.length}p · {new Date(p.updatedAt).toLocaleDateString()}</div>
          </div>
          {!meta.status && <Button variant="ghost" onClick={enter}>{active ? "Resume" : "Open"}</Button>}
          {meta.status && <Button onClick={() => update(p.id, {status: undefined})}>Restore</Button>}
          {!meta.status && <div className={list ? "max-w-32" : "w-full"}>
            <select aria-label={"Folder for " + p.name} className="w-full truncate bg-[var(--bg-surface)] p-1" value={meta.folder ? "@" + meta.folder : ""}
              onChange={e => {
                const value = e.target.value;
                if (value === "new") {
                  const name = window.prompt("New folder name")?.trim();
                  if (name) update(p.id, {folder: name});
                } else update(p.id, {folder: value.slice(1)});
              }}>
              <option value="">No folder</option>{folders.map(f => <option key={f} value={"@" + f}>{f}</option>)}
              <option value="new">+ New folder</option>
            </select>
            <select className="w-full truncate bg-[var(--bg-surface)] p-1" aria-label={"Collections for " + p.name}
              value="" onChange={event => {
                const value = event.target.value;
                const name = value === "new" ? window.prompt("New collection name")?.trim() : value.slice(1);
                if (!name) return;
                const memberships = new Set(meta.collections);
                if (value !== "new" && memberships.has(name)) memberships.delete(name);
                else memberships.add(name);
                update(p.id, { collections: [...memberships] });
                if (collection === name && !memberships.has(name) && !all.some(other =>
                  other.id !== p.id && details[other.id]?.collections?.includes(name))) setCollection("");
              }}>
              <option disabled value="">Collections ({meta.collections?.length ?? 0})</option>
              {collections.map(name => <option key={name} value={"@" + name}>
                {meta.collections?.includes(name) ? "Remove from " : "Add to "}{name}
              </option>)}
              <option value="new">+ New collection</option>
            </select>
          </div>}
          {!meta.status && <>
            <button className={icon} title="Favorite" aria-pressed={!!meta.favorite} onClick={() => update(p.id, {favorite: !meta.favorite})}><Star size={15}/></button>
            <button className={icon} title="Pin" aria-pressed={!!meta.pinned} onClick={() => update(p.id, {pinned: !meta.pinned})}><Pin size={15}/></button>
            <button className={icon} title="Duplicate" onClick={() => run(() => create({ ...structuredClone(p), id: createProject().id, name: p.name.slice(0, 245) + " copy", updatedAt: Date.now() }))}><Copy size={15}/></button>
            <button className={icon} title="Export project file" onClick={() => backup(p)}><Download size={15}/></button>
            {!active && <button className={icon} title="Archive" onClick={() => update(p.id, {status: "Archive"})}><Archive size={15}/></button>}
          </>}
          {!active && <button className={icon + " ml-auto hover:text-rose-500"} aria-label={"Delete " + p.name}
            title={trash ? "Delete permanently" : "Move to trash"} onClick={() => trash ? run(() => remove(p)) : update(p.id, {status:"Trash"})}><Trash2 size={15}/></button>}
        </article>;
      })}
      {loading && !gallery ? <p>Loading projects…</p> : !(gallery ? results : visible).length && <p className="col-span-full py-12 text-center">No {gallery ? "templates" : "projects"} here.</p>}
    </div>
    <footer className="flex flex-wrap justify-between gap-2 border-t border-[var(--border-base)] pt-3 text-[var(--text-muted)]">
      <span>Saved in this browser {usage && "· " + usage}</span>
      <label><input type="checkbox" checked={startup} onChange={() => persist("cardcraft:home", !startup, setStartup)}/> Show workspace on startup</label>
    </footer>
  </fieldset>;
}
