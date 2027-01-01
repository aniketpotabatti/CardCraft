import { leaveIsolation, scopedSlide, useIsolation } from "../model/isolation";
import { useEffect, useRef } from "react";
import { exportActivePng } from "../export/png";
import { ingestImage } from "../lib/image-ingest";
import { activeLayers, activeSlide, useEditorStore } from "../model/store";
import { layerIsLocked, selectableLayerRoots, subtreeIds } from "../model/frames";
import { isLayer } from "../model/validation";
import type { Layer } from "../model/types";

import { matchesShortcut } from "./shortcuts";

const layerClipboardType = "application/x-cardcraft-layers";
type LayerClipboard = { projectId: string; layers: Layer[] };
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement &&
  Boolean(target.isContentEditable || target.closest("input,textarea,select,[contenteditable=true]"));

export function Keyboard({ beforeExport }: { beforeExport?: () => Promise<(() => void) | undefined> }) {
  const clipboard = useRef<LayerClipboard | undefined>(undefined);
  useEffect(() => {
    const pasteLayers = (payload: LayerClipboard, inPlace: boolean) => {
      const state = useEditorStore.getState();
      const needs = payload.layers.flatMap(layer => [
        ...(layer.type === "image" ? [layer.assetId, layer.videoAssetId] : []),
        ...[...(layer.fills ?? []), ...(layer.strokes ?? [])].flatMap(paint => [paint.assetId, paint.posterId]),
      ]);
      if (needs.some(id => id && !state.assets[id])) return;
      state.placeLayers(payload.layers, inPlace, state.project.id !== payload.projectId);
    };
    const copy = (event: ClipboardEvent) => {
      if (isTyping(event.target) || !event.clipboardData || document.querySelector('[role="dialog"][data-state="open"],[role="menu"]')) return;
      const state = useEditorStore.getState();
      const page = scopedSlide(activeSlide(state), useIsolation.getState().scope);
      if (!page || state.cleanView || !state.selectedLayerIds.length) return;
      const byId = new Map(page.layers.map(layer => [layer.id, layer]));
      const roots = state.selectedLayerIds.filter(id => {
        const layer = byId.get(id);
        if (!layer) return false;
        return event.type !== "cut" || (!layerIsLocked(layer, byId) && ![...subtreeIds(page.layers, [id])].some(child => byId.get(child)?.locked));
      });
      const ids = subtreeIds(page.layers, roots);
      const layers = page.layers.filter(layer => ids.has(layer.id));
      if (!layers.length) return;
      const payload = { projectId: state.project.id, layers: structuredClone(layers) };
      clipboard.current = payload;
      event.clipboardData.setData(layerClipboardType, JSON.stringify(payload));
      event.preventDefault();
      if (event.type === "cut") state.deleteLayer(roots);
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || document.querySelector('[role="dialog"][data-state="open"]') || useEditorStore.getState().cleanView) return;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (!typing && !target?.closest('[role="menu"]') && (event.ctrlKey || event.metaKey) && !event.altKey) {
        if (event.key.toLowerCase() === "a" && !event.shiftKey) {
          const state = useEditorStore.getState();
          const page = scopedSlide(activeSlide(state), useIsolation.getState().scope);
          if (page) { event.preventDefault(); state.selectLayers(selectableLayerRoots(page.layers)); }
          return;
        }
        if (event.key.toLowerCase() === "v" && event.shiftKey && clipboard.current) {
          event.preventDefault();
          pasteLayers(clipboard.current, true);
          return;
        }
      }

      if (document.querySelector('[role="menu"]')) return;
      if (!typing && event.key === "Escape" && useIsolation.getState().scope) {
        leaveIsolation();
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && useEditorStore.getState().activeTool !== "move") {
        useEditorStore.getState().setActiveTool("move");
        return;
      }
      if (!typing && event.key === "Escape" && !document.querySelector('[role="menu"]')) {
        useEditorStore.getState().selectLayer(null);
        return;
      }
      if (!typing && event.key === "Enter" && useEditorStore.getState().activeTool === "move" && !target?.closest("button,a,[role=menu]")) {
        const state = useEditorStore.getState();
        const [layer] = activeLayers(state);
        const layers = state.project.slides.find(slide => slide.id === state.selectedSlideId)?.layers ?? [];
        const id = event.shiftKey ? layer?.parentId : layer && layers.find(child => child.parentId === layer.id && child.visible !== false && !child.locked)?.id;
        if (id) { event.preventDefault(); state.selectLayer(id); }
      }
      if (useEditorStore.getState().activeTool === "comments") return;
      if (!typing && !target?.closest('[role="menu"]')) {
        const group = matchesShortcut(event, "group");
        const ungroup = matchesShortcut(event, "ungroup");
        if (group || ungroup) {
          const state = useEditorStore.getState();
          if (state.selectedLayerIds.length) {
            event.preventDefault();
            (group ? state.groupLayers : state.ungroupLayers)(state.selectedLayerIds);
          }
          return;
        }
      }
      if (!typing && matchesShortcut(event, "undo")) {
        event.preventDefault();
        useEditorStore.temporal.getState().undo();
        return;
      }
      if (!typing && matchesShortcut(event, "redo")) {
        event.preventDefault();
        useEditorStore.temporal.getState().redo();
        return;
      }
      if (!typing && matchesShortcut(event, "save")) {
        event.preventDefault();
        useEditorStore.getState().persist();
        return;
      }
      if (!typing && matchesShortcut(event, "export")) {
        event.preventDefault();
        void (async () => {
          let restoreCanvas: (() => void) | undefined;
          try {
            restoreCanvas = await beforeExport?.();
            await exportActivePng({ multiplier: 2, transparent: false });
          } catch (error) {
            alert(error instanceof Error ? error.message : "Could not prepare the page for export.");
          } finally {
            restoreCanvas?.();
          }
        })();
        return;
      }
      if (!typing && matchesShortcut(event, "duplicate")) {
        event.preventDefault();
        const state = useEditorStore.getState();
        if (state.selectedLayerIds.length) state.duplicateLayer(state.selectedLayerIds);
        else state.duplicateActiveSlide();
        return;
      }
      if (!typing && matchesShortcut(event, "delete")) {
        const { selectedLayerIds, deleteLayer } = useEditorStore.getState();
        if (selectedLayerIds.length) {
          event.preventDefault();
          deleteLayer(selectedLayerIds);
          return;
        }
      }
      if (!typing && matchesShortcut(event, "help")) {
        event.preventDefault();
        useEditorStore.getState().toggleShortcuts();
        return;
      }
      if (!typing && matchesShortcut(event, "addText")) {
        event.preventDefault();
        useEditorStore.getState().addText();
        return;
      }
      if (!typing && matchesShortcut(event, "guides")) {
        event.preventDefault();
        useEditorStore.getState().toggleSafeGuides();
        return;
      }
      if (!typing && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        const state = useEditorStore.getState();
        const layers = activeLayers(state).filter(layer => !layer.locked);
        if (layers.length) {
          event.preventDefault();
          const step = event.shiftKey ? 10 : 1;
          const deltaX = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
          const deltaY = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
          state.updateLayers(layers.map(layer => ({ id: layer.id, patch: { x: layer.x + deltaX, y: layer.y + deltaY } })));
        }
      }
    };

    const onPaste = async (event: ClipboardEvent) => {
      if (isTyping(event.target)) return;
      const state = useEditorStore.getState();
      if (state.cleanView || state.activeTool === "comments" || document.querySelector('[role="dialog"][data-state="open"],[role="menu"]')) return;
      const serialized = event.clipboardData?.getData(layerClipboardType);
      if (serialized && serialized.length < 8_000_000) {
        try {
          const payload = JSON.parse(serialized) as LayerClipboard;
          if (typeof payload.projectId === "string" && Array.isArray(payload.layers) && payload.layers.length <= 1000 &&
            payload.layers.every(isLayer) && new Set(payload.layers.map(layer => layer.id)).size === payload.layers.length) {
            event.preventDefault();
            clipboard.current = payload;
            pasteLayers(payload, false);
          }
        } catch { /* Ignore malformed clipboard data. */ }
        return;
      }
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (!file) continue;
          event.preventDefault();
          const ingested = await ingestImage(file);
          const { registerAsset, placeImage } = useEditorStore.getState();
          registerAsset(ingested.id, {
            url: ingested.previewUrl,
            name: file.name,
            width: ingested.width,
            height: ingested.height,
          });
          placeImage(ingested.id);
        }
      }
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    window.addEventListener("copy", copy);
    window.addEventListener("cut", copy);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("copy", copy);
      window.removeEventListener("cut", copy);
    };
  }, [beforeExport]);
  return null;
}
