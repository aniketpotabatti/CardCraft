import { LayoutHandles } from "./LayoutHandles";
import { renderCrop, useImageComparison } from "./image-edit";
import { layoutText, styled } from "../../model/typography";
import { adjustedImage } from "./paint-rendering";
import { snap } from "../../model/snapping";
import { Rulers } from "./Rulers";
import { useViewport } from "./useViewport";
import { replaceLayerImage } from "../../lib/replace-layer-image";
import { bindEffectGroup } from "./effect-rendering";
import type { Paint, ShapeLayer } from "../../model/types";
import type { PrototypeTransition } from "../../model/types";
import { gradientAxis, paintScene, shapePatternSource } from "./paint-rendering";
import { usePaintMedia } from "./use-paint-media";
import { paintsFor, type PaintSlot } from "../../model/paints";
import { hasShadow } from "../../model/types";
import { DrawingSurface, type StrokeStyle } from "./DrawingSurface";
import { isDrawingTool, vectorPath } from "../../model/drawing";
import { frameAncestors, frameClipPath, groupableLayers, isFrame, isGroup, layerIsLocked, maskCandidate, orderedLayers, subtreeIds } from "../../model/frames";
import type Konva from "konva";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Group, Image as KonvaImage, Layer, Line, Path, Rect, Ellipse, Stage, Text, Transformer } from "react-konva";
import { pickLogoTone } from "../../lib/luminance";
import { coverCrop, panCrop } from "../../lib/crop";
import { rasterizeSvg, watermarkBox } from "../../lib/svg-raster";
import { ingestImage } from "../../lib/image-ingest";
import { safeGuideBounds } from "../../model/safe-guides";
import { activeSlide, useEditorStore } from "../../model/store";
import type { ImageLayer, Layer as CanvasLayer, Slide, TextLayer } from "../../model/types";
import { isImageLayer, isShapeLayer, isTextLayer } from "../../model/types";
import { TextEditor } from "../overlays/TextEditor";
import { ContextMenu, type CanvasMenuAction } from "../overlays/ContextMenu";
import { setStudioStage } from "./stage-ref";
import { useHtmlImage } from "./use-html-image";



function hexToRgba(hex: string, alpha: number) {
  const raw = hex.replace("#", "");
  const n = parseInt(raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function gradientStops(slide: Slide) {
  if (slide.background.kind !== "gradient") return null;
  return slide.background;
}

function getTextHintColor(slide: Slide) {
  const base = slide.background.kind === "solid" ? slide.background.color : slide.background.kind === "gradient" ? slide.background.from : "#111827";
  const hex = base.replace("#", "");
  if (!/^[\da-f]{6}$/i.test(hex)) return "#F8FAFC";
  const [r, g, b] = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 0.62 ? "#334155" : "#F8FAFC";
}

export function StageCanvas({ snapshot, pagePositions, stroke, onFollowPrototype, presentationZoom, presentationCrop, presentationGuides }: {
  snapshot?: import("../../export/offscreen").RenderSnapshot;
  pagePositions?: Map<string, { x: number; y: number }>;
  stroke: StrokeStyle;
  onFollowPrototype?: (id: string, transition?: PrototypeTransition) => void;
  presentationZoom?: number;
  presentationCrop?: number;
  presentationGuides?: "standard" | "feed" | "story";
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const marqueeStart = useRef<{ id: number; x: number; y: number; selection: string[]; moving: boolean } | undefined>(undefined);
  const [marquee, setMarquee] = useState<{ x: number; y: number; width: number; height: number }>();
  const stageRef = useRef<Konva.Stage>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const selectedNode = useRef<Konva.Node | null>(null);
  const [size, setSize] = useState({ w: 640, h: 640 });
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const boundNodes = useRef<Record<string, Konva.Node | null>>({});
  const dragStart = useRef<Record<string, { x: number; y: number }>>({});
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; ids: string[]; overlapping?: CanvasLayer[]; target: "layer" | "background" } | null>(null);
  const [hoverBounds, setHoverBounds] = useState<{ x: number; y: number; width: number; height: number }>();
  const replaceImageInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<{ pageId: string; id: string } | undefined>(undefined);
  const [replaceError, setReplaceError] = useState("");
  const [spacing, setSpacing] = useState<{ x: number; y: number; horizontal: boolean; distance: number; length: number }[]>([]);
  useEffect(() => {
    const clear = () => setSpacing(current => current.length ? [] : current);
    const release = (event: KeyboardEvent) => { if (event.key === "Alt") clear(); };
    window.addEventListener("keyup", release);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", clear);
    };
  }, []);

  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isSpaceDown, setIsSpaceDown] = useState(false);
  const isDraggingPan = useRef(false);
  const panStart = useRef({ x: 0, y: 0 });
  const [prevSlideId, setPrevSlideId] = useState<string>();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isSpaceDown) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
        if (target?.closest("button,select,[role=dialog]") || e.defaultPrevented) return;
        e.preventDefault();
        setIsSpaceDown(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpaceDown(false);
        isDraggingPan.current = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const resetHand = () => { isDraggingPan.current = false; setIsSpaceDown(false); };
    window.addEventListener("blur", resetHand);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", resetHand);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [isSpaceDown]);

  const liveProject = useEditorStore((s) => s.project);
  const project = snapshot?.project ?? liveProject;
  const loadedProjectFonts = useEditorStore(state => state.loadedProjectFonts);
  const liveSlide = useEditorStore((s) => activeSlide(s));
  const slide = snapshot?.slide ?? liveSlide;
  const renderLayers = useMemo(() => {
    const layers = slide?.layers ?? [];
    const byId = new Map(layers.map(layer => [layer.id, layer]));
    return orderedLayers(layers).filter(layer => !frameAncestors(layer, byId).some(parent => parent.visible === false));
  }, [slide?.layers]);
  const layersById = useMemo(() => new Map(renderLayers.map(layer => [layer.id, layer])), [renderLayers]);
  const brushPreview = useEditorStore(s => s.brushPreview);
  const paintFocus = useEditorStore(s => s.paintFocus);
  const selectedLayerIds = useEditorStore((s) => s.selectedLayerIds);
  const selectedIds = useMemo(() => new Set(selectedLayerIds), [selectedLayerIds]);
  const selectedLayers = useMemo(
    () => (slide ? slide.layers.filter((layer) => selectedIds.has(layer.id)) : []),
    [slide, selectedIds],
  );
  const cleanView = useEditorStore((s) => s.cleanView);
  const liveExporting = useEditorStore((s) => s.exporting);
  const exporting = Boolean(snapshot) || liveExporting;
  const liveAssets = useEditorStore((s) => s.assets);
  const assets = snapshot?.assets ?? liveAssets;
  const liveMedia = usePaintMedia(snapshot ? undefined : slide, assets, cleanView && !exporting, () => stageRef.current?.batchDraw());
  const paintMedia = snapshot?.media ?? liveMedia;
  const liveResolvedTone = useEditorStore((s) => s.resolvedTone);
  const resolvedTone = snapshot?.tone ?? liveResolvedTone;
  const selectLayer = useEditorStore((s) => s.selectLayer);
  const selectSlide = useEditorStore((s) => s.selectSlide);
  const selectLayers = useEditorStore((s) => s.selectLayers);
  const toggleLayer = useEditorStore((s) => s.toggleLayer);
  const updateLayers = useEditorStore((s) => s.updateLayers);
  const updateLayer = useEditorStore((s) => s.updateLayer);
  const setResolvedTone = useEditorStore((s) => s.setResolvedTone);
  const registerAsset = useEditorStore((s) => s.registerAsset);
  const placeImage = useEditorStore((s) => s.placeImage);
  const zoom = useEditorStore((s) => s.zoom);
  const snapToGrid = useEditorStore((s) => s.snapToGrid);
  const showSafeGuides = useEditorStore((s) => s.showSafeGuides);
  const safeGuidePreset = useEditorStore((s) => s.safeGuidePreset);
  const duplicateLayer = useEditorStore((s) => s.duplicateLayer);
  const deleteLayer = useEditorStore((s) => s.deleteLayer);
  const moveLayers = useEditorStore((s) => s.moveLayers);
  const loadTemplate = useEditorStore((s) => s.loadTemplate);
  const addText = useEditorStore((s) => s.addText);
  const setImageAsBackground = useEditorStore((s) => s.setImageAsBackground);
  const updateSlide = useEditorStore((s) => s.updateSlide);
  const activeTool = useEditorStore((state) => state.activeTool);
  const canPan = isSpaceDown || activeTool === "hand";
  const locked = (layer: CanvasLayer) => layerIsLocked(layer, layersById);
  const addFrame = useEditorStore((state) => state.addFrame);
  const setActiveTool = useEditorStore((state) => state.setActiveTool);
  const addComment = useEditorStore((state) => state.addComment);
  type Point = { x: number; y: number };
  const [frameDraw, setFrameDraw] = useState<{ start: Point; end: Point } | null>(null);
  const [commentPoint, setCommentPoint] = useState<Point | null>(null);
  const [body, setBody] = useState("");
  const [openPin, setOpenPin] = useState<string | null>(null);
  const [interaction, setInteraction] = useState({ id: slide?.id, activeTool });
  if (interaction.id !== slide?.id || interaction.activeTool !== activeTool) {
    setInteraction({ id: slide?.id, activeTool });
    setFrameDraw(null);
    setCommentPoint(null);
    setOpenPin(null);
    setBody("");
  }
  const [isDragOver, setIsDragOver] = useState(false);
  const [isTextHintHovered, setIsTextHintHovered] = useState(false);

  // Reset pan when slide changes. Derived during render instead of resetting
  // state synchronously inside an effect.
  if (prevSlideId !== slide?.id) {
    setPan(pagePositions?.get(slide?.id ?? "") ?? { x: 0, y: 0 });
    setPrevSlideId(slide?.id);
  }

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const updateSize = () => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    };
    updateSize();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }
    const ro = new ResizeObserver(() => {
      updateSize();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (slide && presentationZoom === undefined) pagePositions?.set(slide.id, pan);
  }, [slide, pan, presentationZoom, pagePositions]);

  const presenting = presentationZoom !== undefined;
  const cropWidth = slide && presentationCrop ? Math.min(slide.width, slide.height * presentationCrop) : slide?.width;
  const cropHeight = slide && presentationCrop ? Math.min(slide.height, slide.width / presentationCrop) : slide?.height;
  const baseScale = cropWidth && cropHeight ? Math.min(size.w / cropWidth, size.h / cropHeight, 1) : 1;
  const scale = snapshot ? 1 : baseScale * (presentationZoom ?? zoom);
  const stageW = cropWidth ? cropWidth * scale : size.w;
  const stageH = cropHeight ? cropHeight * scale : size.h;
  const offset = {
    x: presenting ? Math.max(0, (size.w - stageW) / 2) : (size.w - stageW) / 2 + pan.x,
    y: presenting ? Math.max(0, (size.h - stageH) / 2) : (size.h - stageH) / 2 + pan.y,
  };

  useEffect(() => {
    if (!presenting || !wrapRef.current) return;
    const el = wrapRef.current;
    el.scrollLeft = Math.max(0, (stageW - size.w) / 2);
    el.scrollTop = Math.max(0, (stageH - size.h) / 2);
  }, [presentationZoom, presenting, stageW, stageH, size.w, size.h]);

  useEffect(() => {
    if (snapshot) return;
    setStudioStage(stageRef.current);
    return () => setStudioStage(null);
  }, [stageW, stageH, snapshot]);

  const hideUi = cleanView || exporting;
  useViewport(wrapRef, setPan, undefined, presenting || exporting);
  const [showRulers, setShowRulers] = useState(false);
  const selected = selectedLayers[0];
  const editingLayer = slide?.layers.find((layer) => layer.id === editingId && isTextLayer(layer)) as
    | TextLayer
    | undefined;

  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    const nodes = selectedLayers.filter((layer) => !layerIsLocked(layer, layersById) && layer.visible !== false)
      .map((layer) => layer.id)
      .map((id) => boundNodes.current[id])
      .filter(Boolean) as Konva.Node[];
    if (hideUi || nodes.length === 0 || editingId || selectedLayers.some((l) => isImageLayer(l) && !!l.slotId)) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedLayers, selectedLayerIds, hideUi, editingId, layersById]);

  const watermark = slide?.watermark;
  const brandName = watermark?.brandName?.trim();
  const socialHandle = watermark?.socialHandle?.trim();
  const customWatermark = Boolean(brandName || socialHandle);
  const [liveLogo, setLogoCanvas] = useState<HTMLCanvasElement | undefined>();

  useEffect(() => {
    if (snapshot || !watermark?.enabled || customWatermark) return;
    const svg = resolvedTone === "light" ? project.brand.logoLight : project.brand.logoDark;
    let cancelled = false;
    void rasterizeSvg(svg, watermark.size, 2).then((canvas) => {
      if (!cancelled) setLogoCanvas(canvas);
    });
    return () => {
      cancelled = true;
    };
  }, [snapshot, project.brand.logoDark, project.brand.logoLight, resolvedTone, customWatermark, watermark?.enabled, watermark?.size]);

  useEffect(() => {
    if (snapshot) return;
    if (!slide || !watermark?.enabled || watermark.tone !== "auto") {
      if (watermark && watermark.tone !== "auto") {
        setResolvedTone(watermark.tone);
      }
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;
    const box = watermarkBox(slide.width, slide.height, watermark.size, watermark.position, customWatermark ? 4 : undefined);
    const timer = window.setTimeout(() => {
      try {
        const tone = pickLogoTone(stage, box, useEditorStore.getState().resolvedTone);
        setResolvedTone(tone);
      } catch {
        /* sampling can fail before the tree is ready */
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [
    setResolvedTone,
    slide,
    snapshot,
    watermark,
    customWatermark,
    watermark?.enabled,
    watermark?.position,
    watermark?.size,
    watermark?.tone,
    slide?.background,
    slide?.layoutId,
  ]);

  const onLayerDragStart = useCallback(
    (layerId: string) => {
      const layers = slide?.layers ?? [];
      const byId = new Map(layers.map(layer => [layer.id, layer]));
      const hit = byId.get(layerId);
      const ancestors = hit ? frameAncestors(hit, byId) : [];
      const owner = ancestors.find(layer => selectedIds.has(layer.id) && isGroup(layer))
        ?? ancestors.filter(isGroup).at(-1);
      const root = selectedIds.has(layerId) ? layerId : owner?.id ?? layerId;
      const roots = selectedIds.has(root) ? selectedLayerIds : [root];
      if (!selectedIds.has(root)) selectLayer(root);
      const ids = subtreeIds(layers, roots.filter(id => byId.has(id) && isGroup(byId.get(id)!)));
      roots.forEach(id => ids.add(id));
      const snapshot: Record<string, { x: number; y: number }> = {};
      for (const id of ids) {
        if (byId.get(id)?.locked && roots.includes(id)) continue;
        const node = boundNodes.current[id];
        if (node) snapshot[id] = { x: node.x(), y: node.y() };
      }
      dragStart.current = snapshot;
    },
    [selectedLayerIds, selectedIds, slide, selectLayer],
  );

  const onLayerDragMove = useCallback(
    (node: Konva.Node, layerId: string) => {
      const start = dragStart.current[layerId];
      if (!start) return;
      const dx = node.x() - start.x;
      const dy = node.y() - start.y;
      if (Object.keys(dragStart.current).length > 1) {
        for (const id of Object.keys(dragStart.current)) {
          const base = dragStart.current[id];
          const n = boundNodes.current[id];
          if (n && base) n.position({ x: base.x + dx, y: base.y + dy });
        }
      } else if (slide && snapToGrid) {
        const layer = slide.layers.find((l) => l.id === layerId);
        if (layer) {
          const height = isTextLayer(layer) ? layer.fontSize * layer.lineHeight : layer.height;
          const peers = slide.layers.filter((candidate) => candidate.id !== layerId && candidate.visible !== false);
          const snapped = snap(layer.x + dx, layer.y + dy, layer.width, height, slide, peers);
          node.x(start.x + snapped.x - layer.x);
          node.y(start.y + snapped.y - layer.y);
          setGuides(snapped.guides);
          setSpacing(snapped.gaps.map(gap => ({
            ...gap, x: offset.x + gap.x * scale, y: offset.y + gap.y * scale, length: gap.distance * scale,
          })));
        }
      } else if (!snapToGrid) {
        setGuides({});
      }
    },
    [slide, snapToGrid, offset.x, offset.y, scale],
  );

  const onLayerDragEnd = useCallback(() => {
    setGuides({});
    setSpacing([]);
    const updates = Object.entries(dragStart.current).flatMap(([id, origin]) => {
      const node = boundNodes.current[id];
      const layer = slide?.layers.find(item => item.id === id);
      if (!node || !layer || layerIsLocked(layer, layersById)) return [];
      return [{ id, patch: { x: layer.x + node.x() - origin.x, y: layer.y + node.y() - origin.y } }];
    });
    updateLayers(updates);
    dragStart.current = {};
  }, [slide, layersById, updateLayers]);

  const onTransformerEnd = useCallback(() => {
    const tr = trRef.current;
    if (!tr) return;
    const nodes = tr.getNodes();
    if (!nodes.length) return;
    const nodeToLayerId = new Map<Konva.Node, string>();
    for (const [id, node] of Object.entries(boundNodes.current)) {
      if (node) nodeToLayerId.set(node, id);
    }
    for (const node of nodes) {
      const layerId = nodeToLayerId.get(node);
      if (!layerId || !slide) continue;
      const layer = slide.layers.find((l) => l.id === layerId);
      if (!layer) continue;
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      const signX = Math.sign(scaleX) || 1;
      const signY = Math.sign(scaleY) || 1;
      node.scaleX(signX);
      node.scaleY(signY);
      if (isTextLayer(layer)) {
        updateLayer(layerId, {
          x: node.x(),
          y: node.y(),
          rotation: node.rotation(),
          width: Math.max(40, layer.width * Math.abs(scaleX)),
          fontSize: Math.max(12, layer.fontSize * Math.abs(scaleY)),
        });
      } else if (isShapeLayer(layer) || isImageLayer(layer)) {
        updateLayer(layerId, {
          x: node.x(),
          y: node.y(),
          rotation: node.rotation(),
          width: Math.max(1, layer.width * Math.abs(scaleX)),
          height: Math.max(1, layer.height * Math.abs(scaleY)),
        });
      }
    }
    tr.getLayer()?.batchDraw();
  }, [slide, updateLayer]);

  const onWheel = (event: Konva.KonvaEventObject<WheelEvent>) => {
    if (!event.evt.altKey || event.evt.ctrlKey || event.evt.metaKey || presenting || !selected || !isImageLayer(selected)) return;
    event.evt.preventDefault();
    const currentCrop = selected.crop ?? { x: 0.5, y: 0.5, zoom: 1 };
    const next = Math.min(4, Math.max(1, currentCrop.zoom + (event.evt.deltaY > 0 ? -0.08 : 0.08)));
    updateLayer(selected.id, { crop: { ...currentCrop, zoom: next } });
  };

  function layersAt(stage: Konva.Stage, point: { x: number; y: number }) {
    return [...renderLayers].reverse().filter(layer => {
      const node = boundNodes.current[layer.id];
      if (!node?.isVisible() || locked(layer)) return false;
      const inside = (node: Konva.Node) => {
        const box = node.getClientRect({ relativeTo: stage, skipShadow: true });
        return point.x >= box.x && point.y >= box.y && point.x <= box.x + box.width && point.y <= box.y + box.height;
      };
      return inside(node) && frameAncestors(layer, layersById).every(parent => {
        const clip = boundNodes.current[parent.id];
        return !parent.clipContent || Boolean(clip && inside(clip));
      });
    });
  }

  const onContextMenu = (event: Konva.KonvaEventObject<MouseEvent>) => {
    event.evt.preventDefault();
    let node: Konva.Node | null = event.target;
    let id = "";
    while (node && node !== stageRef.current) {
      const candidate = node.id();
      if (candidate && slide?.layers.some((layer) => layer.id === candidate)) {
        id = candidate;
        break;
      }
      node = node.getParent();
    }
    if (!id) {
      if (slide?.background.kind === "image") {
        setContextMenu({ x: event.evt.clientX, y: event.evt.clientY, ids: [], target: "background" });
      }
      return;
    }
    const hit = layersById.get(id);
    if (hit && !selectedIds.has(id)) {
      const groups = frameAncestors(hit, layersById).filter(isGroup);
      id = groups.find(group => selectedIds.has(group.id))?.id ?? groups.at(-1)?.id ?? id;
    }
    if (!selectedIds.has(id)) selectLayer(id);
    const ids = selectedIds.has(id) ? selectedLayerIds : [id];
    const stage = stageRef.current;
    const art = stage?.container().getBoundingClientRect();
    const point = art && { x: (event.evt.clientX - art.left) / scale, y: (event.evt.clientY - art.top) / scale };
    const overlapping = point && stage ? layersAt(stage, point) : [];
    setContextMenu({ x: event.evt.clientX, y: event.evt.clientY, ids, target: "layer", overlapping: overlapping || [] });
  };

  const zoomToSelection = (ids: string[]) => {
    const stage = stageRef.current;
    if (!stage || !baseScale || !size.w || !size.h || !slide) return;
    const boxes = ids.flatMap(id => {
      const node = boundNodes.current[id];
      return node?.isVisible() ? [node.getClientRect({ relativeTo: stage, skipShadow: true })] : [];
    });
    if (!boxes.length) return;
    const left = Math.min(...boxes.map(box => box.x)), top = Math.min(...boxes.map(box => box.y));
    const right = Math.max(...boxes.map(box => box.x + box.width)), bottom = Math.max(...boxes.map(box => box.y + box.height));
    const next = Math.min(2.5, Math.max(0.4, Math.min(size.w * 0.85 / Math.max(1, right - left),
      size.h * 0.85 / Math.max(1, bottom - top)) / baseScale));
    setPan({ x: (slide.width - left - right) * next * baseScale / 2,
      y: (slide.height - top - bottom) * next * baseScale / 2 });
    useEditorStore.getState().setZoom(next);
  };

  const beginTextFromHint = () => {
    const blankText = slide?.layers.find((layer) => isTextLayer(layer) && layer.visible !== false && !layer.locked && !layer.text.trim());
    if (blankText && isTextLayer(blankText)) {
      selectLayer(blankText.id);
      setEditingId(blankText.id);
      return;
    }
    addText();
    const id = useEditorStore.getState().selectedLayerIds[0];
    if (!id || !slide) return;
    const x = slide.padding;
    const width = slide.width - slide.padding * 2;
    const y = slide.height * 0.42;
    updateLayer(id, { text: "", x, y, width, align: "center", fontSize: 56 });
    setEditingId(id);
  };

  const selectCanvasLayer = (hitId: string, shift = false, deep = false) => {
    const byId = new Map(slide?.layers.map(item => [item.id, item]));
    const hit = byId.get(hitId);
    if (!hit || hit.locked) return;
    const parents = frameAncestors(hit, byId).reverse();
    if (parents.some(parent => parent.locked)) return;
    const id = deep || selectedIds.has(hitId) ? hitId : parents.find(parent => selectedIds.has(parent.id))?.id ?? parents[0]?.id ?? hitId;
    if (deep) { if (shift) toggleLayer(id); else selectLayer(id); return; }
    if (shift) {
      toggleLayer(id);
      return;
    }
    const groupId = slide?.layers.find((layer) => layer.id === id)?.groupId;
    const groupedIds = groupId ? slide?.layers.filter((layer) => layer.groupId === groupId).map((layer) => layer.id) : null;
    if (groupedIds && groupedIds.length > 1) selectLayers(groupedIds);
    else selectLayer(id);
  };

  const selectOrFollowPrototypeLink = (id: string, shift = false, deep = false) => {
    const link = slide?.layers.find((layer) => layer.id === id);
    const targetSlideId = link?.prototypeTargetSlideId;
    if (hideUi) {
      if (cleanView && targetSlideId && project.slides.some(page => page.id === targetSlideId)) {
        if (onFollowPrototype) onFollowPrototype(targetSlideId, link.prototypeTransition);
        else selectSlide(targetSlideId);
      }
      return;
    }
    selectCanvasLayer(id, shift, deep);
  };

  function enterChild(id: string) {
    if (!slide || hideUi) return false;
    const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
    const hit = byId.get(id);
    if (!hit) return false;
    const path = [...frameAncestors(hit, byId).reverse(), hit];
    const index = path.findIndex(item => useEditorStore.getState().selectedLayerIds.includes(item.id));
    if (index < 0 || index === path.length - 1) return false;
    selectLayer(path[index + 1].id);
    return true;
  }

  const contextImage = contextMenu?.target === "layer"
    ? slide?.layers.find((layer) => layer.id === contextMenu.ids[0] && isImageLayer(layer))
    : undefined;
  const menuActions: CanvasMenuAction[] = !contextMenu ? [] : contextMenu.target === "background" ? [
    { label: "Remove background image", icon: "remove-background", danger: true, onSelect: () => updateSlide({ background: { kind: "solid", color: "#1C1917" } }) },
  ] : [
    { label: "Zoom to selection", icon: "zoom", onSelect: () => zoomToSelection(contextMenu.ids) },
    ...(contextMenu.overlapping && contextMenu.overlapping.length > 1 ? contextMenu.overlapping.map((layer, index) => ({
      previewId: layer.id, detail: [...frameAncestors(layer, layersById)].reverse().map(parent => parent.name || "Frame").concat(layer.parentId ? [] : ["Page"]).join(" › ") + " · " + (index + 1) + " of " + contextMenu.overlapping!.length,
      label: `Select ${layer.name || layer.type}`, icon: "select" as const, onSelect: () => selectLayer(layer.id),
    })) : []),
    ...(groupableLayers(slide?.layers ?? [], contextMenu.ids).length ? [{
      label: "Group selection", icon: "group" as const, onSelect: () => useEditorStore.getState().groupLayers(contextMenu.ids),
    }] : []),
    ...(maskCandidate(slide?.layers ?? [], contextMenu.ids) ? [{
      label: "Use bottom shape as mask", icon: "group" as const, onSelect: () => useEditorStore.getState().maskLayers(contextMenu.ids),
    }] : []),
    ...(slide?.layers.some(layer => contextMenu.ids.includes(layer.id) && (isGroup(layer) || layer.groupId)) ? [{
      label: "Ungroup", icon: "ungroup" as const, onSelect: () => useEditorStore.getState().ungroupLayers(contextMenu.ids),
    }] : []),
    { label: "Duplicate", icon: "copy", onSelect: () => duplicateLayer(contextMenu.ids) },
    { label: "Bring to Front", icon: "front", onSelect: () => moveLayers(contextMenu.ids, "top") },
    { label: "Send to Back", icon: "back", onSelect: () => moveLayers(contextMenu.ids, "bottom") },
    ...(contextImage ? [{ label: "Set as page background", icon: "image" as const, onSelect: () => setImageAsBackground(contextImage.id) }] : []),
    ...(contextImage && slide && isImageLayer(contextImage) && !locked(contextImage) && !contextImage.videoAssetId ? [{
      label: "Replace image in place", icon: "image" as const, onSelect: () => {
        replaceTarget.current = { pageId: slide.id, id: contextImage.id };
        setReplaceError("");
        replaceImageInput.current?.click();
      },
    }] : []),
    { label: "Delete", icon: "delete", danger: true, onSelect: () => deleteLayer(contextMenu.ids) },
  ];

  function previewLayer(id?: string) {
    const stage = stageRef.current;
    setHoverBounds(id && stage ? boundNodes.current[id]?.getClientRect({ relativeTo: stage, skipShadow: true }) : undefined);
  }

  const setCanvasCursor = (cursor: string) => {
    if (canPan) return;
    const container = stageRef.current?.container();
    if (container) container.style.cursor = cursor;
  };

  const getLayerCursor = (layer: CanvasLayer) => {
    if (locked(layer)) return "not-allowed";
    if (cleanView && layer.prototypeTargetSlideId) return "pointer";
    if (isTextLayer(layer)) return "text";
    return "move";
  };

  if (!slide) return <div ref={wrapRef} className="h-full w-full" />;

  const bg = slide.background;
  const safeBounds = safeGuideBounds(safeGuidePreset, slide.width, slide.height);
  const wmBox = watermarkBox(slide.width, slide.height, slide.watermark.size, slide.watermark.position, customWatermark ? 4 : undefined);
  const watermarkAlign = slide.watermark.position === "bc" ? "center" : slide.watermark.position.endsWith("r") ? "right" : "left";

  const patternSource = (id: string) => {
    const layer = layersById.get(id);
    if (!layer || !isShapeLayer(layer) || layer.visible === false) return;
    return shapePatternSource(layer, paintsFor(layer, "fills"), paintsFor(layer, "strokes"), paintMedia);
  };

  const selectedShape = selectedLayers.length === 1 && isShapeLayer(selectedLayers[0]) ? selectedLayers[0] : undefined;
  const gradients = selectedShape ? (["fills", "strokes"] as const).flatMap(slot =>
    paintsFor(selectedShape, slot).filter(paint => paint.kind === "gradient" && paint.gradient && paint.visible).map(paint => ({ paint, slot }))
  ) : [];
  const activeGradient = (paintFocus?.layerId === selectedShape?.id
    ? gradients.find(item => item.slot === paintFocus?.slot && item.paint.id === paintFocus?.paintId) : undefined) ?? gradients[0];
  const renderArtwork = (layer: CanvasLayer) => {
    const blend = layer.isolated || layer.effects?.some(effect => effect.visible && !effect.legacy) ? undefined : layer.blendMode;
    const typography = layer.type === "text" && styled(layer) ? { layer, layout: layoutText(layer) } : undefined;
    const height = "height" in layer ? layer.height : typography?.layout.height ?? layer.fontSize * layer.lineHeight;
    const centered = isShapeLayer(layer) && layer.shape === "ellipse";
    const area = { x: centered ? -layer.width / 2 : 0, y: centered ? -height / 2 : 0, width: layer.width, height };
    const fills = paintsFor(layer, "fills"), strokes = paintsFor(layer, "strokes");
    const topStroke = strokes.findLast(paint => paint.visible);
    const strokeColor = topStroke ? withAlpha(topStroke.color, topStroke.opacity) : undefined;
    const strokeWidth = layer.strokeWidth ?? (strokes.length ? 1 : 0);
    const vector = isShapeLayer(layer) && layer.strokeStyle
      ? { layer, preview: !hideUi && brushPreview?.layerId === layer.id ? brushPreview.brush : undefined }
      : undefined;
    const sceneFunc = layer.fills || layer.strokes || vector || typography ? paintScene(fills, strokes, area, paintMedia, patternSource, vector, typography) : undefined;

    const path = isShapeLayer(layer) ? vectorPath(layer) : undefined;
    const ShapeNode = path ? Path : Rect;
    if (isShapeLayer(layer)) return (
      <Fragment key={layer.id}>
        {(sceneFunc ? [] : layer.additionalFills ?? []).filter((paint) => paint.visible).map((paint) => (
      layer.shape === "ellipse" ? (
        <Ellipse
          key={`${layer.id}-fill-${paint.id}`}
          x={layer.x + layer.width / 2}
          y={layer.y + layer.height / 2}
          radiusX={Math.abs(layer.width) / 2}
          radiusY={Math.abs(layer.height) / 2}
          scaleX={layer.flipX ? -1 : 1}
          scaleY={layer.flipY ? -1 : 1}
          rotation={layer.rotation}
          fill={withAlpha(paint.color, paint.opacity)}
          opacity={layer.opacity ?? 1}
          globalCompositeOperation={blend ?? "source-over"}
          listening={false}
        />
      ) : (
        <ShapeNode data={path ?? ""} key={`${layer.id}-fill-${paint.id}`} x={layer.x + (layer.flipX ? layer.width : 0)} y={layer.y + (layer.flipY ? layer.height : 0)} scaleX={layer.flipX ? -1 : 1} scaleY={layer.flipY ? -1 : 1} width={layer.width} height={layer.height} rotation={layer.rotation} fill={withAlpha(paint.color, paint.opacity)} cornerRadius={layer.cornerRadius} opacity={layer.opacity ?? 1} globalCompositeOperation={blend ?? "source-over"} listening={false} />
      )
        ))}
        {layer.shape === "ellipse" ? (
      <Ellipse
        key={layer.id}
        id={layer.id}
        x={layer.x + layer.width / 2}
        y={layer.y + layer.height / 2}
        radiusX={Math.abs(layer.width) / 2}
        radiusY={Math.abs(layer.height) / 2}
        scaleX={layer.flipX ? -1 : 1}
        scaleY={layer.flipY ? -1 : 1}
        rotation={layer.rotation}
        fill={sceneFunc ? "transparent" : withAlpha(layer.fill, layer.fillVisible === false ? 0 : layer.fillOpacity ?? 1)}
        opacity={layer.opacity ?? 1}
        globalCompositeOperation={blend ?? "source-over"}
        stroke={strokeColor}
        sceneFunc={sceneFunc}
        perfectDrawEnabled={!vector}
        strokeWidth={strokeWidth}
        shadowColor={layer.shadowColor ?? "#000000"}
        shadowBlur={layer.shadow ?? 0}
        shadowOpacity={hasShadow(layer) ? layer.shadowOpacity ?? 0.32 : 0}
        shadowOffsetX={layer.shadowOffsetX ?? 0}
        shadowOffsetY={layer.shadowOffsetY ?? (layer.shadow ? layer.shadow * 0.35 : 0)}
        draggable={!hideUi && !locked(layer) && (!slide.autoLayout || !!layer.autoSizing?.absolute)}
        onClick={(event) => {
          event.cancelBubble = true;
          selectOrFollowPrototypeLink(layer.id, event.evt.shiftKey, event.evt.ctrlKey || event.evt.metaKey);
          setEditingId(null);
        }}
        onDblClick={() => enterChild(layer.id)}
        onDblTap={() => enterChild(layer.id)}
        onTap={() => {
          selectOrFollowPrototypeLink(layer.id);
          setEditingId(null);
        }}
        onDragStart={() => onLayerDragStart(layer.id)}
        onDragMove={(event) => onLayerDragMove(event.target, layer.id)}
        onDragEnd={() => onLayerDragEnd()}
        onMouseEnter={() => setCanvasCursor(getLayerCursor(layer))}
        onMouseLeave={() => setCanvasCursor("default")}
        ref={(node: Konva.Node | null) => {
          boundNodes.current[layer.id] = node;
          if (selectedIds.has(layer.id) && node) selectedNode.current = node;
        }}
      />
    ) : (
      <ShapeNode data={path ?? ""} lineCap="round" lineJoin="round" hitStrokeWidth={Math.max(10, layer.strokeWidth ?? 0)}
        key={layer.id}
        id={layer.id}
        x={layer.x + (layer.flipX ? layer.width : 0)}
        y={layer.y + (layer.flipY ? layer.height : 0)}
        scaleX={layer.flipX ? -1 : 1}
        scaleY={layer.flipY ? -1 : 1}
        width={layer.width}
        height={layer.height}
        rotation={layer.rotation}
        fill={sceneFunc ? "transparent" : withAlpha(layer.fill, layer.fillVisible === false ? 0 : layer.fillOpacity ?? 1)}
        cornerRadius={layer.cornerRadius}
        opacity={layer.opacity ?? 1}
        globalCompositeOperation={blend ?? "source-over"}
        stroke={strokeColor}
        sceneFunc={sceneFunc}
        perfectDrawEnabled={!vector}
        strokeWidth={strokeWidth}
        shadowColor={layer.shadowColor ?? "#000000"}
        shadowBlur={layer.shadow ?? 0}
        shadowOpacity={hasShadow(layer) ? layer.shadowOpacity ?? 0.32 : 0}
        shadowOffsetX={layer.shadowOffsetX ?? 0}
        shadowOffsetY={layer.shadowOffsetY ?? (layer.shadow ? layer.shadow * 0.35 : 0)}
        draggable={!hideUi && !locked(layer) && (!slide.autoLayout || !!layer.autoSizing?.absolute)}
        onClick={(event) => {
          event.cancelBubble = true;
          selectOrFollowPrototypeLink(layer.id, event.evt.shiftKey, event.evt.ctrlKey || event.evt.metaKey);
          setEditingId(null);
        }}
        onDblClick={() => enterChild(layer.id)}
        onDblTap={() => enterChild(layer.id)}
        onTap={() => {
          selectOrFollowPrototypeLink(layer.id);
          setEditingId(null);
        }}
        onDragStart={() => onLayerDragStart(layer.id)}
        onDragMove={(event) => onLayerDragMove(event.target, layer.id)}
        onDragEnd={() => onLayerDragEnd()}
        onMouseEnter={() => setCanvasCursor(getLayerCursor(layer))}
        onMouseLeave={() => setCanvasCursor("default")}
        ref={(node: Konva.Node | null) => {
          boundNodes.current[layer.id] = node;
          if (selectedIds.has(layer.id) && node) selectedNode.current = node;
        }}
      />
        )}
      </Fragment>
    );
    if (isImageLayer(layer)) return (
      <Fragment key={layer.id}>
    <SlottedImage
      key={layer.id}
      layer={layer}
      decoded={snapshot?.media.get(layer.assetId)}
      url={snapshot ? undefined : assets[layer.assetId]?.url}
      videoUrl={cleanView && !exporting && layer.videoAssetId ? assets[layer.videoAssetId]?.url : undefined}
      hideUi={hideUi}
      blend={blend}
      selected={selectedIds.has(layer.id)}
      scale={scale}
      onSelect={(event) => {
        selectOrFollowPrototypeLink(layer.id, event?.evt?.shiftKey, event?.evt?.ctrlKey || event?.evt?.metaKey);
        setEditingId(null);
      }}
      onCrop={(crop) => updateLayer(layer.id, { crop })}
      onUseAsBackground={() => { if (!hideUi && !locked(layer) && !enterChild(layer.id)) setImageAsBackground(layer.id); }}
      bindNode={(node) => {
        boundNodes.current[layer.id] = node;
      }}
      draggable={!hideUi && !locked(layer) && (!slide.autoLayout || !!layer.autoSizing?.absolute)}
      onDragStart={() => onLayerDragStart(layer.id)}
      onDragMove={(node) => onLayerDragMove(node, layer.id)}
      onDragEnd={() => onLayerDragEnd()}
      onMouseEnter={() => setCanvasCursor(getLayerCursor(layer))}
      onMouseLeave={() => setCanvasCursor("default")}
    />
        {topStroke && strokeWidth > 0 && (
    <Rect key={`${layer.id}-stroke`} x={layer.x + (layer.flipX ? layer.width : 0)} y={layer.y + (layer.flipY ? layer.height : 0)} scaleX={layer.flipX ? -1 : 1} scaleY={layer.flipY ? -1 : 1} width={layer.width} height={layer.height} rotation={layer.rotation} cornerRadius={layer.cornerRadius} fillEnabled={false} stroke={strokeColor} strokeWidth={strokeWidth} sceneFunc={layer.strokes ? paintScene([], strokes, area, paintMedia, patternSource) : undefined} listening={false} />
        )}
      </Fragment>
    );
    return editingId === layer.id ? null : (
      <Group key={layer.id + (loadedProjectFonts.includes(layer.fontFamily) ? "-loaded-font" : "")} globalCompositeOperation={blend ?? "source-over"}>
      {(sceneFunc ? [] : layer.additionalFills ?? []).filter((paint) => paint.visible).map((paint) => (
        <Text key={`${layer.id}-fill-${paint.id}`} x={layer.x + (layer.flipX ? layer.width : 0)} y={layer.y + (layer.flipY ? height : 0)} scaleX={layer.flipX ? -1 : 1} scaleY={layer.flipY ? -1 : 1} width={layer.width} text={layer.uppercase ? layer.text.toUpperCase() : layer.text} fontFamily={layer.fontFamily} fontSize={layer.fontSize} fontStyle={`${layer.italic ? "italic " : ""}${layer.fontWeight}`} lineHeight={layer.lineHeight} letterSpacing={layer.letterSpacing} align={layer.align} fill={withAlpha(paint.color, paint.opacity)} opacity={layer.opacity} listening={false} />
      ))}
      <Text
        id={layer.id}
        x={layer.x + (layer.flipX ? layer.width : 0)}
        y={layer.y + (layer.flipY ? height : 0)}
        scaleX={layer.flipX ? -1 : 1}
        scaleY={layer.flipY ? -1 : 1}
        width={layer.width}
        height={typography?.layout.height}
        text={layer.uppercase ? layer.text.toUpperCase() : layer.text}
        fontFamily={layer.fontFamily}
        fontSize={layer.fontSize}
        fontStyle={`${layer.italic ? "italic " : ""}${layer.fontWeight}`}
        lineHeight={layer.lineHeight}
        letterSpacing={layer.letterSpacing}
        align={layer.align}
        fill={withAlpha(layer.color, layer.fillVisible === false ? 0 : layer.fillOpacity ?? 1)}
        stroke={strokeColor}
        sceneFunc={sceneFunc}
        strokeWidth={strokeWidth}
        opacity={layer.opacity}
        shadowColor={layer.shadowColor ?? "#000000"}
        shadowBlur={layer.shadow ?? 0}
        shadowOpacity={hasShadow(layer) ? layer.shadowOpacity ?? 0.32 : 0}
        shadowOffsetX={layer.shadowOffsetX ?? 0}
        shadowOffsetY={layer.shadowOffsetY ?? (layer.shadow ? layer.shadow * 0.35 : 0)}
        rotation={layer.rotation}
      draggable={!hideUi && !locked(layer) && (!slide.autoLayout || !!layer.autoSizing?.absolute)}
        ref={(node: Konva.Node | null) => {
          boundNodes.current[layer.id] = node;
          if (selectedIds.has(layer.id) && node) selectedNode.current = node;
        }}
        onClick={(event) => {
          event.cancelBubble = true;
          selectOrFollowPrototypeLink(layer.id, event.evt.shiftKey, event.evt.ctrlKey || event.evt.metaKey);
          setEditingId(null);
        }}
        onTap={() => {
          selectOrFollowPrototypeLink(layer.id);
          setEditingId(null);
        }}
        onDblClick={() => { if (!enterChild(layer.id) && !hideUi && !locked(layer)) setEditingId(layer.id); }}
        onDblTap={() => { if (!enterChild(layer.id) && !hideUi && !locked(layer)) setEditingId(layer.id); }}
        onDragStart={() => onLayerDragStart(layer.id)}
        onDragMove={(event) => onLayerDragMove(event.target, layer.id)}
        onDragEnd={() => onLayerDragEnd()}
        onMouseEnter={() => setCanvasCursor(getLayerCursor(layer))}
        onMouseLeave={() => setCanvasCursor("default")}
      />
      </Group>
    );
  };

  const renderTree = () => {
    const children = new Map<string | undefined, CanvasLayer[]>();
    for (const layer of renderLayers) {
      if (layer.visible === false) continue;
      const parent = layer.parentId && layersById.has(layer.parentId) ? layer.parentId : undefined;
      const siblings = children.get(parent);
      if (siblings) siblings.push(layer);
      else children.set(parent, [layer]);
    }
    const visited = new Set<string>();
    function render(layer: CanvasLayer): ReactNode {
      if (visited.has(layer.id)) return null;
      visited.add(layer.id);
      const frame = isFrame(layer) ? layer : undefined;
      const effects = frame?.isMask ? [] : layer.effects ?? [];
      const filtered = effects.some(effect => effect.visible && !effect.legacy);
      const clips = frameAncestors(layer, layersById).filter(parent => parent.clipContent);
      const clip = (content: ReactNode) => clips.reduceRight<ReactNode>((child, parent) =>
        <Group key={layer.id} name="artwork-clip" clipFunc={() => [frameClipPath(parent)]}>{child}</Group>, content);
      const artwork = <Group key={layer.id} name="artwork-layer" exportLayerId={layer.id}
        ref={frame ? undefined : node => bindEffectGroup(node, { effects, blend: layer.blendMode })}>
        {renderArtwork(frame?.isMask ? { ...frame, fillVisible: false, strokeVisible: false, fills: [], strokes: [],
          additionalFills: [], shadow: 0, shadowEnabled: false } : layer)}
      </Group>;
      if (!frame) return clip(artwork);
      return clip(<Group key={layer.id} name="frame-stack" frameOwner={layer.id}
        isolated={Boolean(frame.isolated && !filtered)}
        globalCompositeOperation={frame.isolated && !filtered ? frame.blendMode : undefined}
        ref={node => bindEffectGroup(node, { effects, blend: frame.blendMode, frame })}>
        {artwork}
        {(children.get(layer.id) ?? []).map(render)}
      </Group>);
    }
    return [...(children.get(undefined) ?? []).map(render), ...renderLayers.filter(layer => layer.visible !== false && !visited.has(layer.id)).map(render)];
  };

  const logoCanvas = snapshot?.logo ?? liveLogo;
  const canvas = (
        <Stage
          name={slide.id}
          ref={snapshot?.ref ?? stageRef}
          width={stageW}
          height={stageH}
          x={presentationCrop ? (stageW - slide.width * scale) / 2 : 0}
          y={presentationCrop ? (stageH - slide.height * scale) / 2 : 0}
          scaleX={scale}
          scaleY={scale}
          onPointerDown={(event) => {
            if (!hideUi && !canPan && event.evt.button === 0 && (event.target === event.target.getStage() || event.target.findAncestor(".page-background", true))) {
              selectLayer(null);
              setEditingId(null);
            }
          }}
          onWheel={onWheel}
          onContextMenu={onContextMenu}
        >
          <Layer>
            {slide.backgroundVisible !== false && hasShadow(slide) && <Rect x={0} y={0} width={slide.width} height={slide.height} cornerRadius={slide.cornerRadius} fill={bg.kind === "solid" ? bg.color : bg.kind === "gradient" ? bg.from : "#27272a"} shadowColor={slide.shadowColor ?? "#000000"} shadowBlur={slide.shadow} shadowOpacity={slide.shadowOpacity ?? 0.32} shadowOffsetX={slide.shadowOffsetX ?? 0} shadowOffsetY={slide.shadowOffsetY ?? (slide.shadow ?? 0) * 0.35} listening={false} />}
            <Group id="bg-layers" clipX={slide.clipContent === false ? undefined : 0} clipY={slide.clipContent === false ? undefined : 0} clipWidth={slide.clipContent === false ? undefined : slide.width} clipHeight={slide.clipContent === false ? undefined : slide.height}>
              <Group name="page-background" visible={slide.backgroundVisible !== false}>
              {bg.kind === "solid" && (
                <Rect
                  width={slide.width}
                  height={slide.height}
                  fill={withAlpha(bg.color, bg.opacity ?? 1)}
                  cornerRadius={slide.cornerRadius}
                />
              )}
              {bg.kind === "gradient" && (
                <Rect
                  width={slide.width}
                  height={slide.height}
                  cornerRadius={slide.cornerRadius}
                  fillLinearGradientStartPoint={{
                    x: 0,
                    y: 0,
                  }}
                  fillLinearGradientEndPoint={{
                    x: Math.cos((gradientStops(slide)!.angle * Math.PI) / 180) * slide.width,
                    y: Math.sin((gradientStops(slide)!.angle * Math.PI) / 180) * slide.height,
                  }}
                  fillLinearGradientColorStops={[0, gradientStops(slide)!.from, 1, gradientStops(slide)!.to]}
                />
              )}
              {bg.kind === "image" && (
                <BackgroundImage slide={slide} decoded={snapshot?.media.get(bg.assetId)} url={snapshot ? undefined : assets[bg.assetId]?.url} scale={scale} onCrop={(crop) => updateSlide({ background: { ...bg, crop } })} />
              )}
              </Group>


              {!hideUi && !editingId && !slide.layers.some((layer) => isTextLayer(layer) && layer.visible !== false && layer.text.trim()) && (
                <Text
                  x={slide.padding}
                  y={slide.height * 0.42}
                  width={slide.width - slide.padding * 2}
                  name="editor-overlay"
                  text="Click to add your text"
                  fontFamily={project.brand.defaultFont}
                  fontSize={36}
                  fontStyle="500"
                  align="center"
                  fill={getTextHintColor(slide)}
                  opacity={isTextHintHovered ? 0.88 : 0.42}
                  listening
                  onMouseEnter={(event) => { setIsTextHintHovered(true); event.target.getStage()?.container().style.setProperty("cursor", "text"); }}
                  onMouseLeave={(event) => { setIsTextHintHovered(false); event.target.getStage()?.container().style.setProperty("cursor", "default"); }}
                  onClick={beginTextFromHint}
                  onTap={beginTextFromHint}
                />
              )}
              {renderTree()}
            </Group>
            {slide.watermark.enabled && customWatermark && (
              <Group x={wmBox.x} y={wmBox.y} opacity={slide.watermark.opacity} listening={false} name="creator-watermark">
                {[{ text: brandName, size: 0.105, bold: true }, { text: socialHandle, size: 0.073, bold: false }]
                  .filter(line => line.text).map((line, index) => (
                    <Text key={line.bold ? "brand" : "handle"} text={line.text} width={wmBox.w}
                      y={index * wmBox.w * 0.135} align={watermarkAlign} wrap="none" ellipsis
                      fontFamily="Inter" fontSize={Math.min(wmBox.w * line.size, wmBox.w / ((line.text?.length ?? 1) * 0.65))}
                      fontStyle={line.bold ? "bold" : "normal"} fill={resolvedTone === "light" ? "#ffffff" : "#111111"} />
                  ))}
              </Group>
            )}
            {slide.watermark.enabled && !customWatermark && logoCanvas && (
              <KonvaImage
                image={logoCanvas}
                x={wmBox.x}
                y={wmBox.y}
                width={wmBox.w}
                height={wmBox.h}
                opacity={slide.watermark.opacity}
                listening={false}
              />
            )}
            {paintsFor(slide, "strokes").some(paint => paint.visible) && (slide.strokeWidth ?? 1) > 0 && (() => {
              const width = slide.strokeWidth ?? 1;
              const area = { x: 0, y: 0, width: Math.max(1, slide.width - width), height: Math.max(1, slide.height - width) };
              return <Rect x={width / 2} y={width / 2} width={area.width} height={area.height}
                cornerRadius={slide.cornerRadius} fillEnabled={false} stroke={slide.stroke ?? "#000000"} strokeWidth={width}
                sceneFunc={paintScene([], paintsFor(slide, "strokes"), area, paintMedia, patternSource)} listening={false} />;
            })()}
            {!hideUi && selectedLayers.length === 1 && isShapeLayer(selectedLayers[0]) && activeGradient && (
              <GradientHandles layer={selectedLayers[0]} scale={scale} paint={activeGradient.paint} slot={activeGradient.slot} />
            )}
            {!hideUi && guides.x != null && (
              <Line name="editor-overlay" points={[guides.x, 0, guides.x, slide.height]} stroke="#6ea8fe" strokeWidth={1 / scale} dash={[6, 4]} />
            )}
            {!hideUi && guides.y != null && (
              <Line points={[0, guides.y, slide.width, guides.y]} stroke="#6ea8fe" strokeWidth={1 / scale} dash={[6, 4]} />
            )}
            {!hideUi && [slide, ...renderLayers.filter(isFrame).filter(frame => frame.visible !== false)].flatMap(target => (target.layoutGuides ?? []).map(guide => ({target, guide}))).filter(({ guide }) => guide.visible).map(({ target, guide }) => {
              const elements = [] as ReactNode[];
              const color = guide.color;
              if (guide.type === "grid") {
                const step = Math.max(1, guide.size);
                for (let x = 0; x <= target.width && x / step <= 200; x += step) elements.push(<Line key={`x-${x}`} points={[x, 0, x, target.height]} stroke={color} opacity={guide.opacity} strokeWidth={1 / scale} />);
                for (let y = 0; y <= target.height && y / step <= 200; y += step) elements.push(<Line key={`y-${y}`} points={[0, y, target.width, y]} stroke={color} opacity={guide.opacity} strokeWidth={1 / scale} />);
              } else {
                const horizontal = guide.type === "columns";
                const extent = horizontal ? target.width : target.height;
                const count = Math.max(1, Math.min(100, Math.round(guide.count)));
                const totalGutter = guide.gutter * (count - 1);
                const track = Math.max(0, (extent - guide.margin * 2 - totalGutter) / count);
                for (let index = 0; index < count; index += 1) {
                  const start = guide.margin + index * (track + guide.gutter);
                  elements.push(<Rect key={index} x={horizontal ? start : 0} y={horizontal ? 0 : start}
                    width={horizontal ? track : target.width} height={horizontal ? target.height : track}
                    fill={color} opacity={guide.opacity} />);
                }
              }
              return <Group key={target.id + guide.id} name="layout-guide" listening={false} {...("x" in target ? { x: target.x + (target.flipX ? target.width : 0), y: target.y + (target.flipY ? target.height : 0), rotation: target.rotation, scaleX: target.flipX ? -1 : 1, scaleY: target.flipY ? -1 : 1 } : {})}>{elements}</Group>;
            })}
            {!hideUi && showSafeGuides && (
              <Group name="editor-overlay" listening={false}>
                <Rect x={safeBounds.x} y={safeBounds.y} width={safeBounds.width} height={safeBounds.height} stroke="#34d399" strokeWidth={2 / scale} dash={[12 / scale, 8 / scale]} />
                <Text x={safeBounds.x} y={safeBounds.y - 30 / scale} text={safeBounds.label.toUpperCase()} fontSize={18 / scale} fontFamily="Inter" fill="#34d399" />
              </Group>
            )}
            {!hideUi && selectedLayers.length === 1 && isShapeLayer(selectedLayers[0]) && selectedLayers[0].visible !== false && (
              <VectorSelection layer={selectedLayers[0]} scale={scale} />
            )}
            {!hideUi && (
              <Transformer
                ref={trRef}
                borderStroke="#0c8ce9"
                anchorStroke="#0c8ce9"
                anchorFill="#ffffff"
                anchorSize={8}
                anchorCornerRadius={1}
                anchorStrokeWidth={1.5}
                rotateEnabled
                onTransformEnd={onTransformerEnd}
                enabledAnchors={["middle-left", "middle-right", "top-left", "top-right", "bottom-left", "bottom-right"]}
                boundBoxFunc={(oldBox, newBox) => (newBox.width < 20 ? oldBox : newBox)}
              />
            )}
            {!hideUi && selectedShape?.autoLayout && selectedShape.visible !== false && !locked(selectedShape) &&
              <LayoutHandles frame={selectedShape} layers={slide.layers} scale={scale}/>}
          </Layer>
        </Stage>
  );
  if (snapshot) return canvas;

  return (
    <div
      ref={wrapRef}
      aria-label="Canvas workspace"
      aria-keyshortcuts="[ ] 2 Shift+F10"
      onKeyDown={event => {
        if (event.target !== event.currentTarget || presenting || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "[" || event.key === "]") {
          const choices = [...renderLayers].reverse().filter(layer => layer.visible !== false && !locked(layer));
          if (!choices.length) return;
          const index = choices.findIndex(layer => layer.id === selectedLayerIds[0]);
          const next = index < 0 ? (event.key === "]" ? 0 : choices.length - 1)
            : (index + (event.key === "]" ? 1 : choices.length - 1)) % choices.length;
          event.preventDefault();
          selectLayer(choices[next].id);
        }
        if (event.key === "2" && selectedLayerIds.length) {
          event.preventDefault();
          zoomToSelection(selectedLayerIds);
        }
        if ((event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) && selectedLayerIds.length) {
          event.preventDefault();
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          setContextMenu({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, ids: selectedLayerIds, target: "layer" });
        }
      }}
      onPointerDown={event => {
        if (event.target === event.currentTarget && event.button === 0 && !canPan && !hideUi) {
          selectLayer(null); setEditingId(null);
        }
      }}
      tabIndex={0}
      className={`relative h-full w-full ${presenting ? "overflow-auto [scrollbar-width:none]" : "overflow-hidden"} transition-colors ${
        canPan && !hideUi ? "touch-none select-none cursor-grab active:cursor-grabbing" : ""
      } ${
        isDragOver ? "ring-2 ring-inset ring-sky-500 bg-sky-500/5" : ""
      }`}
      onPointerDownCapture={(e) => {
        if (canPan && !hideUi && e.button === 0 && e.isPrimary) {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          isDraggingPan.current = true;
          panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
          return;
        }
        if (hideUi || canPan || activeTool !== "move" || e.button !== 0 || !e.isPrimary || e.pointerType === "touch") return;
        if ((e.target as HTMLElement).closest("button,input,textarea,[contenteditable=true]")) return;
        const stage = stageRef.current;
        const art = stage?.container().getBoundingClientRect();
        if (e.altKey && stage && art) {
          const choices = layersAt(stage, { x: (e.clientX - art.left) / scale, y: (e.clientY - art.top) / scale });
          if (choices.length) {
            e.preventDefault();
            e.stopPropagation();
            const index = choices.findIndex(layer => selectedIds.has(layer.id));
            selectCanvasLayer(choices[(index + 1) % choices.length].id, e.shiftKey, true);
            wrapRef.current?.focus();
            return;
          }
        }
        const hit = art && stage?.getIntersection({ x: e.clientX - art.left, y: e.clientY - art.top });
        if (hit && !hit.findAncestor(".page-background", true)) return;
        const rect = e.currentTarget.getBoundingClientRect();
        marqueeStart.current = { id: e.pointerId, x: e.clientX - rect.left, y: e.clientY - rect.top, moving: false,
          selection: e.shiftKey ? useEditorStore.getState().selectedLayerIds : [] };
      }}
      onPointerMove={(e) => {
        if (e.altKey && !e.buttons && !hideUi && activeTool === "move" && selectedLayerIds.length === 1) {
          const stage = stageRef.current;
          const origin = stage?.container().getBoundingClientRect();
          const workspace = e.currentTarget.getBoundingClientRect();
          const source = boundNodes.current[selectedLayerIds[0]];
          const hit = stage && origin && stage.getIntersection({ x: e.clientX - origin.left, y: e.clientY - origin.top });
          const target = hit?.findAncestor((node: Konva.Node) => layersById.has(node.id()), true);
          if (stage && origin && source && target && source !== target) {
            const a = source.getClientRect({ relativeTo: stage, skipShadow: true });
            const b = target.getClientRect({ relativeTo: stage, skipShadow: true });
            const horizontal = b.x >= a.x + a.width ? [a.x + a.width, b.x] : [b.x + b.width, a.x];
            const vertical = b.y >= a.y + a.height ? [a.y + a.height, b.y] : [b.y + b.height, a.y];
            const left = origin.left - workspace.left, top = origin.top - workspace.top;
            setSpacing([
              ...(horizontal[1] > horizontal[0] ? [{ x: left + horizontal[0] * scale,
                y: top + (b.y + b.height / 2) * scale, horizontal: true,
                distance: horizontal[1] - horizontal[0], length: (horizontal[1] - horizontal[0]) * scale }] : []),
              ...(vertical[1] > vertical[0] ? [{ x: left + (b.x + b.width / 2) * scale,
                y: top + vertical[0] * scale, horizontal: false,
                distance: vertical[1] - vertical[0], length: (vertical[1] - vertical[0]) * scale }] : []),
            ]);
          } else if (spacing.length) setSpacing([]);
        } else if (!e.buttons && spacing.length) setSpacing([]);
        if (isDraggingPan.current && e.currentTarget.hasPointerCapture(e.pointerId)) {
          setPan({
            x: e.clientX - panStart.current.x,
            y: e.clientY - panStart.current.y,
          });
        }
        const start = marqueeStart.current;
        if (!start || start.id !== e.pointerId) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left, y = e.clientY - rect.top;
        if (!start.moving) {
          if (Math.hypot(x - start.x, y - start.y) < 5) return;
          start.moving = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        setMarquee({ x: Math.min(x, start.x), y: Math.min(y, start.y), width: Math.abs(x - start.x), height: Math.abs(y - start.y) });
      }}
      onPointerUp={event => {
        const start = marqueeStart.current;
        marqueeStart.current = undefined;
        setMarquee(undefined);
        const stage = stageRef.current;
        if (!start?.moving || !stage || !scale || !slide) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const art = stage.container().getBoundingClientRect();
        const endX = event.clientX - rect.left, endY = event.clientY - rect.top;
        const left = (rect.left + Math.min(start.x, endX) - art.left) / scale;
        const top = (rect.top + Math.min(start.y, endY) - art.top) / scale;
        const right = left + Math.abs(endX - start.x) / scale;
        const bottom = top + Math.abs(endY - start.y) / scale;
        const intersect = endX < start.x;
        const hits = slide.layers.filter(layer => {
          if (layer.visible === false || locked(layer) || frameAncestors(layer, layersById).some(parent => parent.visible === false)) return false;
          const node = boundNodes.current[layer.id];
          if (!node?.isVisible()) return false;
          const box = node.getClientRect({ relativeTo: stage, skipShadow: true });
          return intersect ? box.x < right && box.x + box.width > left && box.y < bottom && box.y + box.height > top
            : box.x >= left && box.x + box.width <= right && box.y >= top && box.y + box.height <= bottom;
        }).map(layer => frameAncestors(layer, layersById).filter(isGroup).at(-1)?.id ?? layer.id);
        const selection = new Set([...start.selection, ...hits]);
        selectLayers([...selection].filter(id => {
          const layer = layersById.get(id);
          return !layer || !frameAncestors(layer, layersById).some(parent => selection.has(parent.id));
        }));
      }}
      onPointerLeave={() => {
        if (spacing.length) setSpacing([]);
        if (!marqueeStart.current?.moving) marqueeStart.current = undefined;
      }}
      onLostPointerCapture={() => {
        isDraggingPan.current = false;
        marqueeStart.current = undefined;
        setMarquee(undefined);
      }}
      onPointerCancel={() => { marqueeStart.current = undefined; setMarquee(undefined); }}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (presenting) return;
        setIsDragOver(false);
        const templateId = event.dataTransfer.getData("text/template-id");
        if (templateId) {
          loadTemplate(templateId);
          return;
        }
        const internalAssetId = event.dataTransfer.getData("text/asset-id");
        if (internalAssetId) {
          placeImage(internalAssetId);
          return;
        }
        const files = Array.from(event.dataTransfer.files).filter((file) => file.type.startsWith("image/"));
        for (const file of files) {
          const ingested = await ingestImage(file);
          registerAsset(ingested.id, {
            url: ingested.previewUrl,
            name: file.name,
            width: ingested.width,
            height: ingested.height,
          });
          placeImage(ingested.id);
        }
      }}
    >
      <div
        className="absolute"
        style={{ left: offset.x, top: offset.y, width: stageW, height: stageH }}
      >
        {canvas}
        {presentationGuides && (() => {
          const safe = safeGuideBounds(presentationGuides, stageW, stageH);
          return <div data-preview-guide aria-label={safe.label} className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute border border-dashed border-white/90 shadow-[0_0_0_300vmax_rgba(6,10,23,0.38)]"
              style={{ left: safe.x, top: safe.y, width: safe.width, height: safe.height }}>
              <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-1 text-[10px] text-white">{safe.label}</span>
            </div>
          </div>;
        })()}
        {!hideUi && !isSpaceDown && isDrawingTool(activeTool) && <DrawingSurface key={slide.id + activeTool} tool={activeTool} style={stroke} scale={scale} />}
        {!hideUi && !isSpaceDown && (activeTool === "frame" || activeTool === "comments") && (
          <div className="absolute inset-0 cursor-crosshair touch-none"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const point = { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
              if (activeTool === "comments") { setOpenPin(null); setCommentPoint(point); setBody(""); return; }
              event.currentTarget.setPointerCapture(event.pointerId);
              setFrameDraw({ start: point, end: point });
            }}
            onPointerMove={(event) => {
              if (!frameDraw) return;
              const rect = event.currentTarget.getBoundingClientRect();
              setFrameDraw({ ...frameDraw, end: { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale } });
            }}
            onPointerCancel={() => setFrameDraw(null)}
            onPointerUp={() => {
              if (!frameDraw) return;
              const { start, end } = frameDraw;
              addFrame(Math.min(start.x, end.x), Math.min(start.y, end.y), Math.abs(end.x - start.x) || 120, Math.abs(end.y - start.y) || 120);
              setFrameDraw(null);
              setActiveTool("move");
            }}>
            {frameDraw && <div className="pointer-events-none absolute border border-sky-500" style={{
              left: Math.min(frameDraw.start.x, frameDraw.end.x) * scale, top: Math.min(frameDraw.start.y, frameDraw.end.y) * scale,
              width: Math.abs(frameDraw.start.x - frameDraw.end.x) * scale, height: Math.abs(frameDraw.start.y - frameDraw.end.y) * scale,
            }} />}
          </div>
        )}
        {!hideUi && !isSpaceDown && activeTool !== "frame" && !isDrawingTool(activeTool) && project.comments?.filter(c => c.slideId === slide.id && !c.resolved && c.x != null && c.y != null).map((c, index) =>
          <div key={c.id} className="absolute" style={{ left: c.x! * scale, top: c.y! * scale }}>
            <button type="button" aria-label={`Comment ${index + 1}: ${c.body}`} aria-expanded={openPin === c.id}
              className="rounded-full bg-sky-600 px-2 text-white" onClick={() => {
                setCommentPoint(null);
                setOpenPin(openPin === c.id ? null : c.id);
              }}>{index + 1}</button>
            {openPin === c.id && <div className="absolute z-10 w-max max-w-48 whitespace-pre-wrap break-words rounded bg-[var(--bg-surface)] p-2 text-xs shadow-lg">{c.body}</div>}
          </div>)}
      </div>
      {!hideUi && activeTool === "comments" && commentPoint && <form className="absolute bottom-4 left-4 flex gap-2 rounded bg-[var(--bg-surface)] p-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!body.trim()) return;
          addComment(body, undefined, commentPoint.x, commentPoint.y);
          setCommentPoint(null);
        }}>
        <input autoFocus aria-label="Comment" placeholder="Write a comment" value={body} onChange={(event) => setBody(event.target.value)} />
        <button disabled={!body.trim()}>Post</button>
        <button type="button" onClick={() => setCommentPoint(null)}>Cancel</button>
      </form>}
      {hoverBounds && <div aria-hidden="true" className="pointer-events-none absolute z-20 border-2 border-sky-400" style={{ left: offset.x + hoverBounds.x * scale, top: offset.y + hoverBounds.y * scale, width: hoverBounds.width * scale, height: hoverBounds.height * scale }} />}
      {contextMenu && <ContextMenu onPreview={previewLayer} x={contextMenu.x} y={contextMenu.y} actions={menuActions} onClose={() => { setContextMenu(null); setHoverBounds(undefined); }} />}
      <input ref={replaceImageInput} type="file" accept="image/*" hidden onChange={async event => {
        const file = event.currentTarget.files?.[0], target = replaceTarget.current;
        event.currentTarget.value = "";
        if (!file || !target) return;
        try {
          await replaceLayerImage(file, target.pageId, target.id);
        } catch {
          setReplaceError("Could not replace the image. Choose a supported image file.");
        }
      }} />
      {replaceError && <div role="alert" className="absolute bottom-3 left-3 rounded bg-[var(--bg-surface)] p-2 text-xs">{replaceError}</div>}
      {!hideUi && !presenting && <>
        <button title="Toggle rulers" aria-pressed={showRulers} className="absolute right-5 top-5 z-30 rounded bg-[var(--bg-surface)] p-1.5 text-xs aria-pressed:text-sky-500"
          onClick={() => setShowRulers(!showRulers)}>Rulers</button>
        {showRulers && scale > 0 && <Rulers key={slide.id} slide={slide} scale={scale} offset={offset}
          save={rulerGuides => updateSlide({ rulerGuides })}/>}
      </>}
      {spacing.map((guide, index) => <div key={index} className="pointer-events-none absolute z-20 bg-pink-500"
        style={{ left: guide.x, top: guide.y, width: guide.horizontal ? guide.length : 1, height: guide.horizontal ? 1 : guide.length }}>
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-pink-700 px-1 text-[10px] text-white">
          {Math.round(guide.distance * 10) / 10} px
        </span>
      </div>)}
      {marquee && <div aria-label="Selection rectangle" className="pointer-events-none absolute z-20 border border-[#0c8ce9] bg-[#0c8ce9]/10"
        style={{ left: marquee.x, top: marquee.y, width: marquee.width, height: marquee.height }} />}
      {editingLayer && (
        <TextEditor
          layer={editingLayer}
          scale={scale}
          offset={offset}
          onChange={(text) => updateLayer(editingLayer.id, { text })}
          onClose={() => setEditingId(null)}
        />
      )}
    </div>
  );
}

function BackgroundImage({ decoded, slide, url, scale, onCrop }: { decoded?: HTMLImageElement; slide: Slide; url?: string; scale: number; onCrop: (crop: { x: number; y: number; zoom: number }) => void }) {
  const liveImage = useHtmlImage(url);
  const image = decoded ?? liveImage;
  const bg = slide.background;
  if (bg.kind !== "image" || !image) {
    return <Rect width={slide.width} height={slide.height} fill="#111" cornerRadius={slide.cornerRadius} />;
  }
  const crop = coverCrop(image.width, image.height, slide.width, slide.height, bg.crop ?? { x: 0.5, y: 0.5, zoom: 1 });
  return (
    <Group>
      <KonvaImage
        image={image}
        width={slide.width}
        height={slide.height}
        crop={crop}
        cornerRadius={slide.cornerRadius}
        onMouseEnter={(event) => event.target.getStage()?.container().style.setProperty("cursor", "grab")}
        onMouseLeave={(event) => event.target.getStage()?.container().style.setProperty("cursor", "default")}
        onMouseDown={(event) => {
          if (event.evt.button !== 0) return;
          event.cancelBubble = true;
          const startX = event.evt.clientX;
          const startY = event.evt.clientY;
          const startCrop = bg.crop ?? { x: 0.5, y: 0.5, zoom: 1 };
          event.target.getStage()?.container().style.setProperty("cursor", "grabbing");
          const move = (moveEvent: MouseEvent) => onCrop(panCrop(startCrop, (moveEvent.clientX - startX) / scale, (moveEvent.clientY - startY) / scale, slide.width, slide.height));
          const up = () => {
            window.removeEventListener("mousemove", move);
            window.removeEventListener("mouseup", up);
            event.target.getStage()?.container().style.setProperty("cursor", "grab");
          };
          window.addEventListener("mousemove", move);
          window.addEventListener("mouseup", up);
        }}
      />
      {bg.dim > 0 && (
        <Rect
          width={slide.width}
          height={slide.height}
          fill={hexToRgba("#000000", bg.dim)}
          cornerRadius={slide.cornerRadius}
          listening={false}
        />
      )}
    </Group>
  );
}

function SlottedImage({
  decoded, videoUrl, layer,
  url,
  hideUi,
  blend,
  selected,
  scale,
  onSelect,
  onCrop,
  onUseAsBackground,
  bindNode,
  draggable,
  onDragStart,
  onDragMove,
  onDragEnd,
  onMouseEnter,
  onMouseLeave,
}: {
  layer: ImageLayer;
  decoded?: HTMLImageElement;
  videoUrl?: string;
  url?: string;
  hideUi: boolean;
  blend?: ImageLayer["blendMode"];
  selected: boolean;
  scale: number;
  onSelect: (event?: Konva.KonvaEventObject<any>) => void;
  onCrop: (crop: ImageLayer["crop"]) => void;
  onUseAsBackground: () => void;
  bindNode: (node: Konva.Node | null) => void;
  draggable?: boolean;
  onDragStart?: () => void;
  onDragMove?: (node: Konva.Node) => void;
  onDragEnd?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const liveImage = useHtmlImage(url);
  const original = decoded ?? liveImage;
  const comparing = useImageComparison(state => state.id === layer.id) && !hideUi;
  const adjustments = comparing ? undefined : layer.adjustments;
  const source = useMemo(() => original && !videoUrl ? adjustedImage(original, adjustments) : original,
    [original, videoUrl, adjustments]);
  const customCrop = !videoUrl && !!(layer.cropAngle || layer.imageMask);
  const {crop:focus, cropAngle, imageMask, width, height} = layer;
  const image = useMemo(() => source && customCrop ? renderCrop(source, {crop:focus,cropAngle,imageMask,width,height}) : source,
    [source, customCrop, focus, cropAngle, imageMask, width, height]);
  const videoNode = useRef<Konva.Image>(null);
  const [playing, setPlaying] = useState<HTMLVideoElement>();
  useEffect(() => {
    if (!videoUrl) return;
    const video = document.createElement("video");
    video.preload = "auto"; video.loop = true; video.muted = true; video.playsInline = true;
    let raf = 0, active = true;
    const redraw = () => { videoNode.current?.getLayer()?.batchDraw(); raf = requestAnimationFrame(redraw); };
    video.onloadeddata = () => {
      if (!active) return;
      setPlaying(video); void video.play().then(() => { if (active) redraw(); }).catch(() => {});
    };
    video.src = videoUrl;
    return () => { active = false; cancelAnimationFrame(raf); video.pause(); video.onloadeddata = null; video.removeAttribute("src"); video.load(); setPlaying(undefined); };
  }, [videoUrl]);
  const currentCrop = layer.crop ?? { x: 0.5, y: 0.5, zoom: 1 };
  const crop = image && !customCrop
    ? coverCrop(image.width, image.height, layer.width, layer.height, currentCrop)
    : undefined;

  return (
    <Group
      id={layer.id}
      x={layer.x + (layer.flipX ? layer.width : 0)}
      y={layer.y + (layer.flipY ? layer.height : 0)}
      scaleX={layer.flipX ? -1 : 1}
      scaleY={layer.flipY ? -1 : 1}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragMove={(event) => onDragMove?.(event.target)}
      onDragEnd={onDragEnd}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      ref={(node) => bindNode(node)}
      clipFunc={(ctx) => {
        const r = Math.min(layer.cornerRadius, layer.width / 2, layer.height / 2);
        roundRect(ctx, 0, 0, layer.width, layer.height, r);
      }}
      shadowColor={layer.shadowColor ?? "#000000"}
      shadowBlur={layer.shadow ?? 0}
      shadowOpacity={hasShadow(layer) ? layer.shadowOpacity ?? 0.32 : 0}
      shadowOffsetX={layer.shadowOffsetX ?? 0}
      shadowOffsetY={layer.shadowOffsetY ?? (layer.shadow ? layer.shadow * 0.35 : 0)}
      globalCompositeOperation={blend ?? "source-over"}
    >
      <Rect
        width={layer.width}
        height={layer.height}
        fill={image ? "transparent" : "#2a2a2e"}
        cornerRadius={layer.cornerRadius}
        stroke={selected && !hideUi ? "#6ea8fe" : undefined}
        strokeWidth={selected && !hideUi ? 2 : 0}
        onClick={onSelect}
        onTap={onSelect}
      />
      {image && (
        <KonvaImage
          ref={videoNode}
          image={videoUrl && playing ? playing : image}
          width={layer.width}
          height={layer.height}
          opacity={layer.opacity}
          crop={crop}
          onClick={onSelect}
          onTap={onSelect}
          onDblClick={onUseAsBackground}
          onDblTap={onUseAsBackground}
          onMouseDown={(event) => {
            if (!layer.slotId || hideUi) return;
            event.cancelBubble = true;
            const startX = event.evt.clientX;
            const startY = event.evt.clientY;
            const startCrop = currentCrop;
            const move = (ev: MouseEvent) => {
              onCrop(panCrop(startCrop, (ev.clientX - startX) / scale, (ev.clientY - startY) / scale, layer.width, layer.height));
            };
            const up = () => {
              window.removeEventListener("mousemove", move);
              window.removeEventListener("mouseup", up);
            };
            window.addEventListener("mousemove", move);
            window.addEventListener("mouseup", up);
          }}
        />
      )}
    </Group>
  );
}

function roundRect(
  ctx: { beginPath: () => void; moveTo: (x: number, y: number) => void; arcTo: (x1: number, y1: number, x2: number, y2: number, r: number) => void; closePath: () => void },
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, r);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function withAlpha(color: string, alpha: number): string {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (!match) return color;
  const [, red, green, blue] = match;
  return `rgba(${parseInt(red, 16)}, ${parseInt(green, 16)}, ${parseInt(blue, 16)}, ${Math.max(0, Math.min(1, alpha))})`;
}


function VectorSelection({ layer, scale }: { layer: ShapeLayer; scale: number }) {
  const overlay = useRef<Konva.Group>(null);
  const badge = useRef<Konva.Group>(null);
  const data = vectorPath(layer);
  useEffect(() => {
    const group = overlay.current;
    const label = badge.current;
    const node = group?.getStage()?.findOne("#" + layer.id);
    if (!node || !group || !label) return;
    const sync = () => {
      group.setAttrs({ x: node.x(), y: node.y(), rotation: node.rotation(), scaleX: node.scaleX(), scaleY: node.scaleY() });
      const bounds = node.getClientRect({ relativeTo: group.getLayer()!, skipShadow: true });
      const stage = group.getStage()!;
      label.position({
        x: Math.max(0, Math.min(stage.width() / scale - label.width() / scale, bounds.x + bounds.width / 2 - label.width() / (2 * scale))),
        y: Math.max(0, Math.min((stage.height() - 19) / scale, bounds.y + bounds.height + 6 / scale)),
      });
    };
    sync();
    node.on("dragmove.vectorSelection transform.vectorSelection", sync);
    return () => { node.off(".vectorSelection"); };
  }, [layer, scale, data]);
  if (!data) return null;
  const dimensions = [layer.width, layer.height].map(value => Number(value.toFixed(2))).join(" × ");
  const width = dimensions.length * 7 + 12;
  return <>
    <Group ref={overlay} listening={false} name="vector-centerline">
      <Path data={data} stroke="white" strokeWidth={3} strokeScaleEnabled={false} />
      <Path data={data} stroke="#1475d1" strokeWidth={1.5} strokeScaleEnabled={false} />
    </Group>
    <Group ref={badge} listening={false} name="vector-dimensions" width={width} scaleX={1 / scale} scaleY={1 / scale}>
      <Rect width={width} height={18} fill="#1267ad" cornerRadius={3} />
      <Text text={dimensions} width={width} height={18} align="center" verticalAlign="middle" fill="white" fontSize={11} />
    </Group>
  </>;
}

function GradientHandles({ layer, paint, slot, scale }: { layer: ShapeLayer; paint: Paint; slot: PaintSlot; scale: number }) {
  const gradient = paint.gradient!;
  const cx = layer.width * gradient.x, cy = layer.height * gradient.y;
  const { dx, dy } = gradientAxis(gradient, layer.width, layer.height);
  const centerOrigin = layer.shape === "ellipse";
  const offsetX = centerOrigin ? layer.width / 2 : 0;
  const offsetY = centerOrigin ? layer.height / 2 : 0;
  const patch = (changes: Partial<typeof gradient>) => {
    useEditorStore.getState().updateLayer(layer.id, {
      [slot]: paintsFor(layer, slot).map(item => item.id === paint.id ? { ...item, gradient: { ...gradient, ...changes } } : item),
    });
  };
  const marker = { fill: "#fff", stroke: "#1475d1", strokeWidth: 2 / scale, draggable: true };
  return <Group name="editor-overlay" x={layer.x + (centerOrigin ? offsetX : layer.flipX ? layer.width : 0)}
    y={layer.y + (centerOrigin ? offsetY : layer.flipY ? layer.height : 0)} rotation={layer.rotation}
    scaleX={layer.flipX ? -1 : 1} scaleY={layer.flipY ? -1 : 1} offsetX={offsetX} offsetY={offsetY}>
    <Line points={[cx - dx, cy - dy, cx + dx, cy + dy]} stroke="#1475d1" strokeWidth={2 / scale} listening={false} />
    <Ellipse {...marker} name="gradient-center" x={cx} y={cy} radiusX={6 / scale} radiusY={6 / scale}
      onClick={event => { event.cancelBubble = true; }}
      onDragEnd={event => {
        const x = Math.max(0, Math.min(1, event.target.x() / layer.width));
        const y = Math.max(0, Math.min(1, event.target.y() / layer.height));
        event.target.position({ x: x * layer.width, y: y * layer.height });
        patch({ x, y });
      }} />
    <Ellipse {...marker} name="gradient-angle" x={cx + dx} y={cy + dy} radiusX={6 / scale} radiusY={6 / scale}
      onClick={event => { event.cancelBubble = true; }}
      onDragEnd={event => {
        const x = event.target.x() - cx, y = event.target.y() - cy;
        patch({ angle: Math.atan2(y, x) * 180 / Math.PI,
          size: Math.max(0.01, Math.min(8, Math.hypot(x, y) * 2 / Math.hypot(layer.width, layer.height))) });
      }} />
  </Group>;
}
