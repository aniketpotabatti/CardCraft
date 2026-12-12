import { rebaseSpans } from "./typography";
import { remapPaintSources } from "./paints";
import { continuesSliderDrag } from "./slider-history";
import { addToFrameTree, frameAncestors, groupableLayers, groupTransform, isFrame, isGroup, layerIsLocked, maskCandidate, subtreeIds, orderedLayers } from "./frames";
import { isOutline, type DrawingTool } from "./drawing";
import type { ShapeLayer, StrokeStyle } from "./types";
import { temporal } from "zundo";
import { create } from "zustand";
import { nanoid } from "nanoid";
import { deleteAsset as idbDeleteAsset, loadAllAssetMetadata, loadAllAssets, loadBrandKits, loadProject, loadProjects, loadReusableComponents, loadSnapshots, projectAssetIds, saveAssetMetadata, saveBrandKits, saveProject } from "../lib/idb";
import type { AspectId, BrandKit, DesignComment, FigmaTool, Layer, LayoutId, Project, Slide, WatermarkSettings } from "./types";
import { isImageLayer, isShapeLayer } from "./types";
import {
  applyConstraintsToLayers,
  applyLayout,
  applyStyleToAll,
  createImageLayer,
  createProject,
  createSlide,
  createTextLayer,
  duplicateSlide,
  reflowSlots,
  syncCounters,
} from "./document";
import { STARTER_TEMPLATES } from "./templates";
import { textReplacements } from "./project-text";
import { booleanOperands, combineShapes, shapeOperations, type ShapeOperation } from "./boolean-shapes";
import { collectComponentVariant, linkedRoot, updateComponentInstance } from "./linked-components";
import { applyDesignVariables } from "./design-variables";
import type { DesignVariable } from "./types";
import { assetSource, type UnsplashAttribution } from "../lib/asset-source";
import { aspectById } from "./presets";
import { imageSlots, textSlots } from "./layouts";
import type { SafeGuidePreset } from "./safe-guides";
import { readStoredJson, readStoredValue, writeStoredValue } from "../lib/safe-storage";
import { isProjectDocument, MAX_PROJECT_PAGES } from "./validation";

// Maximum time (ms) to wait for each IndexedDB read during hydration.
// A stalled read degrades to empty data so the studio always mounts.
export const HYDRATE_TIMEOUT_MS = 5000;

/**
 * Wraps a promise with a timeout. Resolves to `undefined` if the promise
 * doesn't settle within `ms` milliseconds. The underlying operation continues
 * in the background but its result is discarded.
 */
type TimeoutResult<T> = { value: T; timedOut: false } | { value: undefined; timedOut: true };

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<TimeoutResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      promise.then((value) => ({ value, timedOut: false } as const)),
      new Promise<{ value: undefined; timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ value: undefined, timedOut: true }), ms);
      }),
    ]);
    return result;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface AssetInfo {
  isFont?: boolean;
  unsplash?: UnsplashAttribution;
  url: string;
  name?: string;
  folder?: string;
  width?: number;
  height?: number;
}

interface EditorState {
  project: Project;
  selectedSlideId: string;
  selectedLayerIds: string[];
  brushPreview?: { layerId: string; brush: StrokeStyle["brush"] };
  paintFocus?: { layerId: string; paintId: string; slot: "fills" | "strokes" };
  cleanView: boolean;
  theme: "dark" | "light";
  hydrated: boolean;
  hydrationWarning: string | null;
  hydrationAbandoned: boolean;
  assets: Record<string, AssetInfo>;
  loadedProjectFonts: string[];
  setLoadedProjectFonts: (families: string[]) => void;
  resolvedTone: "light" | "dark";
  hintDismissed: boolean;
  exporting: boolean;
  zoom: number;
  showShortcuts: boolean;
  snapToGrid: boolean;
  showSafeGuides: boolean;
  safeGuidePreset: SafeGuidePreset;
  sharedBrandLocked: boolean;
  savedBrandKits: BrandKit[];
  saveStatus: "saved" | "saving" | "error";
}

interface EditorActions {
  hydrate: () => Promise<void>;
  persist: () => void;
  saveTextStyle: (name: string, layer: import("./types").TextLayer) => void;
  replaceFont: (family: string, replacement: string) => void;
  setProjectName: (name: string) => void;
  setTheme: (theme: "dark" | "light") => void;
  setCleanView: (value: boolean) => void;
  setExporting: (value: boolean) => void;
  setResolvedTone: (tone: "light" | "dark") => void;
  dismissHint: () => void;
  selectSlide: (id: string) => void;
  selectLayer: (id: string | null) => void;
  selectLayers: (ids: string[]) => void;
  toggleLayer: (id: string) => void;
  addSlide: () => void;
  duplicateActiveSlide: (id?: string) => void;
  deleteSlide: (id: string) => void;
  restoreDeletedPage: (id: string) => void;
  renamePage: (id: string, name: string) => void;
  reorderSlides: (from: number, to: number) => void;
  updateSlide: (patch: Partial<Slide>) => void;
  setPageSection: (id: string, name: string) => void;
  arrangePageSection: (name: string, action: "duplicate" | "up" | "down") => void;
  appendGeneratedPages: (pages: Slide[]) => void;
  addProjectFont: (font: { family: string; assetId: string }) => void;
  saveDesignVariable: (variable: DesignVariable) => void;
  setVariableMode: (mode: "default" | "alternate") => void;
  bindDesignVariable: (field: "fill" | "gap", variableId: string, layerId?: string) => void;
  publishComponent: (rootId: string, name?: string, variantName?: string) => void;
  insertLinkedComponent: (componentId: string, variantId: string) => void;
  resetComponentOverrides: (rootId: string) => void;
  switchComponentVariant: (rootId: string, variantId: string) => void;
  relinkImageAsset: (previousId: string, replacementId: string, scope?: { pageId: string; layerId?: string }) => void;
  replaceProjectText: (pageIds: ReadonlySet<string>, search: string, replacement: string, matchCase: boolean) => void;
  setAspect: (aspect: AspectId) => void;
  resizeSlide: (width: number, height: number) => void;
  activeTool: FigmaTool;
  setActiveTool: (tool: FigmaTool) => void;
  addFrame: (x: number, y: number, width: number, height: number) => void;
  setLayout: (layoutId: LayoutId) => void;
  updateLayer: (id: string, patch: Partial<Layer>, slideId?: string) => void;
  updateLayers: (updates: { id: string; patch: Partial<Layer> }[]) => void;
  addText: (text?: string) => void;
  addShape: (shape?: DrawingTool, bounds?: Partial<ShapeLayer>) => void;
  placeImage: (assetId: string, slotId?: string, videoAssetId?: string, pageId?: string) => void;
  setImageAsBackground: (layerId: string) => void;
  registerAsset: (id: string, info: AssetInfo) => void;
  moveLayer: (id: string, direction: "up" | "down" | "top" | "bottom") => void;
  moveLayers: (ids: string[], direction: "up" | "down" | "top" | "bottom") => void;
  loadTemplate: (templateId: string, pageIndex?: number) => void;
  loadSlideTemplate: (slide: Slide) => void;
  setZoom: (zoom: number) => void;
  deleteAsset: (id: string) => Promise<boolean>;
  deleteLayer: (id: string | string[]) => void;
  duplicateLayer: (id: string | string[]) => void;
  placeLayers: (layers: Layer[], inPlace?: boolean, foreignProject?: boolean) => void;
  reparentLayers: (ids: string[], parentId?: string) => void;
  groupLayers: (ids: string[]) => void;
  maskLayers: (ids: string[]) => void;
  combineSelectedShapes: (ids: string[], operation: ShapeOperation) => boolean;
  releaseMask: (id: string) => void;
  ungroupLayers: (ids: string[]) => void;
  toggleShortcuts: () => void;
  setSnapToGrid: (enabled: boolean) => void;
  toggleSafeGuides: () => void;
  setSafeGuidePreset: (preset: SafeGuidePreset) => void;
  setSharedBrandLocked: (locked: boolean) => void;
  saveBrandKit: (name: string) => void;
  deleteBrandKit: (name: string) => void;
  applyStyleAll: () => void;
  updateBrand: (patch: Partial<BrandKit>) => void;
  updateWatermark: (patch: Partial<WatermarkSettings>) => void;
  addComment: (body: string, layerId?: string, x?: number, y?: number) => void;
  updateComment: (id: string, patch: Partial<Pick<DesignComment, "body" | "resolved">>) => void;
  deleteComment: (id: string) => void;
  replaceProject: (project: Project) => void;
}

type Store = EditorState & EditorActions;

function applySlideAutoLayout(slide: Slide): Slide {
  const settings = slide.autoLayout;
  if (!settings) return slide;
  const visible = slide.layers.filter((layer) => !layer.parentId && layer.visible !== false);
  const heightOf = (layer: Layer) => "height" in layer ? layer.height : layer.fontSize * layer.lineHeight;
  const widths = new Map(visible.map((layer) => [layer.id, layer.width]));
  const heights = new Map(visible.map((layer) => [layer.id, heightOf(layer)]));
  const alignCross = (start: number, available: number, size: number, alignment: "start" | "center" | "end") => alignment === "start" ? start : alignment === "end" ? start + available - size : start + (available - size) / 2;
  const { paddingLeft: left, paddingRight: right, paddingTop: top, paddingBottom: bottom, gap } = settings;
  const availableWidth = Math.max(1, slide.width - left - right);
  const availableHeight = Math.max(1, slide.height - top - bottom);
  const positions = new Map<string, { x: number; y: number }>();

  const fillWidths = visible.filter((layer) => layer.autoSizing?.width === "fill");
  const fillHeights = visible.filter((layer) => layer.autoSizing?.height === "fill" && "height" in layer);
  if (settings.flow === "horizontal" && !settings.wrap && fillWidths.length) {
    const fixed = visible.filter((layer) => layer.autoSizing?.width !== "fill").reduce((sum, layer) => sum + layer.width, 0);
    const size = Math.max(1, (availableWidth - fixed - gap * (visible.length - 1)) / fillWidths.length);
    fillWidths.forEach((layer) => widths.set(layer.id, size));
  } else if (settings.flow === "vertical" && !settings.wrap && fillHeights.length) {
    const fixed = visible.filter((layer) => layer.autoSizing?.height !== "fill").reduce((sum, layer) => sum + heightOf(layer), 0);
    const size = Math.max(1, (availableHeight - fixed - gap * (visible.length - 1)) / fillHeights.length);
    fillHeights.forEach((layer) => heights.set(layer.id, size));
  }
  if (settings.flow === "horizontal" && fillHeights.length) {
    fillHeights.forEach((layer) => heights.set(layer.id, availableHeight));
  } else if (settings.flow === "vertical" && fillWidths.length) {
    fillWidths.forEach((layer) => widths.set(layer.id, availableWidth));
  }

  if (settings.flow === "horizontal" && !settings.wrap) {
    let x = left;
    for (const layer of visible) {
      const width = widths.get(layer.id) ?? layer.width, height = heights.get(layer.id) ?? heightOf(layer);
      positions.set(layer.id, { x, y: alignCross(top, availableHeight, height, settings.alignmentY) });
      x += width + gap;
    }
  } else if (settings.flow === "vertical" && !settings.wrap) {
    let y = top;
    for (const layer of visible) {
      const width = widths.get(layer.id) ?? layer.width, height = heights.get(layer.id) ?? heightOf(layer);
      positions.set(layer.id, { x: alignCross(left, availableWidth, width, settings.alignmentX), y });
      y += height + gap;
    }
  } else if (settings.flow === "horizontal" && settings.wrap) {
    let x = left, y = top, rowHeight = 0;
    for (const layer of visible) {
      const width = widths.get(layer.id) ?? layer.width, height = heights.get(layer.id) ?? heightOf(layer);
      if (x > left && x + width > slide.width - right) { x = left; y += rowHeight + gap; rowHeight = 0; }
      positions.set(layer.id, { x, y: alignCross(y, rowHeight || height, height, settings.alignmentY) });
      x += width + gap;
      rowHeight = Math.max(rowHeight, height);
    }
  } else if (settings.flow === "vertical" && settings.wrap) {
    let x = left, y = top, columnWidth = 0;
    for (const layer of visible) {
      const width = widths.get(layer.id) ?? layer.width, height = heights.get(layer.id) ?? heightOf(layer);
      if (y > top && y + height > slide.height - bottom) { x += columnWidth + gap; y = top; columnWidth = 0; }
      positions.set(layer.id, { x: alignCross(x, columnWidth || width, width, settings.alignmentX), y });
      y += height + gap;
      columnWidth = Math.max(columnWidth, width);
    }
  } else {
    const columns = Math.min(visible.length || 1, Math.max(1, settings.gridColumns));
    const cellWidth = (availableWidth - gap * (columns - 1)) / columns;
    visible.filter((layer) => layer.autoSizing?.width === "fill").forEach((layer) => widths.set(layer.id, Math.max(1, cellWidth)));
    const rowHeights: number[] = [];
    visible.forEach((layer, index) => { const row = Math.floor(index / columns); rowHeights[row] = Math.max(rowHeights[row] ?? 0, heights.get(layer.id) ?? heightOf(layer)); });
    const rowOffsets: number[] = [];
    rowHeights.forEach((_, index) => { rowOffsets[index] = index === 0 ? top : rowOffsets[index - 1] + rowHeights[index - 1] + gap; });
    visible.forEach((layer, index) => {
      const column = index % columns, row = Math.floor(index / columns);
      const cellX = left + column * (cellWidth + gap);
      const width = widths.get(layer.id) ?? layer.width, height = heights.get(layer.id) ?? heightOf(layer);
      positions.set(layer.id, { x: alignCross(cellX, cellWidth, width, settings.alignmentX), y: alignCross(rowOffsets[row], rowHeights[row], height, settings.alignmentY) });
    });
  }

  return { ...slide, layers: slide.layers.map((layer) => {
    const position = positions.get(layer.id);
    const width = widths.get(layer.id);
    const height = heights.get(layer.id);
    return position ? { ...layer, ...position, ...(width !== undefined ? { width } : {}), ...(height !== undefined && "height" in layer ? { height } : {}) } : layer;
  }) };
}

function reconcileFramePositions(previous: Slide, next: Slide): Slide {
  if (!next.layers.some(layer => layer.parentId)) return next;
  const old = new Map(previous.layers.map(layer => [layer.id, layer]));
  const current = new Map(next.layers.map(layer => [layer.id, layer]));
  const transforms = new Map<string, ReturnType<typeof groupTransform>>();
  for (const layer of orderedLayers(next.layers)) {
    const original = old.get(layer.id);
    if (!original) continue;
    const parent = layer.parentId ? current.get(layer.parentId) : undefined;
    const before = layer.parentId ? old.get(layer.parentId) : undefined;
    const inherited = layer.parentId && original.parentId === layer.parentId ? transforms.get(layer.parentId) : undefined;
    let updated = layer;
    if (inherited) {
      const transformed = inherited.apply(layer);
      updated = { ...transformed,
        x: layer.x === original.x ? transformed.x : layer.x,
        y: layer.y === original.y ? transformed.y : layer.y };
      transforms.set(layer.id, inherited);
    } else if (parent?.type === "shape" && before?.type === "shape" && original.parentId === layer.parentId) {
      const local = { ...layer, parentId: undefined, x: layer.x - before.x, y: layer.y - before.y };
      const [resized] = applyConstraintsToLayers({ ...next, width: before.width, height: before.height, layers: [local] }, parent.width, parent.height);
      updated = { ...resized, parentId: parent.id,
        x: layer.x === original.x ? parent.x + resized.x : layer.x,
        y: layer.y === original.y ? parent.y + resized.y : layer.y };
    }
    if (!inherited && isShapeLayer(updated) && isShapeLayer(original) && (updated.isGroup || updated.isMask) &&
        (original.isGroup || original.isMask)) {
      const transform = groupTransform(original, updated);
      updated = { ...updated, width: original.width * transform.scale, height: original.height * transform.scale };
      if (updated.x !== original.x || updated.y !== original.y || updated.rotation !== original.rotation || transform.scale !== 1) {
        transforms.set(layer.id, transform);
      }
    }
    current.set(layer.id, updated);
  }
  for (const frame of orderedLayers(next.layers)) {
    if (frame.type !== "shape" || !frame.isFrame || !frame.autoLayout) continue;
    const parent = current.get(frame.id)!;
    const children = [...current.values()].filter(child => child.parentId === frame.id);
    const arranged = applySlideAutoLayout({ ...next, width: parent.width, height: "height" in parent ? parent.height : frame.height, autoLayout: frame.autoLayout,
      layers: children.map(child => ({ ...child, parentId: undefined, x: child.x - parent.x, y: child.y - parent.y })) });
    for (const child of arranged.layers) {
      const before = current.get(child.id)!;
      const x = parent.x + child.x, y = parent.y + child.y;
      if (before.type === "shape" && before.isFrame) {
        for (const id of subtreeIds([...current.values()], [before.id])) {
          if (id === before.id) continue;
          const item = current.get(id)!;
          current.set(id, { ...item, x: item.x + x - before.x, y: item.y + y - before.y });
        }
      }
      current.set(child.id, { ...child, parentId: frame.id, x, y });
    }
  }
  return { ...next, layers: next.layers.map(layer => current.get(layer.id)!) };
}

function patchActiveSlide(project: Project, slideId: string, updater: (slide: Slide) => Slide): Project {
  const source = project.slides.find(page => page.id === slideId);
  if (!source) return project;
  const updated = reconcileFramePositions(source, applySlideAutoLayout(updater(source)));
  const prior = new Map(source.layers.map(layer => [layer.id, layer]));
  const changes = new Map<string, Layer>();
  for (const layer of updated.layers) {
    if (layer.type === "shape" || !layer.contentLink) continue;
    const old = prior.get(layer.id);
    if (old?.type === "text" && layer.type === "text" && old.text !== layer.text ||
        old?.type === "image" && layer.type === "image" && (old.assetId !== layer.assetId || old.videoAssetId !== layer.videoAssetId)) {
      changes.set(layer.type + ":" + layer.contentLink, layer);
    }
  }
  const synchronize = (page: Slide): Slide => {
    if (!changes.size) return page;
    const layers = page.layers.map(layer => {
      if (layer.type === "shape" || !layer.contentLink) return layer;
      const value = changes.get(layer.type + ":" + layer.contentLink);
      if (value === layer) return layer;
      if (value?.type === "text" && layer.type === "text") return { ...layer, spans: rebaseSpans(layer, value.text), text: value.text };
      if (value?.type === "image" && layer.type === "image") return { ...layer, assetId: value.assetId, videoAssetId: value.videoAssetId };
      return layer;
    });
    return layers.some((item, i) => item !== page.layers[i]) ? applySlideAutoLayout({ ...page, layers }) : page;
  };
  return syncCounters({
    ...project,
    updatedAt: Date.now(),
    slides: project.slides.map(slide => synchronize(slide.id === slideId ? updated : slide)),
  });
}

const initial = createProject();
let hydrationPromise: Promise<void> | null = null;

export const useEditorStore = create<Store>()(
  temporal(
    (set, get) => ({
      project: initial,
      selectedSlideId: initial.slides[0].id,
      selectedLayerIds: initial.slides[0].layers[0]?.id ? [initial.slides[0].layers[0]?.id] : [],
      cleanView: false,
      theme: "dark",
      hydrated: false,
      hydrationWarning: null,
      hydrationAbandoned: false,
      assets: {},
      loadedProjectFonts: [],
      setLoadedProjectFonts: loadedProjectFonts => set({ loadedProjectFonts }),
      resolvedTone: "light",
      hintDismissed: readStoredValue("card-studio:hint") === "1",
      exporting: false,
      zoom: 1,
      showShortcuts: false,
      snapToGrid: true,
      showSafeGuides: readStoredValue("cardcraft:show-safe-guides") === "1",
      safeGuidePreset: (["standard", "feed", "story", "minimal"] as const).includes(readStoredValue("cardcraft:safe-guide-preset") as SafeGuidePreset) ? readStoredValue("cardcraft:safe-guide-preset") as SafeGuidePreset : "standard",
      sharedBrandLocked: false,
      savedBrandKits: [],
      saveStatus: "saved",
      activeTool: "move",

      hydrate: () => {
        if (hydrationPromise) return hydrationPromise;
        hydrationPromise = (async () => {
          const projectAtHydrationStart = get().project;
          let warning: string | null = null;
          let invalidSavedProject = false;
          try {
            // Isolate storage reads so one rejected store does not discard the
            // saved project or keep the application behind its loading screen.
            const reads = await Promise.allSettled([
              loadProject(),
              withTimeout(loadAllAssets(), HYDRATE_TIMEOUT_MS),
              withTimeout(loadAllAssetMetadata(), HYDRATE_TIMEOUT_MS),
              withTimeout(loadBrandKits(), HYDRATE_TIMEOUT_MS),
            ]);
            const [projectRead, assetRead, assetNamesRead, brandRead] = reads;
            const projectResult = projectRead.status === "fulfilled" ? projectRead.value : undefined;
            const assetResult = assetRead.status === "fulfilled" ? assetRead.value : undefined;
            const brandResult = brandRead.status === "fulfilled" ? brandRead.value : undefined;
            const savedCandidate = projectResult;
            const saved = isProjectDocument(savedCandidate) ? savedCandidate : undefined;
            invalidSavedProject = savedCandidate !== undefined && !saved;
            const blobs = assetResult?.value ?? {};
            const assetMetadata = assetNamesRead.status === "fulfilled" ? assetNamesRead.value.value ?? {} : {};
            const savedBrandKits = brandResult?.value ?? [];
            const assets: Record<string, AssetInfo> = { ...get().assets };

            await Promise.all(Object.entries(blobs).map(async ([id, blob]) => {
              if (assets[id] || !(blob instanceof Blob)) return;
              try {
                assets[id] = { ...await assetSource(blob), ...assetMetadata[id] };
              } catch (error) {
                console.warn(`Could not restore image asset ${id}`, error);
              }
            }));

            const projectChangedDuringHydration = get().project !== projectAtHydrationStart || get().hydrationAbandoned;
            if (saved?.slides?.length && !projectChangedDuringHydration) {
              set({
                project: syncCounters(saved),
                selectedSlideId: saved.slides[0].id,
                selectedLayerIds: [],
                assets,
                savedBrandKits,
              });
              useEditorStore.temporal.getState().clear();
            } else {
              set({ assets, savedBrandKits });
              if (saved?.slides?.length && projectChangedDuringHydration) {
                warning = "Local project restoration finished after editing began. Your current edits were kept.";
              }
            }

            if (reads.some((read) => read.status === "rejected")) {
              warning = "Some local data could not be loaded. The editor is ready; check browser storage permissions.";
            } else if ([assetResult, brandResult].some((result) => result?.timedOut)) {
              warning = "Some local storage reads timed out. The editor is ready; any available saved data was restored.";
            } else if (invalidSavedProject) {
              warning = "The saved project is invalid. A blank project has opened so you can continue editing.";
            }
          } catch (error) {
            console.error("Failed to hydrate project from IndexedDB", error);
            warning = "Saved data could not be loaded. The editor opened with a new project.";
          } finally {
            // The editor must always become usable, even if storage or URL
            // restoration fails unexpectedly.
            set({ hydrated: true, hydrationWarning: warning });
            if (get().project !== projectAtHydrationStart || invalidSavedProject) {
              const projectToSave = get().project;
              set({ saveStatus: "saving" });
              void saveProject(projectToSave).then(() => {
                if (get().project === projectToSave) set({ saveStatus: "saved" });
              }).catch((error) => {
                console.error("Could not save the restored project", error);
                if (get().project === projectToSave) set({ saveStatus: "error" });
              });
            }
          }
        })();
        return hydrationPromise;
      },

      persist: () => {
        const projectToSave = get().project;
        set({ saveStatus: "saving" });
        void saveProject(projectToSave).then(() => {
          if (get().project === projectToSave) set({ saveStatus: "saved" });
        }).catch((error) => {
          console.error("Could not save the project", error);
          if (get().project === projectToSave) set({ saveStatus: "error" });
        });
      },

      saveTextStyle: (name, source) => set(state => {
        const {fontFamily, fontWeight, fontSize, lineHeight, letterSpacing, italic} = source;
        const style = {fontFamily, fontWeight, fontSize, lineHeight, letterSpacing, italic};
        const typography = [...(state.project.typography ?? []).filter(item => item.name !== name), {name,style}];
        if (typography.length > 128) return state;
        const slides = state.project.slides.map(page => {
          const byId = new Map(page.layers.map(item => [item.id,item]));
          const layers = page.layers.map(item => item.type === "text" && !layerIsLocked(item,byId) &&
            (item.styleName === name || (page.id === state.selectedSlideId && item.id === source.id))
            ? {...item, ...style, styleName:name} : item);
          return applySlideAutoLayout({...page,layers});
        });
        return {project:{...state.project, typography, slides, updatedAt:Date.now()}};
      }),
      replaceFont: (family, replacement) => set(state => {
        const typography = state.project.typography?.map(item => item.style.fontFamily === family
          ? {...item,style:{...item.style,fontFamily:replacement}} : item);
        const slides = state.project.slides.map(page => {
          const byId = new Map(page.layers.map(item => [item.id, item]));
          const layers = page.layers.map(item =>
            item.type === "text" && item.fontFamily === family && !layerIsLocked(item, byId)
              ? {...item, fontFamily: replacement} : item);
          return applySlideAutoLayout({...page, layers});
        });
        return {project:{...state.project, typography, slides, updatedAt: Date.now()}};
      }),
      setProjectName: (name) =>
        set((state) => ({ project: { ...state.project, name, updatedAt: Date.now() } })),
      setTheme: (theme) => set({ theme }),
      setCleanView: (cleanView) => set({ cleanView }),
      setExporting: (exporting) => set({ exporting }),
      setResolvedTone: (resolvedTone) => set({ resolvedTone }),
      dismissHint: () => {
        writeStoredValue("card-studio:hint", "1");
        set({ hintDismissed: true });
      },
      selectSlide: (id) => set({ selectedSlideId: id, selectedLayerIds: [] }),
      arrangePageSection: (name, action) => set(state => {
        const pages = state.project.slides;
        const members = pages.filter(page => page.section === name);
        if (!members.length) return state;
        const remaining = pages.filter(page => page.section !== name);
        const first = pages.indexOf(members[0]);
        const last = pages.indexOf(members[members.length - 1]);
        let slides: Slide[];
        if (action === "duplicate") {
          if (pages.length + members.length > MAX_PROJECT_PAGES) return state;
          let copyName = name.slice(0, 65) + " copy";
          for (let suffix = 2; pages.some(page => page.section === copyName); suffix++) copyName = name.slice(0, 65) + ` copy ${suffix}`;
          const copies = members.map(page => ({ ...duplicateSlide(page), section: copyName }));
          const ids = new Map(members.map((page, index) => [page.id, copies[index].id]));
          for (const copy of copies) copy.layers = copy.layers.map(layer => ({
            ...layer, prototypeTargetSlideId: ids.get(layer.prototypeTargetSlideId ?? "") ?? layer.prototypeTargetSlideId,
          }));
          slides = [...pages.slice(0, last + 1), ...copies, ...pages.slice(last + 1)];
        } else {
          const neighbor = action === "up" ? pages[first - 1] : pages[last + 1];
          if (!neighbor) return state;
          let index = remaining.indexOf(neighbor);
          if (action === "up") {
            while (neighbor.section && index > 0 && remaining[index - 1].section === neighbor.section) index--;
          } else {
            index++;
            while (neighbor.section && remaining[index]?.section === neighbor.section) index++;
          }
          slides = [...remaining.slice(0, index), ...members, ...remaining.slice(index)];
        }
        return { project: syncCounters({ ...state.project, slides, updatedAt: Date.now() }) };
      }),
      setPageSection: (id, name) => set(state => {
        const page = state.project.slides.find(slide => slide.id === id);
        const section = name.trim().slice(0, 80) || undefined;
        if (!page || page.section === section) return state;
        const slides = state.project.slides.filter(slide => slide.id !== id);
        const last = slides.findLastIndex(slide => slide.section === section);
        slides.splice(last === -1 ? slides.length : last + 1, 0, { ...page, section });
        return { project: syncCounters({ ...state.project, slides, updatedAt: Date.now() }) };
      }),
      appendGeneratedPages: pages => set(state => {
        if (!pages.length || pages.length + state.project.slides.length > MAX_PROJECT_PAGES) return state;
        return { selectedSlideId: pages[0].id, selectedLayerIds: [], project: syncCounters({
          ...state.project, slides: [...state.project.slides, ...pages], updatedAt: Date.now(),
        }) };
      }),
      addProjectFont: font => set(state => {
        const fonts = state.project.fonts ?? [];
        if (fonts.length >= 64 || fonts.some(item => item.family.toLowerCase() === font.family.toLowerCase())) return state;
        return { project: { ...state.project, fonts: [...fonts, font], updatedAt: Date.now() } };
      }),
      saveDesignVariable: variable => set(state => {
        const variables = state.project.variables ?? [];
        if (variables.length >= 128 && !variables.some(item => item.id === variable.id)) return state;
        return { project: applyDesignVariables({ ...state.project, variables: [...variables.filter(item => item.id !== variable.id), variable], updatedAt: Date.now() }) };
      }),
      setVariableMode: mode => set(state => ({ project: applyDesignVariables({
        ...state.project, updatedAt: Date.now(), variableMode: mode,
      }) })),
      bindDesignVariable: (field, variableId, layerId) => set(state => {
        const variable = state.project.variables?.find(item => item.id === variableId);
        if (variableId && (!variable || variable.kind !== (field === "fill" ? "color" : "spacing"))) return state;
        if (layerId && field !== "fill") return state;
        const key = field === "fill" ? "fillVariableId" : "gapVariableId";
        const value = variableId || undefined;
        return { project: applyDesignVariables(patchActiveSlide(state.project, state.selectedSlideId, slide => {
          if (!layerId) return { ...slide, [key]: value };
          const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
          return { ...slide, layers: slide.layers.map(layer => layer.id === layerId && !layerIsLocked(layer, byId) ? { ...layer, [key]: value } : layer) };
        })) };
      }),
      publishComponent: (rootId, name, variantName) => set(state => {
        const selected = activeSlide(state);
        const root = selected?.layers.find(layer => layer.id === rootId);
        if (!selected || !root || !isGroup(root) || layerIsLocked(root, new Map(selected.layers.map(layer => [layer.id, layer])))) return state;
        const collection = state.project.components ?? [];
        const existing = collection.find(item => item.id === root.componentLink?.id);
        const prior = existing?.variants.find(item => item.id === root.componentLink?.variantId);
        if (!existing && (!name?.trim() || collection.length >= 64)) return state;
        if (variantName && (!existing || !variantName.trim() || existing.variants.length >= 24 ||
          existing.variants.some(item => item.name.toLowerCase() === variantName.trim().toLowerCase()))) return state;
        const id = existing?.id ?? nanoid();
        const variant = collectComponentVariant(selected, root, variantName ? nanoid() : prior?.id ?? nanoid(),
          variantName?.trim().slice(0, 80) || prior?.name || "Default");
        if (!variant.layers.length || variant.layers.length > 1000) return state;
        const component = { id, name: existing?.name ?? name!.trim().slice(0, 80),
          variants: prior && !variantName ? existing!.variants.map(item => item.id === prior.id ? variant : item) : [...(existing?.variants ?? []), variant] };
        const slides = state.project.slides.map(page => {
          let updated = page;
          if (page.id === selected.id) {
            const ids = subtreeIds(page.layers, [rootId]);
            updated = { ...page, layers: page.layers.map(layer => layer.id === rootId
              ? { ...layer, componentLink: { id, variantId: variant.id } }
              : ids.has(layer.id) ? { ...layer, componentPartId: layer.componentPartId ?? layer.id } : layer) };
          }
          if (prior && !variantName) for (const layer of page.layers) {
            const instance = linkedRoot(layer);
            if (instance?.id !== rootId && instance?.componentLink?.id === id && instance.componentLink.variantId === prior.id) {
              updated = updateComponentInstance(updated, instance, prior, variant);
            }
          }
          return updated;
        });
        const components = existing ? collection.map(item => item.id === id ? component : item) : [...collection, component];
        return { project: { ...state.project, components, slides, updatedAt: Date.now() } };
      }),
      insertLinkedComponent: (componentId, variantId) => set(state => {
        const page = activeSlide(state);
        const component = state.project.components?.find(item => item.id === componentId);
        const variant = component?.variants.find(item => item.id === variantId);
        if (!page || !component || !variant || page.layers.length + variant.layers.length + 1 > 1000) return state;
        const root: ShapeLayer = {
          id: nanoid(), type: "shape", shape: "rect", isFrame: true, isGroup: true,
          name: component.name, componentLink: { id: componentId, variantId }, fill: "#ffffff", fillOpacity: 0, cornerRadius: 0,
          x: (page.width - variant.width) / 2, y: (page.height - variant.height) / 2,
          width: variant.width, height: variant.height, rotation: 0,
        };
        const slides = state.project.slides.map(slide => slide.id === page.id
          ? updateComponentInstance({ ...page, layers: [...page.layers, root] }, root, undefined, variant) : slide);
        return { selectedLayerIds: [root.id], project: { ...state.project, slides, updatedAt: Date.now() } };
      }),
      resetComponentOverrides: rootId => set(state => {
        const page = activeSlide(state);
        const root = linkedRoot(page?.layers.find(layer => layer.id === rootId));
        const component = state.project.components?.find(item => item.id === root?.componentLink?.id);
        const variant = component?.variants.find(item => item.id === root?.componentLink?.variantId);
        if (!page || !root || !variant) return state;
        const byId = new Map(page.layers.map(layer => [layer.id, layer]));
        if (layerIsLocked(root, byId) || [...subtreeIds(page.layers, [root.id])].some(id => byId.get(id)?.locked)) return state;
        const restored = updateComponentInstance(page, root, undefined, variant);
        return {project: patchActiveSlide(state.project, page.id, () => restored)};
      }),
      switchComponentVariant: (rootId, variantId) => set(state => {
        const page = activeSlide(state);
        const root = linkedRoot(page?.layers.find(layer => layer.id === rootId));
        const component = state.project.components?.find(item => item.id === root?.componentLink?.id);
        const prior = component?.variants.find(item => item.id === root?.componentLink?.variantId);
        const next = component?.variants.find(item => item.id === variantId);
        if (!page || !root || !prior || !next || next === prior) return state;
        const byId = new Map(page.layers.map(layer => [layer.id, layer]));
        if (layerIsLocked(root, byId) || [...subtreeIds(page.layers, [root.id])].some(id => byId.get(id)?.locked)) return state;
        return { project: { ...state.project, updatedAt: Date.now(), slides: state.project.slides.map(slide =>
          slide.id === page.id ? updateComponentInstance(page, root, prior, next) : slide) } };
      }),
      relinkImageAsset: (previousId, replacementId, scope) => set(state => {
        if (previousId === replacementId || !state.assets[replacementId] || state.assets[replacementId].isFont) return state;
        const updatePaints = (paints: Slide["fills"]) => paints?.map(paint => ({
          ...paint,
          ...(paint.assetId === previousId && paint.kind !== "video" ? { assetId: replacementId } : {}),
          ...(paint.posterId === previousId ? { posterId: replacementId } : {}),
        }));
        const slides = state.project.slides.map(page => scope && page.id !== scope.pageId ? page : ({
          ...page,
          background: !scope?.layerId && page.background.kind === "image" && page.background.assetId === previousId
            ? { ...page.background, assetId: replacementId } : page.background,
          fills: scope?.layerId ? page.fills : updatePaints(page.fills), strokes: scope?.layerId ? page.strokes : updatePaints(page.strokes),
          layers: page.layers.map(layer => scope && layer.id !== scope.layerId ? layer : ({
            ...layer, fills: updatePaints(layer.fills), strokes: updatePaints(layer.strokes),
            ...(layer.type === "image" && layer.assetId === previousId ? { assetId: replacementId } : {}),
          })),
        }));
        return { project: { ...state.project, slides, updatedAt: Date.now() } };
      }),
      replaceProjectText: (pageIds, search, replacement, matchCase) => set(state => {
        const changes = textReplacements(state.project.slides, pageIds, search, replacement, matchCase);
        if (!changes.length || changes.some(item => item.text.length > 100_000)) return state;
        const byPage = new Map<string, Map<string, string>>();
        for (const item of changes) {
          if (!byPage.has(item.pageId)) byPage.set(item.pageId, new Map());
          byPage.get(item.pageId)!.set(item.id, item.text);
        }
        const slides = state.project.slides.map(page => {
          const replacements = byPage.get(page.id);
          if (!replacements) return page;
          const layers = page.layers.map(layer => layer.type === "text" && replacements.has(layer.id)
            ? { ...layer, spans: rebaseSpans(layer, replacements.get(layer.id)!), text: replacements.get(layer.id)! } : layer);
          return reconcileFramePositions(page, applySlideAutoLayout({ ...page, layers }));
        });
        return { project: { ...state.project, slides, updatedAt: Date.now() } };
      }),
      selectLayer: (id) => set({ selectedLayerIds: id ? [id] : [] }),
      selectLayers: (ids) => set({ selectedLayerIds: [...new Set(ids)] }),

      addSlide: () =>
        set((state) => {
          if (state.project.slides.length >= MAX_PROJECT_PAGES) return state;
          const current = state.project.slides.find((slide) => slide.id === state.selectedSlideId);
          let slide = createSlide(current?.aspect ?? "ig-portrait");
          if (current) {
            slide = applyLayout(
              {
                ...slide,
                background: { ...current.background },
                padding: current.padding,
                gap: current.gap,
                cornerRadius: current.cornerRadius,
                watermark: { ...current.watermark },
              },
              current.layoutId,
            );
          }
          const project = syncCounters({
            ...state.project,
            slides: [...state.project.slides, slide],
            updatedAt: Date.now(),
          });
          return { project, selectedSlideId: slide.id, selectedLayerIds: [] };
        }),

      duplicateActiveSlide: (id) =>
        set((state) => {
          const current = state.project.slides.find((slide) => slide.id === (id ?? state.selectedSlideId));
          if (!current || state.project.slides.length >= MAX_PROJECT_PAGES) return state;
          const copy = { ...duplicateSlide(current), name: (current.name || "Page").slice(0, 251) + " copy" };
          const index = state.project.slides.findIndex((slide) => slide.id === current.id);
          const slides = [...state.project.slides];
          slides.splice(index + 1, 0, copy);
          const project = syncCounters({ ...state.project, slides, updatedAt: Date.now() });
          return { project, selectedSlideId: copy.id, selectedLayerIds: [] };
        }),

      deleteSlide: (id) =>
        set((state) => {
          if (state.project.slides.length === 1) return state;
          const index = state.project.slides.findIndex(page => page.id === id);
          if (index < 0) return state;
          const page = state.project.slides[index];
          const slides = state.project.slides.filter((slide) => slide.id !== id);
          const selectedSlideId =
            state.selectedSlideId === id ? slides[Math.min(index, slides.length - 1)].id : state.selectedSlideId;
          return {
            project: syncCounters({ ...state.project, slides, updatedAt: Date.now(),
              deletedPages: [{ page, index, deletedAt: Date.now() }, ...(state.project.deletedPages ?? [])] }),
            selectedSlideId,
            selectedLayerIds: state.selectedSlideId === id ? [] : state.selectedLayerIds,
          };
        }),

      restoreDeletedPage: id => set(state => {
        const entry = state.project.deletedPages?.find(item => item.page.id === id);
        if (!entry || state.project.slides.length >= MAX_PROJECT_PAGES || state.project.slides.some(page => page.id === id)) return state;
        const slides = [...state.project.slides];
        slides.splice(Math.min(entry.index, slides.length), 0, entry.page);
        return { selectedSlideId: id, selectedLayerIds: [], project: syncCounters({ ...state.project, slides,
          deletedPages: state.project.deletedPages?.filter(item => item.page.id !== id), updatedAt: Date.now() }) };
      }),

      renamePage: (id, name) => set(state => {
        const value = name.trim().slice(0, 256);
        if (!value || !state.project.slides.some(page => page.id === id && page.name !== value)) return state;
        return { project: { ...state.project, updatedAt: Date.now(),
          slides: state.project.slides.map(page => page.id === id ? { ...page, name: value } : page) } };
      }),

      reorderSlides: (from, to) =>
        set((state) => {
          const slides = [...state.project.slides];
          if (!Number.isInteger(from) || !Number.isInteger(to) || !slides[from] || !slides[to] || from === to) return state;
          const [moved] = slides.splice(from, 1);
          slides.splice(to, 0, moved);
          return { project: syncCounters({ ...state.project, slides, updatedAt: Date.now() }) };
        }),

      updateSlide: (patch) => set(state => {
        if (Object.keys(patch).every(key => ["publishingCaption", "altText", "reviewDecision"].includes(key))) {
          const slides = state.project.slides.map(slide => slide.id === state.selectedSlideId ? { ...slide, ...patch } : slide);
          return { project: { ...state.project, updatedAt: Date.now(), slides } };
        }
        return { project: patchActiveSlide(state.project, state.selectedSlideId, slide => reflowSlots({ ...slide, ...patch })) };
      }),

      setAspect: (aspect) =>
        set((state) => ({
          project: patchActiveSlide(state.project, state.selectedSlideId, (slide) => {
            const preset = aspectById(aspect);
            const layers = applyConstraintsToLayers(slide, preset.width, preset.height);
            return reflowSlots({ ...slide, aspect, width: preset.width, height: preset.height, layers });
          }),
        })),

      resizeSlide: (width, height) =>
        set((state) => {
          const slide = state.project.slides.find((item) => item.id === state.selectedSlideId);
          if (!slide) return state;
          const nextWidth = Math.max(1, width);
          const nextHeight = Math.max(1, height);
          const layers = applyConstraintsToLayers(slide, nextWidth, nextHeight);
          return {
            project: patchActiveSlide(state.project, state.selectedSlideId, (s) =>
              reflowSlots({ ...s, width: nextWidth, height: nextHeight, layers }),
            ),
          };
        }),

      setActiveTool: (tool) => set({ activeTool: tool }),

      addFrame: (x, y, width, height) =>
        set((state) => {
          const slide = state.project.slides.find((item) => item.id === state.selectedSlideId);
          if (!slide) return state;
          const frame: Layer = {
            name: `Frame ${slide.layers.filter(item => item.type === "shape" && item.isFrame).length + 1}`,
            type: "shape",
            id: nanoid(),
            shape: "rect",
            x: Math.max(0, x),
            y: Math.max(0, y),
            width: Math.max(1, width),
            height: Math.max(1, height),
            rotation: 0,
            fill: "#ffffff",
            fillOpacity: 0,
            cornerRadius: 10,
            opacity: 1,
            stroke: "#0c8ce9",
            strokeWidth: 1,
            strokeOpacity: 0.6,
            isFrame: true,
            visible: true,
            locked: false,
          };
          return {
            selectedLayerIds: [frame.id],
            project: patchActiveSlide(state.project, slide.id, (current) => ({
              ...current,
              layers: addToFrameTree(current.layers, frame),
            })),
          };
        }),

      setLayout: (layoutId) =>
        set((state) => ({
          project: patchActiveSlide(state.project, state.selectedSlideId, (slide) => applyLayout(slide, layoutId)),
        })),

      updateLayer: (id, patch, slideId) =>
        set((state) => {
          const page = state.project.slides.find(slide => slide.id === (slideId ?? state.selectedSlideId));
          const layer = page?.layers.find(item => item.id === id);
          if (!layer || !page || (layerIsLocked(layer, new Map(page.layers.map(item => [item.id, item]))) &&
            !Object.keys(patch).every(key => key === "visible" || key === "locked"))) return state;
          if (layer.type === "text" && "text" in patch && typeof patch.text === "string" && !("spans" in patch)) {
            patch = { ...patch, spans: rebaseSpans(layer, patch.text) };
          }
          return { project: patchActiveSlide(state.project, page.id, (slide) => ({
            ...slide,
            layers: slide.layers.map((layer) => (layer.id === id ? ({ ...layer, ...patch } as Layer) : layer)),
          })) };
        }),

      updateLayers: (updates) => set((state) => {
        if (!updates.length) return state;
        const layers = activeSlide(state)?.layers ?? [];
        const byId = new Map(layers.map(item => [item.id, item]));
        const patches = new Map(updates.filter(({ id, patch }) => {
          const item = byId.get(id);
          return item && (!layerIsLocked(item, byId) || Object.keys(patch).every(key => key === "visible" || key === "locked"));
        }).map(({ id, patch }) => [id, patch]));
        if (!patches.size) return state;
        return {
          project: patchActiveSlide(state.project, state.selectedSlideId, (slide) => ({
            ...slide,
            layers: slide.layers.map((layer) => {
              const patch = patches.get(layer.id);
              return patch ? { ...layer, ...patch } as Layer : layer;
            }),
          })),
        };
      }),

      addText: (text = "New text") =>
        set((state) => {
          const slide = state.project.slides.find((item) => item.id === state.selectedSlideId);
          if (!slide) return state;
          const slot = textSlots(slide)[0];
          const layer = createTextLayer({
            text,
            x: slot?.x ?? slide.padding,
            y: slot?.y ?? slide.height / 3,
            width: slot?.width ?? slide.width - slide.padding * 2,
            fontSize: 48,
            align: "left",
            fontFamily: state.project.brand.defaultFont,
          });
          return {
            selectedLayerIds: [layer.id],
            project: patchActiveSlide(state.project, slide.id, (current) => ({
              ...current,
              layers: addToFrameTree(current.layers, layer),
            })),
          };
        }),

      addShape: (shapeKind = "rect", bounds) => set((state) => {
        const slide = state.project.slides.find((item) => item.id === state.selectedSlideId);
        if (!slide) return state;
        const size = Math.min(240, slide.width * 0.32, slide.height * 0.24);
        const shape: Layer = {
          type: "shape",
          id: nanoid(),
          shape: shapeKind,
          x: (slide.width - size) / 2,
          y: (slide.height - (shapeKind === "ellipse" ? size : size * 0.72)) / 2,
          width: size,
          height: shapeKind === "ellipse" ? size : size * 0.72,
          rotation: 0,
          fill: shapeKind === "ellipse" ? "#a855f7" : "#38bdf8",
          cornerRadius: 0,
          ...(isOutline(shapeKind) ? { stroke: "#64748b", strokeWidth: 3, fillVisible: false } : {}),
          ...bounds,
        };
        return {
          selectedLayerIds: [shape.id],
          project: patchActiveSlide(state.project, slide.id, (current) => ({ ...current, layers: addToFrameTree(current.layers, shape) })),
        };
      }),

      placeImage: (assetId, slotId, videoAssetId, pageId) =>
        set((state) => {
          const slide = state.project.slides.find((item) => item.id === (pageId ?? state.selectedSlideId));
          if (!slide) return state;
          const occupied = new Set(
            slide.layers.filter(isImageLayer).map((layer) => layer.slotId).filter(Boolean),
          );
          const slot =
            imageSlots(slide).find((item) => item.id === slotId) ??
            imageSlots(slide).find((item) => !occupied.has(item.id));
          const asset = state.assets[assetId];
          const dimensions = asset?.unsplash && asset.width && asset.height
            ? Math.min(Math.max(1, slide.width - slide.padding * 2) / asset.width,
              Math.max(1, (slide.height - slide.padding * 2) * 0.6) / asset.height)
            : undefined;
          const width = dimensions ? asset.width! * dimensions : slide.width - slide.padding * 2;
          const height = dimensions ? asset.height! * dimensions : (slide.height - slide.padding * 2) * 0.6;
          const layer = createImageLayer({
            assetId, videoAssetId,
            slotId: slot?.id,
            x: slot?.x ?? (dimensions ? (slide.width - width) / 2 : slide.padding),
            y: slot?.y ?? (dimensions ? (slide.height - height) / 2 : slide.padding),
            width: slot?.width ?? width,
            height: slot?.height ?? height,
            cornerRadius: Math.max(0, slide.cornerRadius),
          });
          return {
            ...(slide.id === state.selectedSlideId ? { selectedLayerIds: [layer.id] } : {}),
            project: patchActiveSlide(state.project, slide.id, (current) => ({
              ...current,
              layers: current.layoutId === "full-bleed-hero" && slot?.id === "image-1"
                ? [layer, ...current.layers]
                : addToFrameTree(current.layers, layer),
            })),
          };
        }),

      setImageAsBackground: (layerId) =>
        set((state) => {
          const slide = state.project.slides.find((item) => item.id === state.selectedSlideId);
          const image = slide?.layers.find((layer) => layer.id === layerId);
          if (!slide || !image || !isImageLayer(image) || layerIsLocked(image, new Map(slide.layers.map(layer => [layer.id, layer])))) return state;
          return {
            selectedLayerIds: [],
            project: patchActiveSlide(state.project, slide.id, (current) => ({
              ...current,
              background: { kind: "image", assetId: image.assetId, blur: 0, dim: 0, crop: { ...image.crop } },
              layers: current.layers.filter((layer) => layer.id !== layerId),
            })),
          };
        }),

      registerAsset: (id, info) =>
        set((state) => {
          const prev = state.assets[id];
          if (prev && prev.url && prev.url !== info.url && prev.url.startsWith("blob:")) {
            URL.revokeObjectURL(prev.url);
          }
          void saveAssetMetadata(id, {
            name: info.name ?? prev?.name,
            folder: Object.prototype.hasOwnProperty.call(info, "folder") ? info.folder : prev?.folder,
          });
          return { assets: { ...state.assets, [id]: info } };
        }),

      deleteAsset: async (id) => {
        const [projects, components, snapshots] = await Promise.all([loadProjects(), loadReusableComponents(), loadSnapshots()]);
        const temporalState = useEditorStore.temporal.getState();
        const templates = readStoredJson<{ slide: Slide }[]>("cardcraft:template-library", []);
        const state = get();
        const references = [...projects, state.project, ...snapshots.map(item => item.project),
          ...[...temporalState.pastStates, ...temporalState.futureStates].flatMap(item => item.project ? [item.project] : [])];
        const usesAsset = (layers: Layer[]) => layers.some(layer =>
          (layer.type === "image" && (layer.assetId === id || layer.videoAssetId === id)) ||
          [...(layer.fills ?? []), ...(layer.strokes ?? [])].some(paint => paint.assetId === id || paint.posterId === id));
        if (references.some(project => projectAssetIds(project).includes(id)) ||
          components.some(component => Object.hasOwn(component.assets, id) || usesAsset(component.layers)) ||
          (Array.isArray(templates) && templates.some(item => item?.slide && projectAssetIds({ ...state.project,
            slides: [item.slide], deletedPages: [], components: [], fonts: [] }).includes(id)))) return false;
        await idbDeleteAsset(id);
        set(current => {
          const asset = current.assets[id];
          if (asset?.url.startsWith("blob:")) URL.revokeObjectURL(asset.url);
          const { [id]: _, ...rest } = current.assets;
          return { assets: rest };
        });
        return true;
      },

      setZoom: (zoom) => set({ zoom: Math.min(2.5, Math.max(0.001, zoom)) }),

      loadTemplate: (templateId, pageIndex) =>
        set((state) => {
          const tmpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
          if (!tmpl) return state;
          const pages = tmpl.createPages();
          const slides = pageIndex === undefined ? pages : pages.slice(pageIndex, pageIndex + 1);
          const first = slides[0];
          if (!first || state.project.slides.length + slides.length > MAX_PROJECT_PAGES) return state;
          return {
            selectedSlideId: first.id,
            selectedLayerIds: [],
            project: syncCounters({
              ...state.project,
              slides: [...state.project.slides, ...slides],
              updatedAt: Date.now(),
            }),
          };
        }),

      loadSlideTemplate: (template) =>
        set((state) => {
          if (state.project.slides.length >= MAX_PROJECT_PAGES) return state;
          const newSlide = duplicateSlide(template);
          return {
            selectedSlideId: newSlide.id,
            selectedLayerIds: newSlide.layers[0]?.id ? [newSlide.layers[0].id] : [],
            project: syncCounters({ ...state.project, slides: [...state.project.slides, newSlide], updatedAt: Date.now() }),
          };
        }),

      moveLayer: (id, direction) => get().moveLayers([id], direction),

      moveLayers: (ids, direction) => set(state => {
        const page = activeSlide(state);
        if (!page || !ids.length) return state;
        const selected = new Set(ids);
        const byId = new Map(page.layers.map(layer => [layer.id, layer]));
        const siblings = new Map<string | undefined, Layer[]>();
        for (const layer of page.layers) {
          const sequence = siblings.get(layer.parentId);
          if (sequence) sequence.push(layer); else siblings.set(layer.parentId, [layer]);
        }
        const moves = (layer: Layer) => selected.has(layer.id) && !layerIsLocked(layer, byId);
        for (const [parent, sequence] of siblings) {
          if (direction === "top" || direction === "bottom") {
            const moving = sequence.filter(moves), others = sequence.filter(layer => !moves(layer));
            siblings.set(parent, direction === "top" ? [...others, ...moving] : [...moving, ...others]);
            continue;
          }
          const step = direction === "up" ? -1 : 1;
          for (let index = step < 0 ? sequence.length - 2 : 1; index >= 0 && index < sequence.length; index += step) {
            if (moves(sequence[index]) && !moves(sequence[index - step])) {
              [sequence[index], sequence[index - step]] = [sequence[index - step], sequence[index]];
            }
          }
        }
        const positions = new Map<string | undefined, number>();
        const layers = page.layers.map(layer => {
          const index = positions.get(layer.parentId) ?? 0;
          positions.set(layer.parentId, index + 1);
          return siblings.get(layer.parentId)![index];
        });
        if (layers.every((layer, index) => layer === page.layers[index])) return state;
        return { project: patchActiveSlide(state.project, page.id, current => ({ ...current, layers })) };
      }),

      toggleLayer: (id) =>
        set((state) => {
          const ids = state.selectedLayerIds.includes(id)
            ? state.selectedLayerIds.filter((i) => i !== id)
            : [...state.selectedLayerIds, id];
          return { selectedLayerIds: ids };
        }),

      deleteLayer: (id) => {
        const ids = Array.isArray(id) ? id : [id];
        set((state) => {
          const layers = activeSlide(state)?.layers ?? [];
          const byId = new Map(layers.map(layer => [layer.id, layer]));
          const removed = new Set(ids.flatMap(id => {
            const root = byId.get(id);
            if (!root || layerIsLocked(root, byId)) return [];
            const branch = [...subtreeIds(layers, [id])];
            return branch.some(child => byId.get(child)?.locked) ? [] : branch;
          }));
          if (!removed.size) return state;
          const remaining = state.selectedLayerIds.filter(i => !removed.has(i));
          return {
            selectedLayerIds: remaining,
            project: patchActiveSlide(state.project, state.selectedSlideId, (slide) => ({
              ...slide,
              layers: slide.layers.filter((layer) => !removed.has(layer.id)),
            })),
          };
        });
      },

      duplicateLayer: (id) => {
        const ids = Array.isArray(id) ? id : [id];
        set((state) => {
          const slide = state.project.slides.find((s) => s.id === state.selectedSlideId);
          if (!slide) return state;
          const copies: Layer[] = [];
          const duplicatedGroups = new Map<string, string>();
          const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
          const eligible = ids.filter(id => byId.has(id) && !layerIsLocked(byId.get(id)!, byId));
          const copiedIds = new Map([...subtreeIds(slide.layers, eligible)].map(id => [id, nanoid()]));
          for (const layerId of copiedIds.keys()) {
            const layer = slide.layers.find((l) => l.id === layerId);
            if (layer) {
              const groupId = layer.groupId ? (duplicatedGroups.get(layer.groupId) ?? nanoid()) : undefined;
              if (layer.groupId && groupId) duplicatedGroups.set(layer.groupId, groupId);
              const copy = { ...layer, ...remapPaintSources(layer, copiedIds), id: copiedIds.get(layerId)!, parentId: layer.parentId ? copiedIds.get(layer.parentId) ?? layer.parentId : undefined, groupId, x: layer.x + 20, y: layer.y + 20 } as Layer;
              copies.push(copy);
            }
          }
          if (copies.length === 0) return state;
          return {
            selectedLayerIds: copies.map((c) => c.id),
            project: patchActiveSlide(state.project, state.selectedSlideId, (current) => ({
              ...current,
              layers: [...current.layers, ...copies],
            })),
          };
        });
      },

      placeLayers: (layers, inPlace = false, foreignProject = false) => set((state) => {
        const slide = state.project.slides.find((item) => item.id === state.selectedSlideId);
        if (!slide || !layers.length || slide.layers.length + layers.length > 1000) return state;
        const layerHeight = (layer: Layer) => isImageLayer(layer) || isShapeLayer(layer) ? layer.height : layer.fontSize * layer.lineHeight;
        const minX = Math.min(...layers.map((layer) => layer.x));
        const minY = Math.min(...layers.map((layer) => layer.y));
        const maxX = Math.max(...layers.map((layer) => layer.x + layer.width));
        const maxY = Math.max(...layers.map((layer) => layer.y + layerHeight(layer)));
        const offsetX = inPlace ? 0 : (slide.width - (maxX - minX)) / 2 - minX;
        const offsetY = inPlace ? 0 : (slide.height - (maxY - minY)) / 2 - minY;
        const groups = new Map<string, string>();
        const copiedIds = new Map(layers.map(layer => [layer.id, nanoid()]));
        const copies = layers.map((layer) => {
          if (layer.groupId && !groups.has(layer.groupId)) groups.set(layer.groupId, nanoid());
          return {
            ...structuredClone(layer),
            id: copiedIds.get(layer.id)!,
            ...remapPaintSources(layer, copiedIds),
            parentId: layer.parentId ? copiedIds.get(layer.parentId) : undefined,
            groupId: layer.groupId ? groups.get(layer.groupId) : undefined,
            x: layer.x + offsetX,
            y: layer.y + offsetY,
            ...(foreignProject ? { componentLink: undefined, componentPartId: undefined, fillVariableId: undefined,
              prototypeTargetSlideId: undefined } : {}),
          } as Layer;
        });
        return {
          selectedLayerIds: copies.filter(layer => !layer.parentId).map(layer => layer.id),
          project: patchActiveSlide(state.project, slide.id, (current) => ({ ...current, layers: [...current.layers, ...copies] })),
        };
      }),

      reparentLayers: (ids, parentId) => set(state => {
        const page = activeSlide(state);
        if (!page) return state;
        const byId = new Map(page.layers.map(layer => [layer.id, layer]));
        const parent = parentId ? byId.get(parentId) : undefined;
        if (parentId && (!parent || !isFrame(parent) || layerIsLocked(parent, byId))) return state;
        const selected = new Set(ids);
        const parentAncestors = new Set(parent ? [parent.id, ...frameAncestors(parent, byId).map(layer => layer.id)] : []);
        const roots = orderedLayers(page.layers).filter(layer => selected.has(layer.id) &&
          !layerIsLocked(layer, byId) && layer.parentId !== parentId &&
          !frameAncestors(layer, byId).some(other => selected.has(other.id)) && !parentAncestors.has(layer.id));
        if (!roots.length) return state;
        const moved = new Map(roots.map(layer => [layer.id, { ...layer, parentId }]));
        return { project: { ...state.project, updatedAt: Date.now(), slides: state.project.slides.map(current => current.id === page.id
          ? { ...current, layers: [...current.layers.filter(layer => !moved.has(layer.id)), ...moved.values()] } : current) } };
      }),

      combineSelectedShapes: (ids, operation) => {
        const state = get();
        const slide = activeSlide(state);
        if (!slide) return false;
        const operands = booleanOperands(slide.layers, ids);
        if (!operands.length) return false;
        const geometry = combineShapes(operands, operation);
        if (!geometry) return false;
        const id = nanoid();
        const shape: ShapeLayer = { ...operands[0], ...geometry, id, shape: "polygon",
          name: shapeOperations.find(([kind]) => kind === operation)?.[1], rotation: 0,
          flipX: false, flipY: false, points: undefined, cornerRadius: 0 };
        const used = new Set(operands.map(item => item.id));
        const last = operands.at(-1)?.id;
        set({ selectedLayerIds: [id], project: patchActiveSlide(state.project, slide.id, page => ({
          ...page, layers: page.layers.flatMap(item => item.id === last ? [shape] : used.has(item.id) ? [] : [item]),
        })) });
        return true;
      },
      maskLayers: ids => set(state => {
        const slide = activeSlide(state);
        const mask = slide && maskCandidate(slide.layers, ids);
        if (!slide || !mask) return state;
        const roots = new Set(groupableLayers(slide.layers, ids).map(layer => layer.id));
        const layers = slide.layers.map(layer => layer.id === mask.id
          ? { ...mask, isFrame: true, isMask: true, clipContent: true }
          : roots.has(layer.id) ? { ...layer, parentId: mask.id } : layer);
        return { selectedLayerIds: [mask.id],
          project: patchActiveSlide(state.project, slide.id, page => ({ ...page, layers })) };
      }),
      releaseMask: id => set(state => {
        const slide = activeSlide(state);
        const mask = slide?.layers.find(layer => layer.id === id);
        if (!slide || !mask || mask.type !== "shape" || !mask.isMask) return state;
        const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
        if (layerIsLocked(mask, byId) || slide.layers.some(layer => layer.parentId === id && layer.locked)) return state;
        const layers = orderedLayers(slide.layers).map(layer => layer.id === id
          ? { ...mask, isFrame: undefined, isMask: undefined, clipContent: undefined }
          : layer.parentId === id ? { ...layer, parentId: mask.parentId } : layer);
        return { project: patchActiveSlide(state.project, slide.id, page => ({ ...page, layers })) };
      }),
      groupLayers: (ids) => set((state) => {
        const slide = activeSlide(state);
        if (!slide) return state;
        const members = groupableLayers(slide.layers, ids);
        if (!members.length) return state;
        const memberIds = new Set(members.map(layer => layer.id));
        const x = Math.min(...members.map(layer => layer.x));
        const y = Math.min(...members.map(layer => layer.y));
        const right = Math.max(...members.map(layer => layer.x + layer.width));
        const bottom = Math.max(...members.map(layer => layer.y + ("height" in layer
          ? layer.height : layer.fontSize * layer.lineHeight * layer.text.split("\n").length)));
        const group: Layer = {
          id: nanoid(), type: "shape", shape: "rect", isFrame: true, isGroup: true,
          parentId: members[0].parentId, x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y),
          rotation: 0, fill: "#ffffff", fillOpacity: 0, cornerRadius: 0, opacity: 1,
          name: `Group ${slide.layers.filter(isGroup).length + 1}`,
        };
        const last = members[members.length - 1].id;
        const layers = slide.layers.flatMap(layer => {
          const next = memberIds.has(layer.id) ? { ...layer, parentId: group.id, groupId: undefined } : layer;
          return layer.id === last ? [group, next] : [next];
        });
        return {
          selectedLayerIds: [group.id],
          project: patchActiveSlide(state.project, slide.id, current => ({ ...current, layers })),
        };
      }),

      ungroupLayers: (ids) => set((state) => {
        const selected = new Set(ids);
        const slide = activeSlide(state);
        if (!slide) return state;
        const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
        const lockedParents = new Set(slide.layers.flatMap(layer => layer.locked && layer.parentId ? [layer.parentId] : []));
        const lockedGroups = new Set(slide.layers.flatMap(layer => layer.groupId && layerIsLocked(layer, byId) ? [layer.groupId] : []));
        const editable = slide.layers.filter(layer => selected.has(layer.id) && !layerIsLocked(layer, byId));
        const containers = new Set(editable.filter(layer => isGroup(layer) && !lockedParents.has(layer.id)).map(layer => layer.id));
        const groups = new Set(editable.flatMap(layer => layer.groupId && !lockedGroups.has(layer.groupId) ? [layer.groupId] : []));
        if (!groups.size && !containers.size) return state;
        let layers = slide.layers;
        const nextSelection = new Set(ids);
        for (const group of orderedLayers(slide.layers).reverse()) {
          if (!containers.has(group.id)) continue;
          const children = layers.filter(layer => layer.parentId === group.id);
          const childIds = new Set(children.map(layer => layer.id));
          nextSelection.delete(group.id);
          children.forEach(child => nextSelection.add(child.id));
          layers = layers.filter(layer => !childIds.has(layer.id)).flatMap(layer => layer.id === group.id
            ? children.map(child => ({ ...child, parentId: group.parentId })) : [layer]);
        }
        return {
          selectedLayerIds: [...nextSelection],
          project: patchActiveSlide(state.project, slide.id, current => ({
            ...current,
            layers: layers.map(layer => groups.has(layer.groupId ?? "") ? { ...layer, groupId: undefined } : layer),
          })),
        };
      }),

      toggleShortcuts: () =>
        set((state) => ({ showShortcuts: !state.showShortcuts })),

      setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
      toggleSafeGuides: () => set((state) => {
        const showSafeGuides = !state.showSafeGuides;
        writeStoredValue("cardcraft:show-safe-guides", showSafeGuides ? "1" : "0");
        return { showSafeGuides };
      }),
      setSafeGuidePreset: (safeGuidePreset) => {
        writeStoredValue("cardcraft:safe-guide-preset", safeGuidePreset);
        set({ safeGuidePreset });
      },
      setSharedBrandLocked: (sharedBrandLocked) => set({ sharedBrandLocked }),

      saveBrandKit: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const kit = { ...get().project.brand, name: trimmed, palette: [...get().project.brand.palette] };
        set((state) => {
          const kits = [...state.savedBrandKits.filter((item) => item.name !== trimmed), kit];
          void saveBrandKits(kits);
          return { savedBrandKits: kits };
        });
      },

      deleteBrandKit: (name) => set((state) => {
        const kits = state.savedBrandKits.filter((kit) => kit.name !== name);
        void saveBrandKits(kits);
        return { savedBrandKits: kits };
      }),

      applyStyleAll: () =>
        set((state) => ({
          project: { ...applyStyleToAll(state.project, state.selectedSlideId), updatedAt: Date.now() },
        })),

      updateBrand: (patch) =>
        set((state) => ({
          project: { ...state.project, brand: { ...state.project.brand, ...patch }, updatedAt: Date.now() },
        })),

      updateWatermark: (patch) =>
        set((state) => ({
          project: patchActiveSlide(state.project, state.selectedSlideId, (slide) => ({
            ...slide,
            watermark: { ...slide.watermark, ...patch },
          })),
        })),

      addComment: (body, layerId, x, y) => set((state) => {
        const trimmed = body.trim();
        if (!trimmed) return state;
        const comment: DesignComment = { id: nanoid(), slideId: state.selectedSlideId, layerId, x, y, body: trimmed, createdAt: Date.now(), resolved: false };
        return { project: { ...state.project, comments: [...(state.project.comments ?? []), comment], updatedAt: Date.now() } };
      }),

      updateComment: (id, patch) => set((state) => ({
        project: { ...state.project, comments: (state.project.comments ?? []).map((comment) => comment.id === id ? { ...comment, ...patch } : comment), updatedAt: Date.now() },
      })),

      deleteComment: (id) => set((state) => ({
        project: { ...state.project, comments: (state.project.comments ?? []).filter((comment) => comment.id !== id), updatedAt: Date.now() },
      })),

      replaceProject: (project) => {
        const current = get();
        const switching = current.project.id !== project.id;
        const slide = (!switching && project.slides.find(item => item.id === current.selectedSlideId)) || project.slides[0];
        const selected = new Set(current.selectedLayerIds);
        set({
          project: syncCounters(project),
          selectedSlideId: slide?.id ?? "",
          selectedLayerIds: switching ? [] : slide?.layers.filter(layer => selected.has(layer.id)).map(layer => layer.id) ?? [],
        });
        if (switching) useEditorStore.temporal.getState().clear();
      },
    }),
    {
      limit: 60,
      partialize: (state) => {
        const { project, selectedSlideId, selectedLayerIds } = state;
        return { project, selectedSlideId, selectedLayerIds } as Store;
      },
      equality: (a, b) => a.project === b.project || continuesSliderDrag(a.project, b.project),
    },
  ),
);

export function activeSlide(state: EditorState): Slide | undefined {
  return state.project.slides.find((slide) => slide.id === state.selectedSlideId);
}

export function activeLayers(state: EditorState): Layer[] {
  const slide = activeSlide(state);
  if (!slide) return [];
  const ids = new Set(state.selectedLayerIds);
  return slide.layers.filter((layer) => ids.has(layer.id));
}

export function activeLayer(state: EditorState): Layer | undefined {
  return activeLayers(state)[0];
}

let persistTimer: number | undefined;
useEditorStore.subscribe((state, prev) => {
  if (!state.hydrated) return;
  if (state.project === prev.project) return;
  window.clearTimeout(persistTimer);
  useEditorStore.setState({ saveStatus: "saving" });
  const projectToSave = state.project;
  const switched = projectToSave.id !== prev.project.id;
  const persistRevision = () => {
    // The untouched startup placeholder has no user edits to preserve on a late restore.
    void saveProject(projectToSave, switched && prev.project !== initial ? prev.project : undefined).then(() => {
      if (useEditorStore.getState().project === projectToSave) useEditorStore.setState({ saveStatus: "saved" });
    }).catch((error) => {
      console.error("Could not save the project", error);
      if (useEditorStore.getState().project === projectToSave) useEditorStore.setState({ saveStatus: "error" });
    });
  };
  if (switched) persistRevision();
  else persistTimer = window.setTimeout(persistRevision, 400);
});
