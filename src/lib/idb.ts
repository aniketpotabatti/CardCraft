import { isProjectDocument } from "../model/validation";
import { checkpoint, checkpoints, committed, removeCheckpoints } from "./recovery";
import { get, set, createStore, promisifyRequest, del, keys } from "idb-keyval";
import type { BrandKit, Layer, Project } from "../model/types";

const PROJECT_KEY = "card-studio:project";
const PROJECT_PREFIX = "card-studio:project:";
const CURRENT_PROJECT_KEY = "card-studio:current-project";
const ASSET_PREFIX = "card-studio:asset:";
const ASSET_META_PREFIX = "card-studio:asset-meta:";
const BRAND_KITS_KEY = "card-studio:brand-kits";
const HISTORY_PREFIX = "card-studio:history:";
const COMPONENT_PREFIX = "card-studio:component:";

export interface ReusableComponent {
  id: string;
  name: string;
  createdAt: number;
  width: number;
  height: number;
  layers: Layer[];
  assets: Record<string, Blob>;
}

export interface NamedSnapshot {
  id: string;
  name: string;
  createdAt: number;
  project: Project;
  assets?: Record<string, Blob>;
}

export function projectAssetIds(project: Project): string[] {
  const ids = new Set(project.fonts?.map(font => font.assetId));
  for (const logo of [project.brand.primaryLogo, project.brand.secondaryLogo]) if (logo) ids.add(logo);
  const captureLayers = (layers: Layer[]) => {
    for (const layer of layers) if (layer.type === "image") {
      ids.add(layer.assetId);
      if (layer.videoAssetId) ids.add(layer.videoAssetId);
    }
  };
  for (const slide of [...project.slides, ...(project.brand.brandTemplates ?? []), ...(project.deletedPages ?? []).map(item => item.page)]) {
    if (slide.background.kind === "image") ids.add(slide.background.assetId);
    for (const owner of [slide, ...slide.layers]) for (const paint of [...(owner.fills ?? []), ...(owner.strokes ?? [])]) {
      if (paint.assetId) ids.add(paint.assetId);
      if (paint.posterId) ids.add(paint.posterId);
    }
    captureLayers(slide.layers);
  }
  for (const component of project.components ?? []) for (const variant of component.variants) {
    captureLayers(variant.layers);
    for (const layer of variant.layers) for (const paint of [...(layer.fills ?? []), ...(layer.strokes ?? [])]) {
      if (paint.assetId) ids.add(paint.assetId);
      if (paint.posterId) ids.add(paint.posterId);
    }
  }
  return [...ids];
}

export async function captureProjectAssets(project: Project): Promise<Record<string, Blob>> {
  return captureAssets(projectAssetIds(project));
}

export async function captureAssets(ids: string[]): Promise<Record<string, Blob>> {
  const entries = await Promise.all([...new Set(ids)].map(async (id) => [id, await loadAsset(id)] as const));
  const assets: Record<string, Blob> = Object.create(null);
  for (const [id, blob] of entries) {
    if (!(blob instanceof Blob)) throw new Error(`Image ${id} is missing. Restore or replace it before saving.`);
    assets[id] = blob;
  }
  return assets;
}

export async function loadReusableComponents(): Promise<ReusableComponent[]> {
  const allKeys = await keys();
  const components = await Promise.all(
    allKeys.filter((key): key is string => typeof key === "string" && key.startsWith(COMPONENT_PREFIX))
      .map((key) => get<ReusableComponent>(key)),
  );
  return components.filter((item): item is ReusableComponent => !!item && Array.isArray(item.layers))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveReusableComponent(component: ReusableComponent): Promise<void> {
  await set(COMPONENT_PREFIX + component.id, component);
}

export async function deleteReusableComponent(id: string): Promise<void> {
  await del(COMPONENT_PREFIX + id);
}

// Use the same store as idb-keyval's default helpers. Compare and write under
// one IndexedDB write lock, including the outgoing page on project switches.
const projectStore = createStore("keyval-store", "keyval");
const baselines = new Map<string, string>();
const recoveredDocuments = new WeakSet<Project>();
export type SaveConflict = { original: Project; recovered: Project };

export async function readStoredProject(id: string) {
  const project = await get<Project>(PROJECT_PREFIX + id);
  if (project) baselines.set(id, JSON.stringify(project));
  return project;
}

let saveQueue = Promise.resolve();
export function saveProject(project: Project, outgoing?: Project, assets?: Record<string, Blob>): Promise<void> {
  const write = async () => {
    if (!isProjectDocument(project) || (outgoing && !isProjectDocument(outgoing)))
      throw new Error("Invalid project data. Undo the last edit and retry.");
    const backups:Project[]=[];
    const conflicts: SaveConflict[] = [];
    const written: Project[] = [];
    await projectStore("readwrite", async store => {
      const committed = promisifyRequest(store.transaction);
      const documents = outgoing && outgoing.id !== project.id ? [outgoing, project] : [project];
      for (const document of documents) {
        if (document === outgoing && recoveredDocuments.has(document)) continue;
        const existing = await promisifyRequest<Project | undefined>(store.get(PROJECT_PREFIX + document.id));
        let target = document;
        if (existing) {
          const stored = JSON.stringify(existing);
          const proposed = JSON.stringify(document);
          const baseline = baselines.get(document.id);
          if (stored === baseline && stored !== proposed && isProjectDocument(existing)) backups.push(existing);
          // Switching away from an untouched, stale tab must preserve the newer record.
          if (document === outgoing && proposed === baseline && stored !== baseline) continue;
          if (stored !== baseline && stored !== proposed) {
            const id = crypto.randomUUID();
            target = { ...document, id, name: document.name.slice(0,480) + " (recovered copy)" };
            if (document === project) conflicts.push({ original: document, recovered: target });
          }
        }
        store.put(target, PROJECT_PREFIX + target.id);
        written.push(target);
        if (document === project) store.put(target.id, CURRENT_PROJECT_KEY);
      }
      for (const [id, blob] of Object.entries(assets ?? {})) store.put(blob, ASSET_PREFIX + id);
      await committed;
    });
    committed(project);
    if (outgoing) committed(outgoing);
    for (const backup of backups) void checkpoint(backup).catch(() =>
      window.dispatchEvent(new Event("cardcraft:backup-error")));
    for (const item of written) baselines.set(item.id, JSON.stringify(item));
    for (const detail of conflicts) {
      recoveredDocuments.add(detail.original);
      window.dispatchEvent(new CustomEvent("cardcraft:save-conflict", { detail }));
    }
  };
  const result = saveQueue.then(write);
  saveQueue = result.catch(() => {});
  return result;
}

export async function loadProject(): Promise<Project | undefined> {
  const currentId = await get<string>(CURRENT_PROJECT_KEY);
  if (currentId) {
    const current = await readStoredProject(currentId);
    if (isProjectDocument(current)) return current;
    const backup=(await checkpoints(currentId))[0];
    if (backup) {
      const restored = {...backup.project,id:crypto.randomUUID(),name:backup.project.name.slice(0,470)+" (restored checkpoint)"};
      if (location.hash==="#/editor/"+encodeURIComponent(currentId))
        location.hash="/editor/"+restored.id;
      return restored;
    }
    if (current) return current;
  }
  const legacy = await get<Project>(PROJECT_KEY);
  if (isProjectDocument(legacy)) {
    await saveProject(legacy);
    await del(PROJECT_KEY);
    return legacy;
  }
  const mostRecent = (await loadProjects())[0];
  if (mostRecent) {
    await saveProject(mostRecent);
    return mostRecent;
  }
  return undefined;
}

export async function loadProjects(): Promise<Project[]> {
  const allKeys = await keys();
  const projects = await Promise.all(
    allKeys.filter((key): key is string => typeof key === "string" && key.startsWith(PROJECT_PREFIX))
      .map((key) => get<Project>(key)),
  );
  return projects.filter((project): project is Project => isProjectDocument(project))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteStoredProject(id: string): Promise<void> {
  await removeCheckpoints(id);
  await del(PROJECT_PREFIX + id);
}

export async function saveAsset(id: string, blob: Blob): Promise<void> {
  await set(ASSET_PREFIX + id, blob);
}

export interface AssetMetadata { name?: string; folder?: string }

export async function saveAssetMetadata(id: string, metadata: AssetMetadata): Promise<void> {
  await set(ASSET_META_PREFIX + id, metadata);
}

export async function loadAsset(id: string): Promise<Blob | undefined> {
  return get<Blob>(ASSET_PREFIX + id);
}

export async function deleteAsset(id: string): Promise<void> {
  await Promise.all([del(ASSET_PREFIX + id), del(ASSET_META_PREFIX + id)]);
}

export async function loadAllAssetMetadata(): Promise<Record<string, AssetMetadata>> {
  const allKeys = await keys();
  const result: Record<string, AssetMetadata> = {};
  await Promise.all(allKeys.map(async (key) => {
    if (typeof key === "string" && key.startsWith(ASSET_META_PREFIX)) {
      const stored = await get<AssetMetadata | string>(key);
      const metadata = typeof stored === "string" ? { name: stored } : stored;
      if (metadata) result[key.slice(ASSET_META_PREFIX.length)] = metadata;
    }
  }));
  return result;
}

export async function loadAllAssets(): Promise<Record<string, Blob>> {
  const allKeys = await keys();
  const result: Record<string, Blob> = {};
  await Promise.all(
    allKeys.map(async (key) => {
      if (typeof key === "string" && key.startsWith(ASSET_PREFIX) && !key.startsWith(ASSET_META_PREFIX)) {
        const blob = await get<Blob>(key);
        if (blob) result[key.slice(ASSET_PREFIX.length)] = blob;
      }
    }),
  );
  return result;
}

export async function loadBrandKits(): Promise<BrandKit[]> {
  return (await get<BrandKit[]>(BRAND_KITS_KEY)) ?? [];
}

export async function saveBrandKits(kits: BrandKit[]): Promise<void> {
  await set(BRAND_KITS_KEY, kits);
}

export async function loadSnapshots(): Promise<NamedSnapshot[]> {
  const allKeys = await keys();
  const snapshots = await Promise.all(
    allKeys.filter((key): key is string => typeof key === "string" && key.startsWith(HISTORY_PREFIX))
      .map((key) => get<NamedSnapshot>(key)),
  );
  return snapshots.filter((snapshot): snapshot is NamedSnapshot => !!snapshot)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveSnapshot(snapshot: NamedSnapshot): Promise<void> {
  await set(HISTORY_PREFIX + snapshot.id, snapshot);
}

export async function deleteSnapshot(id: string): Promise<void> {
  await del(HISTORY_PREFIX + id);
}
