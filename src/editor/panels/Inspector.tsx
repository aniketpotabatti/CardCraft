import { InstanceControls } from "./InstanceControls";
import { ResponsiveSizing } from "./ResponsiveSizing";
import { FontBrowser, TypographyControls } from "./TypographyControls";
import { layoutText } from "../../model/typography";
import { ImageCrop, ImageAdjustments } from "./ImageInspector";
import { VectorStrokeControls } from "./VectorStrokeControls";
import { paintsFor, type PaintSlot } from "../../model/paints";
import type { Paint } from "../../model/types";
import { effectsFor } from "../../model/effects";
import { EffectControls } from "./EffectControls";
import { pageName, layerName } from "../../model/names";
import { frameAncestors, groupableLayers, isGroup, maskCandidate } from "../../model/frames";
import { booleanOperands, shapeOperations } from "../../model/boolean-shapes";
import type { PrototypeTransition } from "../../model/types";
import { primitives, isInk, isOutline } from "../../model/drawing";
import { useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { AlignCenter, AlignLeft, AlignRight, AlignStartVertical, AlignCenterVertical, AlignEndVertical, ChevronsDown, ChevronsUp, ChevronUp, ChevronDown as ChevronDownIcon, Copy, Download, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Lock, MoveDiagonal, Plus, RotateCw, Search, Trash2, Unlock, FileText, Rows3, Columns3, Grid2X2 } from "lucide-react";
import { Button, Field, Input, Range, SelectBox, Toggle } from "../../app/ui";
import { ingestImage } from "../../lib/image-ingest";
import { FigmaScrubber } from "../../app/FigmaScrubber";
import { ASPECT_PRESETS, FONT_WEIGHTS } from "../../model/presets";
import { activeLayers, activeSlide, useEditorStore } from "../../model/store";
import type { Align, AspectId, Background, ExportConfiguration, Layer, WatermarkPosition, WatermarkTone } from "../../model/types";
import { isImageLayer, isShapeLayer, isTextLayer } from "../../model/types";
import { SlidePreview } from "./SlidePreview";
import { InspectorSection } from "./InspectorSection";
import { InspectorNumber } from "../../app/InspectorNumber";
import { captureArtwork, exportArtwork, supportsSvg } from "../../export/selection";
import type { Slide } from "../../model/types";
import { getStudioStage, subscribeStudioStage } from "../canvas/stage-ref";
import { FramePresets, GuideControls } from "./FrameControls";
import { ColorPickerPopover, PageBackgroundPopover } from "./InspectorPaintPopovers";
export { PrototypeInspector } from "./PrototypeInspector";

const TEXT_STYLES = [
  { id: "display", label: "Display", fontFamily: "DM Sans", fontSize: 112, fontWeight: 700, lineHeight: 1.05 },
  { id: "heading", label: "Heading", fontFamily: "DM Sans", fontSize: 72, fontWeight: 700, lineHeight: 1.15 },
  { id: "editorial", label: "Editorial", fontFamily: "Playfair Display", fontSize: 68, fontWeight: 400, lineHeight: 1.25 },
  { id: "body", label: "Body", fontFamily: "Inter", fontSize: 36, fontWeight: 400, lineHeight: 1.45 },
  { id: "caption", label: "Caption", fontFamily: "Inter", fontSize: 24, fontWeight: 600, lineHeight: 1.3 },
];

type AlignButton = [typeof AlignLeft, () => void, string];

interface AlignButtonsProps {
  buttons: AlignButton[];
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
}

function AlignButtons({
  buttons,
  disabled = false,
  className,
  buttonClassName,
}: AlignButtonsProps) {
  return (
    <div className={`grid gap-1 ${className ?? ""}`}>
      {buttons.map(([Icon, action, title], index) => {
        const Glyph = Icon as typeof AlignLeft;
        return (
          <button
            key={index}
            type="button"
            onClick={action}
            disabled={disabled}
            title={title}
            className={`flex h-7 items-center justify-center rounded-md border border-[var(--border-base)] text-[var(--text-secondary)] transition hover:border-sky-500 hover:text-[var(--text-main)] ${disabled ? "disabled:opacity-40" : ""} ${buttonClassName ?? ""}`}
          >
            <Glyph className="size-3.5" />
          </button>
        );
      })}
    </div>
  );
}

const LayerOrderButtons = ({
  onMove,
  titles,
}: {
  onMove: (direction: "top" | "up" | "down" | "bottom") => void;
  titles: Record<"top" | "up" | "down" | "bottom", string>;
}) => (
  <div className="flex gap-1 pt-1">
    {(["top", "up", "down", "bottom"] as const).map((direction) => (
      <button
        key={direction}
        type="button"
        onClick={() => onMove(direction)}
        title={titles[direction]}
        className="flex flex-1 items-center justify-center rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] py-1.5 text-[var(--text-secondary)] transition hover:border-sky-500 hover:text-[var(--text-main)]"
      >
        {direction === "top" ? (
          <ChevronsUp className="size-3.5" />
        ) : direction === "up" ? (
          <ChevronUp className="size-3.5" />
        ) : direction === "down" ? (
          <ChevronDownIcon className="size-3.5" />
        ) : (
          <ChevronsDown className="size-3.5" />
        )}
      </button>
    ))}
  </div>
);

export function Inspector({ canvasColor, setCanvasColor, onBeforeExport, onOpenAssistant }: { canvasColor?: string; setCanvasColor?: (color: string) => void; onBeforeExport?: () => Promise<(() => void) | undefined>; onOpenAssistant?: () => void }) {
  const slide = useEditorStore((s) => activeSlide(s));
  const project = useEditorStore((s) => s.project);
  const assets = useEditorStore((s) => s.assets);
  const layers = useEditorStore(useShallow(activeLayers));
  const [filter, setFilter] = useState({selection: "", text: ""});
  const selectionKey = JSON.stringify([slide?.id, ...layers.map(item => item.id)]);
  const search = filter.selection === selectionKey ? filter.text : "";
  const setSearch = (text: string) => setFilter({ selection: selectionKey, text });
  const query = search.trim().toLowerCase();
  const showGuides = useEditorStore(state => state.showSafeGuides);
  const snapping = useEditorStore(state => state.snapToGrid);


  const updateSlide = useEditorStore((s) => s.updateSlide);
  const updateLayer = useEditorStore((s) => s.updateLayer);
  const updateLayers = useEditorStore((s) => s.updateLayers);
  const updateWatermark = useEditorStore((s) => s.updateWatermark);
  const updateBrand = useEditorStore((s) => s.updateBrand);
  const setAspect = useEditorStore((s) => s.setAspect);
  const resizeSlide = useEditorStore((s) => s.resizeSlide);
  const duplicateLayer = useEditorStore((s) => s.duplicateLayer);
  const deleteLayer = useEditorStore((s) => s.deleteLayer);
  const moveLayer = useEditorStore((s) => s.moveLayer);
  const moveLayers = useEditorStore((s) => s.moveLayers);
  const groupLayers = useEditorStore((s) => s.groupLayers);
  const ungroupLayers = useEditorStore((s) => s.ungroupLayers);
  const applyStyleAll = useEditorStore((s) => s.applyStyleAll);
  const registerAsset = useEditorStore((s) => s.registerAsset);

  const [oneTimeFlow, setFlow] = useState<"wrap" | "vertical" | "horizontal" | "grid">("grid");
  const [lockAspectRatio, setLockAspectRatio] = useState(false);
  const [constraintsOpen, setConstraintsOpen] = useState(false);
  const [colorPicker, setColorPicker] = useState<{ kind: "fill" | "stroke"; anchor: HTMLButtonElement; paintId: string; targetId: string } | null>(null);
  const [exportingConfigId, setExportingConfigId] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState("");
  const [styleClipboard, setStyleClipboard] = useState<Partial<Layer> | null>(null);
  const [sampledImageBackground, setSampledImageBackground] = useState<{ key: string; colors: string[] } | null>(null);
  const [pagePopover, setPagePopover] = useState<HTMLButtonElement | null>(null);

  const layer = layers.length === 1 ? layers[0] : undefined;
  const linkedComponent = layer?.type === "shape" && layer.componentLink
    ? project.components?.find(item => item.id === layer.componentLink?.id) : undefined;
  const isMultiSelect = layers.length > 1;
  const isCanvasMode = layers.length === 0;

  const slideBg = slide?.background;
  const backgroundImage = slideBg?.kind === "image" ? slideBg : undefined;
  const backgroundImageUrl = backgroundImage ? assets[backgroundImage.assetId]?.url : undefined;
  const backgroundSampleKey = backgroundImage && slide ? `${slide.id}:${backgroundImage.assetId}:${backgroundImage.dim}` : null;

  useEffect(() => {
    if (!backgroundSampleKey || !backgroundImageUrl || !backgroundImage) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 8;
        canvas.height = 8;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Canvas unavailable");
        context.drawImage(image, 0, 0, 8, 8);
        const pixels = context.getImageData(0, 0, 8, 8).data;
        const colors: string[] = [];
        for (let index = 0; index < pixels.length; index += 4) {
          const channels = [0, 1, 2].map((channel) => Math.round(pixels[index + channel] * (1 - backgroundImage.dim)));
          colors.push(`#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`);
        }
        if (!cancelled) setSampledImageBackground({ key: backgroundSampleKey, colors });
      } catch {
        if (!cancelled) setSampledImageBackground({ key: backgroundSampleKey, colors: [] });
      }
    };
    image.onerror = () => {
      if (!cancelled) setSampledImageBackground({ key: backgroundSampleKey, colors: [] });
    };
    image.src = backgroundImageUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [backgroundImage, backgroundImageUrl, backgroundSampleKey]);

  if (!slide) return null;

  const bg = slide.background;

  const contrastBackgrounds =
    bg.kind === "solid"
      ? [bg.color]
      : bg.kind === "gradient"
        ? [0, 0.25, 0.5, 0.75, 1].map((position) => mixHex(bg.from, bg.to, position))
        : sampledImageBackground?.key === backgroundSampleKey
          ? sampledImageBackground.colors
          : null;

  const editable = (layers.length ? layers : slide.layers).filter((item) => !item.locked && item.visible !== false);
  const alignTargets = layers.filter((item) => !item.locked && item.visible !== false);

  const control =
    "h-8 min-w-0 rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-main)] outline-none focus:border-sky-500 transition-colors";

  const section = (title: string, children: ReactNode, trailing?: ReactNode) => (
    <InspectorSection key={title} title={title} query={query} trailing={trailing}>{children}</InspectorSection>
  );

  const copyLayerStyle = (item: Layer) => {
    if (isTextLayer(item)) {
      setStyleClipboard({
        type: "text",
        fills: item.fills,
        fillVisible: item.fillVisible,
        strokes: item.strokes,
        blendMode: item.blendMode,
        fontFamily: item.fontFamily,
        fontSize: item.fontSize,
        fontWeight: item.fontWeight,
        lineHeight: item.lineHeight,
        letterSpacing: item.letterSpacing,
        align: item.align,
        color: item.color,
        fillOpacity: item.fillOpacity,
        additionalFills: item.additionalFills,
        stroke: item.stroke,
        strokeWidth: item.strokeWidth,
        strokeVisible: item.strokeVisible,
        strokeOpacity: item.strokeOpacity,
        effects: item.effects,
        isolated: item.isolated,
        shadowEnabled: item.shadowEnabled,
        shadow: item.shadow,
        shadowColor: item.shadowColor,
        shadowOpacity: item.shadowOpacity,
        shadowOffsetX: item.shadowOffsetX,
        shadowOffsetY: item.shadowOffsetY,
        opacity: item.opacity,
        italic: item.italic,
        uppercase: item.uppercase,
      });
    } else if (isImageLayer(item)) {
      setStyleClipboard({
        type: "image",
        blendMode: item.blendMode,
        strokes: item.strokes,
        adjustments: item.adjustments,
        cornerRadius: item.cornerRadius,
        opacity: item.opacity,
        stroke: item.stroke,
        strokeWidth: item.strokeWidth,
        strokeVisible: item.strokeVisible,
        strokeOpacity: item.strokeOpacity,
        effects: item.effects,
        isolated: item.isolated,
        shadowEnabled: item.shadowEnabled,
        shadow: item.shadow,
        shadowColor: item.shadowColor,
        shadowOpacity: item.shadowOpacity,
        shadowOffsetX: item.shadowOffsetX,
        shadowOffsetY: item.shadowOffsetY,
      });
    } else {
      setStyleClipboard({
        type: "shape",
        blendMode: item.blendMode,
        fill: item.fill,
        fillOpacity: item.fillOpacity,
        fillVisible: item.fillVisible,
        fills: item.fills,
        additionalFills: item.additionalFills,
        cornerRadius: item.cornerRadius,
        stroke: item.stroke,
        strokeWidth: item.strokeWidth,
        strokeStyle: item.strokeStyle,
        strokes: item.strokes,
        strokeVisible: item.strokeVisible,
        strokeOpacity: item.strokeOpacity,
        effects: item.effects,
        isolated: item.isolated,
        shadowEnabled: item.shadowEnabled,
        shadow: item.shadow,
        shadowColor: item.shadowColor,
        shadowOpacity: item.shadowOpacity,
        shadowOffsetX: item.shadowOffsetX,
        shadowOffsetY: item.shadowOffsetY,
        opacity: item.opacity,
      });
    }
  };

  const pasteLayerStyle = (item: Layer) => {
    if (styleClipboard?.type === item.type) {
      updateLayer(item.id, structuredClone(styleClipboard));
    }
  };

  const patchLayer = (patch: Partial<Layer>) => {
    if (layer) updateLayer(layer.id, patch);
  };

  const alignToPage = (axis: "x" | "y", edge: "start" | "center" | "end") => {
    const sizes = alignTargets.map((item) => (axis === "x" ? item.width : "height" in item ? item.height : item.fontSize * item.lineHeight));
    const positions = alignTargets.map((item) => item[axis]);
    const parent = alignTargets.length === 1 ? slide.layers.find(item => item.id === alignTargets[0].parentId && item.type === "shape" && item.isFrame) : undefined;
    const origin = parent?.[axis] ?? 0;
    const extent = axis === "x" ? parent?.width ?? slide.width : parent && "height" in parent ? parent.height : slide.height;
    const start = alignTargets.length > 1 ? Math.min(...positions) : origin;
    const end = alignTargets.length > 1 ? Math.max(...positions.map((position, index) => position + sizes[index])) : origin + extent;
    updateLayers(
      alignTargets.map((item) => {
        const size = axis === "x" ? item.width : "height" in item ? item.height : item.fontSize * item.lineHeight;
        return {
          id: item.id,
          patch: { [axis]: edge === "start" ? start : edge === "center" ? (start + end - size) / 2 : end - size },
        };
      })
    );
  };

  const flow = slide.autoLayout ? slide.autoLayout.wrap ? "wrap" : slide.autoLayout.flow : oneTimeFlow;
  const applyFlow = () => {
    if (!editable.length) return;
    const gap = Math.max(0, slide.gap);
    const paddingX = Math.max(0, slide.paddingX ?? slide.padding);
    const paddingY = Math.max(0, slide.paddingY ?? slide.padding);
    const updates: { id: string; patch: Partial<Layer> }[] = [];
    if (flow === "horizontal") {
      let x = paddingX;
      for (const item of editable) {
        updates.push({ id: item.id, patch: { x, y: (slide.height - ("height" in item ? item.height : item.fontSize * item.lineHeight)) / 2 } });
        x += item.width + gap;
      }
    } else if (flow === "vertical") {
      let y = paddingY;
      for (const item of editable) {
        const height = "height" in item ? item.height : item.fontSize * item.lineHeight;
        updates.push({ id: item.id, patch: { x: (slide.width - item.width) / 2, y } });
        y += height + gap;
      }
    } else if (flow === "wrap") {
      let x = paddingX;
      let y = paddingY;
      let rowHeight = 0;
      for (const item of editable) {
        const height = "height" in item ? item.height : item.fontSize * item.lineHeight;
        if (x > paddingX && x + item.width > slide.width - paddingX) {
          x = paddingX;
          y += rowHeight + gap;
          rowHeight = 0;
        }
        updates.push({ id: item.id, patch: { x, y } });
        x += item.width + gap;
        rowHeight = Math.max(rowHeight, height);
      }
    } else {
      const columns = Math.max(1, Math.ceil(Math.sqrt(editable.length)));
      const cellWidth = (slide.width - paddingX * 2 - gap * (columns - 1)) / columns;
      const rows = Math.ceil(editable.length / columns);
      const cellHeight = (slide.height - paddingY * 2 - gap * (rows - 1)) / rows;
      editable.forEach((item, index) =>
        updates.push({
          id: item.id,
          patch: {
            x: paddingX + (index % columns) * (cellWidth + gap) + (cellWidth - item.width) / 2,
            y: paddingY + Math.floor(index / columns) * (cellHeight + gap) + (cellHeight - ("height" in item ? item.height : item.fontSize * item.lineHeight)) / 2,
          },
        })
      );
    }
    updateLayers(updates);
  };

  const targetBounds =
    layers.length > 1 && alignTargets.length > 0
      ? {
          left: Math.min(...alignTargets.map((item) => item.x)),
          top: Math.min(...alignTargets.map((item) => item.y)),
          right: Math.max(...alignTargets.map((item) => item.x + item.width)),
          bottom: Math.max(...alignTargets.map((item) => item.y + ("height" in item ? item.height : item.fontSize * item.lineHeight))),
        }
      : null;

  const currentWidth = layer?.width ?? (targetBounds ? targetBounds.right - targetBounds.left : slide.width);
  const currentHeight = layer ? ("height" in layer ? layer.height : layer.fontSize * layer.lineHeight) : targetBounds ? targetBounds.bottom - targetBounds.top : slide.height;

  const setDimension = (axis: "width" | "height", value: number) => {
    const next = Math.min(100000, Math.max(1, value));
    const ratio = currentWidth / Math.max(1, currentHeight);
    if (layers.length > 1) {
      if (!targetBounds || !alignTargets.length) return;
      const scaleX = axis === "width" ? next / Math.max(1, currentWidth) : lockAspectRatio ? next / Math.max(1, currentHeight) : 1;
      const scaleY = axis === "height" ? next / Math.max(1, currentHeight) : lockAspectRatio ? next / Math.max(1, currentWidth) : 1;
      updateLayers(
        alignTargets.map((item) => {
          const x = targetBounds.left + (item.x - targetBounds.left) * scaleX;
          const y = targetBounds.top + (item.y - targetBounds.top) * scaleY;
          const width = Math.max(1, item.width * scaleX);
          const autoSizing = slide.autoLayout ? { autoSizing: { ...item.autoSizing, [axis]: "fixed" as const } } : {};
          return "height" in item
            ? { id: item.id, patch: { x, y, width, height: Math.max(1, item.height * scaleY), ...autoSizing } }
            : { id: item.id, patch: { x, y, width, fontSize: Math.max(1, item.fontSize * scaleY), ...autoSizing } };
        })
      );
      return;
    }
    if (!layer) {
      // Resizing the slide: reposition every layer per its Horizontal /
      // Vertical constraints so the Inspector constraint controls take effect.
      const nextWidth = axis === "width" ? next : lockAspectRatio ? next * ratio : slide.width;
      const nextHeight = axis === "height" ? next : lockAspectRatio ? next / ratio : slide.height;
      resizeSlide(nextWidth, nextHeight);
      return;
    }
    if (isTextLayer(layer)) {
      updateLayer(layer.id, {
        ...(axis === "width"
          ? { width: next, ...(lockAspectRatio ? { fontSize: Math.max(1, Math.min(10000, next / ratio / layer.lineHeight)) } : {}) }
          : { fontSize: Math.max(1, Math.min(10000, next / layer.lineHeight)), ...(lockAspectRatio ? { width: next * ratio } : {}) }),
        ...(layer.autoSizing ? { autoSizing: { ...layer.autoSizing, [axis]: "fixed" as const } } : {}),
      });
      return;
    }
    if (lockAspectRatio) {
      updateLayer(layer.id, {
        ...(axis === "width" ? { width: next, height: next / ratio } : { width: next * ratio, height: next }),
        ...(layer.autoSizing ? { autoSizing: { ...layer.autoSizing, [axis]: "fixed" as const } } : {}),
      });
    } else {
      updateLayer(layer.id, {
        ...(axis === "width" ? { width: next } : { height: next }),
        ...(layer.autoSizing ? { autoSizing: { ...layer.autoSizing, [axis]: "fixed" as const } } : {}),
      });
    }
  };



  const alignMatrix = (column: number, row: number) => {
    if (slide.autoLayout) {
      const toAlignment = (pos: number) => (pos === 0 ? ("start" as const) : pos === 2 ? ("end" as const) : ("center" as const));
      updateSlide({ autoLayout: { ...slide.autoLayout, alignmentX: toAlignment(column), alignmentY: toAlignment(row) } });
      return;
    }
    updateLayers(
      alignTargets.map((item) => {
        const height = "height" in item ? item.height : item.fontSize * item.lineHeight;
        return {
          id: item.id,
          patch: {
            x: column === 0 ? 0 : column === 1 ? (slide.width - item.width) / 2 : slide.width - item.width,
            y: row === 0 ? 0 : row === 1 ? (slide.height - height) / 2 : slide.height - height,
          },
        };
      })
    );
  };

  const moveSelectionBounds = (axis: "x" | "y", value: number) => {
    if (layers.length < 2 || !targetBounds || !alignTargets.length) return;
    const current = axis === "x" ? targetBounds.left : targetBounds.top;
    const delta = value - current;
    updateLayers(alignTargets.map((item) => ({ id: item.id, patch: { [axis]: item[axis] + delta } })));
  };

  const distribute = (axis: "x" | "y") => {
    const sorted = [...alignTargets].sort((a, b) => a[axis] - b[axis]);
    if (sorted.length < 3) return;
    const size = (item: Layer) => axis === "x" ? item.width : "height" in item ? item.height : item.fontSize * item.lineHeight;
    const last = sorted[sorted.length - 1];
    const gap = (last[axis] + size(last) - sorted[0][axis] - sorted.reduce((sum, item) => sum + size(item), 0)) / (sorted.length - 1);
    let position = sorted[0][axis] + size(sorted[0]) + gap;
    updateLayers(sorted.slice(1, -1).map(item => {
      const patch = { id: item.id, patch: { [axis]: position } };
      position += size(item) + gap;
      return patch;
    }));
  };



  const setSelectionRotation = (degrees: number) => {
    if (alignTargets.length === 1) {
      updateLayer(alignTargets[0].id, { rotation: degrees });
      return;
    }
    if (alignTargets.length < 2) return;
    const startX = Math.min(...alignTargets.map((item) => item.x));
    const startY = Math.min(...alignTargets.map((item) => item.y));
    const endX = Math.max(...alignTargets.map((item) => item.x + item.width));
    const endY = Math.max(...alignTargets.map((item) => item.y + ("height" in item ? item.height : item.fontSize * item.lineHeight)));
    const centerX = (startX + endX) / 2;
    const centerY = (startY + endY) / 2;
    const baseRotation = alignTargets[0].rotation;
    const delta = ((degrees - baseRotation) * Math.PI) / 180;
    updateLayers(
      alignTargets.map((item) => {
        const height = "height" in item ? item.height : item.fontSize * item.lineHeight;
        const itemCenterX = item.x + item.width / 2;
        const itemCenterY = item.y + height / 2;
        const x = centerX + (itemCenterX - centerX) * Math.cos(delta) - (itemCenterY - centerY) * Math.sin(delta);
        const y = centerY + (itemCenterX - centerX) * Math.sin(delta) + (itemCenterY - centerY) * Math.cos(delta);
        return { id: item.id, patch: { rotation: item.rotation + degrees - baseRotation, x: x - item.width / 2, y: y - height / 2 } };
      })
    );
  };

  const rotateSelection = () =>
    updateLayers(alignTargets.map((item) => ({ id: item.id, patch: { rotation: ((item.rotation ?? 0) + 90) % 360 } })));
  const flipSelection = (axis: "flipX" | "flipY") =>
    updateLayers(alignTargets.map((item) => ({ id: item.id, patch: { [axis]: !item[axis] } })));

  const exportTargetName = layer ? layerName(layer) : pageName(slide, project.slides.indexOf(slide));
  const exportSettings = (layer ?? slide).exportSettings ?? [];
  const setExportSettings = (next: ExportConfiguration[]) =>
    layer ? patchLayer({ exportSettings: next }) : updateSlide({ exportSettings: next });
  const patchExport = (id: string, patch: Partial<ExportConfiguration>) =>
    setExportSettings(exportSettings.map(config => config.id === id ? { ...config, ...patch } : config));

  const runExportConfiguration = async (configuration: ExportConfiguration) => {
    setExportingConfigId(configuration.id);
    setExportMessage("");
    let restore: (() => void) | undefined;
    try {
      restore = await onBeforeExport?.();
      const result = await exportArtwork(slide, layer?.id, exportTargetName, configuration);
      setExportMessage(result.clamped ? "Exported at the closest safe resolution." : "Export complete.");
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : "Export failed.");
    } finally {
      restore?.();
      setExportingConfigId(null);
    }
  };

  const hasRadiusControl = layer?.type === "image" || (layer?.type === "shape" && layer.shape === "rect");
  const target = layer ?? slide;
  const pickerSlot = colorPicker?.kind === "stroke" ? "strokes" : "fills";
  const activePaint = colorPicker?.targetId === target.id
    ? paintsFor(target, pickerSlot).find(paint => paint.id === colorPicker.paintId) : undefined;
  const patchPaints = (slot: PaintSlot, change: (paints: Paint[]) => Paint[]) => {
    const state = useEditorStore.getState();
    if (state.selectedSlideId !== slide.id) return;
    const currentPage = state.project.slides.find(item => item.id === slide.id);
    const current = layer ? currentPage?.layers.find(item => item.id === layer.id) : currentPage;
    if (!current || ("locked" in current && current.locked)) return;
    const paints = change(paintsFor(current, slot));
    if (layer) state.updateLayer(layer.id, { [slot]: paints });
    else state.updateSlide({ [slot]: paints });
  };
  const visibleColors = (item: Layer) => {
    if (item.visible === false || item.opacity === 0) return [];
    const fills = item.type === "shape" && (isInk(item.shape) || item.shape === "line" || item.shape === "arrow") ? [] : paintsFor(item, "fills");
    const strokes = item.strokeWidth === 0 ? [] : paintsFor(item, "strokes");
    return [...new Set([...fills, ...strokes].filter(paint => (!paint.kind || paint.kind === "solid") && paint.visible && paint.opacity > 0).map(paint => paint.color.toLowerCase()))];
  };
  const pageColors = [...new Set([
    ...(slide.background.kind === "solid" ? [slide.background.color.toLowerCase()] : []),
    ...slide.layers.flatMap(visibleColors),
  ])];
  const colorLayers = new Map<string, string[]>();
  if (isMultiSelect) for (const item of layers) for (const color of visibleColors(item)) {
    colorLayers.set(color, [...(colorLayers.get(color) ?? []), item.id]);
  }
  const setBackground = (background: Background) => updateSlide({ background });

  const paintSection = (kind: "fill" | "stroke") => {
    const slot = kind === "fill" ? "fills" : "strokes";
    const paints = paintsFor(target, slot);
    const open = (event: MouseEvent<HTMLButtonElement>, paintId: string) => {
      useEditorStore.setState({ paintFocus: layer ? { layerId: layer.id, paintId, slot } : undefined });
      setColorPicker({ kind, paintId, targetId: target.id, anchor: event.currentTarget });
    };
    const move = (id: string, offset: number) => patchPaints(slot, current => {
      const from = current.findIndex(item => item.id === id);
      const to = from + offset;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
    return section(kind === "fill" ? "Fill" : "Stroke",
      <div className="grid gap-1">
        {paints.map((paint, index) => <div key={paint.id} className="flex items-center gap-1 rounded bg-[var(--bg-surface-elevated)] p-1">
          <button type="button" aria-label={`Edit ${kind} paint ${index + 1}`} onClick={event => open(event, paint.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs" disabled={layer?.locked}>
            <span className="size-5 shrink-0 rounded border border-[var(--border-base)]" style={{ background: paint.color, opacity: paint.opacity }} />
            <span className="truncate">{!paint.kind || paint.kind === "solid" ? paint.color.toUpperCase() : paint.kind} · {Math.round(paint.opacity * 100)}%</span>
          </button>
          <button type="button" aria-label={`${paint.visible ? "Hide" : "Show"} ${kind}${paints.length > 1 ? ` paint ${index + 1}` : ""}`}
            disabled={layer?.locked} onClick={() => patchPaints(slot, current => current.map(item => item.id === paint.id ? { ...item, visible: !item.visible } : item))}>
            {paint.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
          </button>
          {paints.length > 1 && <>
            <button type="button" aria-label={`Move ${kind} paint ${index + 1} earlier`} disabled={!index || layer?.locked} onClick={() => move(paint.id, -1)}>↑</button>
            <button type="button" aria-label={`Move ${kind} paint ${index + 1} later`} disabled={index === paints.length - 1 || layer?.locked} onClick={() => move(paint.id, 1)}>↓</button>
          </>}
          <button type="button" aria-label={`Remove ${kind} paint ${index + 1}`} disabled={layer?.locked}
            onClick={() => patchPaints(slot, current => current.filter(item => item.id !== paint.id))}><Trash2 className="size-3.5" /></button>
        </div>)}
        {kind === "stroke" && paints.length > 0 && <FigmaScrubber key={target.id} label="Stroke Width" value={target.strokeWidth ?? 1}
          min={0} max={64} step={0.5} unit="px" disabled={layer?.locked} allowNumericEntry
          onChange={strokeWidth => layer ? patchLayer({ strokeWidth }) : updateSlide({ strokeWidth })} />}
        {kind === "stroke" && paints.length > 0 && layer?.type === "shape" && <VectorStrokeControls key={`stroke-style-${layer.id}`}
          layer={layer} onChange={strokeStyle => patchLayer({ strokeStyle })} />}
      </div>,
      <button type="button" title={`Add ${kind}`} aria-label={`Add ${kind}`} disabled={paints.length >= 32 || layer?.locked}
        onClick={event => {
          const paint: Paint = { id: crypto.randomUUID(), kind: "solid", color: kind === "fill" ? "#ffffff" : "#000000", visible: true, opacity: 1 };
          patchPaints(slot, current => [...current, paint]);
          open(event, paint.id);
        }}><Plus className="size-3.5" /></button>);
  };

  return (
    <div data-inspector className="relative flex h-full flex-col gap-2 overflow-y-auto text-[var(--text-secondary)]">
      {/* Inspector Top Selection Header */}
      <div className="sticky top-0 z-20 flex min-h-10 shrink-0 items-center gap-1 bg-[var(--bg-surface)] border-b border-[var(--border-base)] px-3">
        <div className="min-w-0 flex-1 truncate text-xs font-semibold" aria-label="Current selection">
          {isMultiSelect ? `${layers.length} layers selected` : layer ? layerName(layer) : pageName(slide, project.slides.indexOf(slide))}
          <div className="truncate text-[10px] font-normal text-[var(--text-muted)]">
            {layer ? [layer.type === "shape" && layer.isGroup ? "Group" : layer.type === "shape" && layer.isFrame ? "Frame" : layer.type,
              ...[layer, ...frameAncestors(layer, new Map(slide.layers.map(item => [item.id, item])))].filter(item => item.locked).slice(0, 1).map(item => `Locked by ${layerName(item)}`)].join(" · ")
              : isMultiSelect ? (() => {
                const fields = ["x", "y", "opacity", "rotation", "width", "height", "fill", "stroke", "strokeWidth", "cornerRadius", "fontFamily", "fontSize"] as const;
                const mixed = fields.filter(key => new Set(layers.map(item => Reflect.get(item, key) ?? (key === "opacity" ? 1 : undefined))).size > 1);
                return mixed.length ? <span title={mixed.join(", ")}>Mixed · {mixed.map(key => key.replace(/[A-Z]/g, letter => " " + letter.toLowerCase())).join(", ")}</span> : "Multiple selection";
              })() : "Page"}
          </div>
        </div>
        {isMultiSelect && <Button variant="ghost" className="h-7 px-2 text-xs" aria-label="Group selection"
          disabled={!groupableLayers(slide.layers, layers.map(item => item.id)).length}
          onClick={() => groupLayers(layers.map(item => item.id))}>Group</Button>}
        {layer && (
          <div className="flex items-center gap-1">
            {isGroup(layer) && <Button variant="ghost" className="h-7 px-1.5 text-[10px]" disabled={layer.locked} onClick={() => ungroupLayers([layer.id])}>Ungroup</Button>}
            {layer.type === "shape" && layer.isMask && <Button variant="ghost" className="h-7 px-1.5 text-[10px]" disabled={layer.locked}
              onClick={() => useEditorStore.getState().releaseMask(layer.id)}>Release mask</Button>}
            <button
              type="button"
              onClick={() => copyLayerStyle(layer)}
              title="Copy style"
              className="grid size-7 place-items-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)]"
            >
              <Copy className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={layer.locked || !styleClipboard || styleClipboard.type !== layer.type}
              onClick={() => pasteLayerStyle(layer)}
              title="Paste style"
              className="grid size-7 place-items-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)] disabled:opacity-35"
            >
              <FileText className="size-3.5" />
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => layers.length && duplicateLayer(layers.map((item) => item.id))}
          disabled={!layers.length}
          title="Duplicate selection"
          aria-label="Duplicate selection"
          className="grid size-7 place-items-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-main)] disabled:opacity-35"
        >
          <Plus className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => layers.length && deleteLayer(layers.map((item) => item.id))}
          disabled={!layers.length}
          title="Delete selection"
          aria-label="Delete selection"
          className="grid size-7 place-items-center rounded-md text-[var(--text-muted)] hover:text-rose-500 disabled:opacity-35"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <div className="relative mx-3 shrink-0">
        <Search size={13} className="absolute left-2 top-2.5 text-[var(--text-muted)]"/>
        <input type="search" aria-label="Search properties" placeholder="Search properties"
          className={control + " w-full pl-7"} value={search} onChange={event => setSearch(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Escape") { event.stopPropagation(); setSearch(""); }
            if (event.key === "Enter") event.currentTarget.closest("[data-inspector]")?.querySelector<HTMLElement>("section :is(input,select,button):enabled")?.focus();
          }}/>
      </div>
      {(!query || ["component", "variant", "override", "variable", "linked content", "name"].some(term => term.includes(query))) && <div data-context className="grid shrink-0 gap-2">
      {layer && layer.type !== "shape" && !layer.locked && <Field label="Linked content">
        <select className={control} value={layer.contentLink ?? ""} onChange={event => {
          const choice = event.target.value;
          const key = choice === "+new" ? window.prompt("Name this shared content")?.trim().slice(0, 80) : choice;
          if (key === undefined || choice === "+new" && !key) return;
          const match = project.slides.flatMap(page => page.layers).find(item => item.type === layer.type && item.contentLink === key);
          useEditorStore.getState().updateLayer(layer.id, { contentLink: key || undefined,
            ...(key && match?.type === "text" ? { text: match.text } : {}),
            ...(key && match?.type === "image" ? { assetId: match.assetId, videoAssetId: match.videoAssetId } : {}) });
        }}>
          <option value="">Independent content</option>
          {[...new Set(project.slides.flatMap(page => page.layers.flatMap(item => item.type !== "shape" && item.type === layer.type && item.contentLink ? [item.contentLink] : [])))].map(key => <option key={key}>{key}</option>)}
          <option value="+new">Create content link…</option>
        </select>
      </Field>}
      {layer && isGroup(layer) && !layer.locked && <div className="grid gap-1.5 px-3">
        {linkedComponent && layer.componentLink ? <>
          <InstanceControls key={layer.id} root={layer} component={linkedComponent} project={project} page={slide}/>
          <Button onClick={() => useEditorStore.getState().resetComponentOverrides(layer.id)}>Reset overrides</Button>
          <Field label="Component variant">
            <select className={control} value={layer.componentLink.variantId}
              onChange={event => useEditorStore.getState().switchComponentVariant(layer.id, event.target.value)}>
              {linkedComponent.variants.map(variant => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
            </select>
          </Field>
          {(!linkedComponent.publishedBy || linkedComponent.publishedBy===project.id) && <div className="grid grid-cols-2 gap-1">
            <Button className="h-auto min-h-8 whitespace-normal px-1 text-[10px]" onClick={() => useEditorStore.getState().publishComponent(layer.id)}>Publish changes</Button>
            <Button className="h-auto min-h-8 whitespace-normal px-1 text-[10px]" onClick={() => {
              const name = window.prompt("Name the new variant");
              if (name?.trim()) useEditorStore.getState().publishComponent(layer.id, undefined, name);
            }}>Save as variant</Button>
          </div>}
        </> : <Button className="h-8 text-xs" onClick={() => {
          const name = window.prompt("Name the linked component", layerName(layer));
          if (name?.trim()) useEditorStore.getState().publishComponent(layer.id, name);
        }}>Create linked component</Button>}
      </div>}
      {Boolean(project.variables?.length) && (isCanvasMode || (layer && layer.type !== "image" && !layer.locked)) && <div className="grid gap-2 px-3">
        {(isCanvasMode ? ["fill", "gap"] as const : ["fill"] as const).map(field => {
          const options = (project.variables ?? []).filter(variable => variable.kind === (field === "fill" ? "color" : "spacing"));
          if (!options.length) return null;
          const value = field === "gap" ? slide.gapVariableId : (layer ?? slide).fillVariableId;
          return <Field label={field === "gap" ? "Page gap variable" : isCanvasMode ? "Page fill variable" : "Layer fill variable"} key={field}>
            <select className={control} value={value ?? ""} onChange={event =>
              useEditorStore.getState().bindDesignVariable(field, event.target.value, layer?.id)}>
              <option value="">No variable</option>
              {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>;
        })}
      </div>}

      {!isMultiSelect && <div className="grid gap-2 border-b border-[var(--border-base)] px-3 pb-2">
        {layer && <nav aria-label="Selection path" className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-secondary)]">
          <button onClick={() => useEditorStore.getState().selectLayer(null)}>{pageName(slide, project.slides.indexOf(slide))}</button>
          {frameAncestors(layer, new Map(slide.layers.map(item => [item.id, item]))).reverse().map(parent => <span key={parent.id}>› <button onClick={() => useEditorStore.getState().selectLayer(parent.id)}>{layerName(parent)}</button></span>)}
          <span aria-current="location" className="truncate">› {layerName(layer)}</span>
        </nav>}
        {(!layer || (isShapeLayer(layer) && layer.isFrame)) && <label className="flex items-center gap-2 text-[11px]">
          {layer ? "Frame name" : "Page name"}
          <input key={(layer?.id ?? slide.id) + (layer?.name ?? slide.name ?? "")} maxLength={256} disabled={layer?.locked}
            className={control + " min-w-0 flex-1"} defaultValue={layer ? layerName(layer) : pageName(slide, project.slides.indexOf(slide))}
            onBlur={e => {
              const original = layer ? layerName(layer) : pageName(slide, project.slides.indexOf(slide));
              const value = e.currentTarget.value.trim() || original;
              e.currentTarget.value = value;
              if (value !== original) { if (layer) updateLayer(layer.id, { name: value }); else updateSlide({ name: value }); }
            }}
            onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); e.currentTarget.value = e.currentTarget.defaultValue; e.currentTarget.blur(); } else if (e.key === "Enter") e.currentTarget.blur(); }} />
        </label>}
      </div>}
      {/* ========================================================================= */}
      </div>}
      {isCanvasMode && section("Canvas", <div className="grid gap-2">
        {setCanvasColor && <div className="flex items-center gap-2 text-xs">
          <label className="flex flex-1 items-center justify-between">Canvas color
            <input type="color" className="h-6 w-8" value={canvasColor || "#262626"}
              onChange={event => setCanvasColor(event.target.value)}/>
          </label>
          <Button variant="ghost" disabled={!canvasColor} onClick={() => setCanvasColor("")}>Reset</Button>
        </div>}
        <Toggle label="Snap to guides" checked={snapping} onCheckedChange={value => useEditorStore.getState().setSnapToGrid(value)}/>
        <Toggle label="Safe guides" checked={showGuides} onCheckedChange={() => useEditorStore.getState().toggleSafeGuides()}/>
      </div>)}
      {/* ========================================================================= */}
      {isCanvasMode && (
        <>
          {/* Frame & Page Size */}
          {section(
            "Frame",
            <div className="grid gap-2">
              <Field label="Page section">
                <Input key={`${slide.id}:${slide.section ?? ""}`} defaultValue={slide.section ?? ""}
                  list="project-page-sections" placeholder="Unsectioned" maxLength={80}
                  onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
                  onBlur={event => useEditorStore.getState().setPageSection(slide.id, event.currentTarget.value)} />
              </Field>
              <datalist id="project-page-sections">
                {[...new Set(project.slides.flatMap(page => page.section ? [page.section] : []))].map(name => <option key={name} value={name} />)}
              </datalist>
              <div className="grid grid-cols-[1fr_auto] items-center gap-2">
                <select
                  className={control}
                  value={slide.aspect}
                  aria-label="Frame size"
                  onChange={(event) => setAspect(event.target.value as AspectId)}
                >
                  {slide.aspect === "custom" && <option value="custom">Custom ({slide.width} x {slide.height})</option>}
                  {ASPECT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                  {slide.width} × {slide.height}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <InspectorNumber key={target.id + "W"} label="W" value={slide.width} min={1} onChange={next => setDimension("width", next)} />
                <InspectorNumber key={target.id + "H"} label="H" value={slide.height} min={1} onChange={next => setDimension("height", next)} />
              </div>
            </div>
          )}

          {/* Page Background Control (Figma UI3 Style) */}
          {section(
            "Page",
            <div className="grid gap-1.5">
              <div className="flex items-center gap-1 rounded-md bg-[var(--bg-surface-elevated)] p-1.5">
                <button
                  type="button"
                  onClick={(event) => {
                    setPagePopover(event.currentTarget);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left hover:bg-[var(--bg-input)] rounded px-1 py-0.5 transition"
                >
                  <span
                    className="size-7 shrink-0 rounded-md border border-white/10 shadow-xs"
                    style={{
                      backgroundColor: bg.kind === "solid" ? bg.color : undefined,
                      backgroundImage:
                        bg.kind === "gradient"
                          ? `linear-gradient(${bg.angle}deg, ${bg.from}, ${bg.to})`
                          : bg.kind === "image" && backgroundImageUrl
                            ? `url(${backgroundImageUrl})`
                            : undefined,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-xs font-semibold uppercase text-[var(--text-main)]">
                      {bg.kind === "solid" ? bg.color : bg.kind === "gradient" ? "Gradient" : "Image"}
                    </span>
                    <span className="block text-[10px] text-[var(--text-muted)]">
                      {bg.kind === "solid"
                        ? `${Math.round((bg.opacity ?? 1) * 100)}%`
                        : bg.kind === "gradient"
                          ? `${Math.round(bg.angle)}°`
                          : `${Math.round(bg.dim * 100)}% dim`}
                    </span>
                  </span>
                </button>
                <div className="flex items-center gap-0.5">
                  <span className="font-mono text-xs text-[var(--text-muted)] pr-1">
                    {bg.kind === "solid" ? `${Math.round((bg.opacity ?? 1) * 100)}%` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateSlide({ backgroundVisible: slide.backgroundVisible === false })}
                    aria-pressed={slide.backgroundVisible !== false}
                    title="Toggle page background visibility"
                    aria-label="Toggle page background visibility"
                    className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    {slide.backgroundVisible === false ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
              </div>
            </div>,
            <button
              type="button"
              onClick={(event) => {
                setPagePopover(event.currentTarget);
              }}
              title="Add page background style"
              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              <Plus className="size-3.5" />
            </button>
          )}

          {/* Layout & Auto Layout */}
          {section(
            "Auto Layout",
            <div className="grid gap-2.5">
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>Direction</span>
                <span>{editable.length} items</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(["wrap", "vertical", "horizontal", "grid"] as const).map((kind) => {
                  const Icon = kind === "wrap" ? Rows3 : kind === "vertical" ? Columns3 : kind === "horizontal" ? Rows3 : Grid2X2;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => slide.autoLayout ? updateSlide({autoLayout:{...slide.autoLayout,
                        wrap:kind==="wrap",flow:kind==="wrap"?"horizontal":kind,autoGap:false}}) : setFlow(kind)}
                      className={`flex h-7 items-center justify-center rounded-md border transition ${
                        flow === kind ? "border-sky-500 bg-sky-500/10 text-sky-500" : "border-[var(--border-base)] text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                      }`}
                      title={`${kind} layout`}
                    >
                      <Icon className={`size-3.5 ${kind === "horizontal" ? "rotate-90" : ""}`} />
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-[68px_1fr] items-center gap-2 pt-1">
                <div className="grid grid-cols-3 gap-0.5 rounded-md bg-[var(--bg-surface-elevated)] p-1">
                  {Array.from({ length: 9 }, (_, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => alignMatrix(index % 3, Math.floor(index / 3))}
                      aria-label="Align position"
                      className="grid size-4 place-items-center rounded hover:bg-sky-500/20"
                    >
                      <span className="size-1 rounded-full bg-[var(--text-muted)]" />
                    </button>
                  ))}
                </div>
                <div className="grid gap-1">
                  <InspectorNumber key={target.id + "Gap"} label="Gap" value={slide.autoLayout?.gap ?? slide.gap} min={0} reset={0}
                    onChange={gap => updateSlide(slide.autoLayout ? {autoLayout:{...slide.autoLayout,gap,autoGap:false}} : {gap})} />
                </div>
              </div>

              <Toggle label="Keep page layout responsive" checked={!!slide.autoLayout} onCheckedChange={enabled=>{
                const x=slide.paddingX ?? slide.padding, y=slide.paddingY ?? slide.padding;
                updateSlide({autoLayout:enabled ? {flow:flow==="wrap"?"horizontal":flow,wrap:flow==="wrap",gap:slide.gap,
                  paddingLeft:x,paddingRight:x,paddingTop:y,paddingBottom:y,gridColumns:2,alignmentX:"start",alignmentY:"start"} : undefined});
              }}/>
              {slide.autoLayout ? <>
                {slide.autoLayout.flow==="grid" ? <InspectorNumber label="Grid columns" min={1} max={100} value={slide.autoLayout.gridColumns}
                  onChange={v=>updateSlide({autoLayout:{...slide.autoLayout!,gridColumns:Math.floor(v)}})}/> :
                  <Toggle label="Automatic spacing" checked={!!slide.autoLayout.autoGap}
                    onCheckedChange={autoGap=>updateSlide({autoLayout:{...slide.autoLayout!,autoGap}})}/>}
                <div className="grid grid-cols-2 gap-1">
                  {(["paddingTop","paddingBottom","paddingLeft","paddingRight"] as const).map(key=>
                    <InspectorNumber key={key} label={"Padding "+key.slice(7).toLowerCase()} min={0} value={slide.autoLayout![key]}
                      onChange={value=>updateSlide({autoLayout:{...slide.autoLayout!,[key]:value}})}/>)}
                </div>
              </> : <button
                type="button"
                onClick={applyFlow}
                className="mt-1 flex w-full items-center justify-center rounded-lg bg-[var(--bg-surface-elevated)] py-1.5 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--btn-default-hover)]"
              >
                Arrange {editable.length} layers once
              </button>}
            </div>
          )}

          {/* Watermark Section */}
          {section(
            "Watermark",
            <div className="grid gap-2.5">
              <Toggle
                label="Show creator watermark"
                checked={slide.watermark.enabled}
                onCheckedChange={(enabled: boolean) => updateWatermark({ enabled })}
              />
              {slide.watermark.enabled && (
                <>
                  <Field label="Brand name">
                    <Input value={slide.watermark.brandName ?? ""} placeholder="Your brand" maxLength={72}
                      onChange={event => updateWatermark({ brandName: event.target.value })} />
                  </Field>
                  <Field label="Social handle">
                    <Input value={slide.watermark.socialHandle ?? ""} placeholder="@yourhandle" maxLength={72}
                      onChange={event => updateWatermark({ socialHandle: event.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Position">
                      <SelectBox
                        value={slide.watermark.position}
                        onChange={(position: WatermarkPosition) => updateWatermark({ position })}
                        options={[
                          { id: "tl", label: "Top left" },
                          { id: "tr", label: "Top right" },
                          { id: "bl", label: "Bottom left" },
                          { id: "bc", label: "Bottom center" },
                          { id: "br", label: "Bottom right" },
                        ]}
                      />
                    </Field>
                    <Field label="Tone">
                      <SelectBox
                        value={slide.watermark.tone}
                        onChange={(tone: WatermarkTone) => updateWatermark({ tone })}
                        options={[
                          { id: "auto", label: "Auto" },
                          { id: "light", label: "Light" },
                          { id: "dark", label: "Dark" },
                        ]}
                      />
                    </Field>
                  </div>
                  <Field label={`Size ${slide.watermark.size}px`}>
                    <Range value={slide.watermark.size} min={80} max={420} onChange={(size) => updateWatermark({ size })} />
                  </Field>
                  <Field label={`Opacity ${Math.round(slide.watermark.opacity * 100)}%`}>
                    <Range
                      value={slide.watermark.opacity}
                      min={0.2}
                      max={1}
                      step={0.01}
                      onChange={(opacity) => updateWatermark({ opacity })}
                    />
                  </Field>
                </>
              )}
            </div>
          )}

          {/* Slide Notes */}
          {section(
            "Slide Notes",
            <div className="grid gap-2">
              <textarea
                value={slide.notes ?? ""}
                maxLength={500}
                placeholder="Add private slide notes or caption drafts…"
                onChange={(event) => updateSlide({ notes: event.target.value })}
                className="min-h-16 resize-y rounded-lg border border-[var(--border-base)] bg-[var(--bg-input)] p-2 text-xs text-[var(--text-main)] outline-none focus:border-sky-500"
                aria-label="Slide notes"
              />
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* CASE B: MULTI-SELECTION MODE */}
      {/* ========================================================================= */}
      {isMultiSelect && (
        <>
          {colorLayers.size > 0 && section("Selection colors",
            <div className="grid gap-1">
              {Array.from(colorLayers, ([color, ids]) => <div key={color} className="flex items-center gap-2"><button type="button"
                title={`Select layers using ${color}`} onClick={() => useEditorStore.getState().selectLayers(ids)}
                className="flex h-7 flex-1 items-center gap-2 rounded px-1 text-xs hover:bg-[var(--bg-surface-elevated)]">
                <span className="size-4 rounded border border-[var(--border-base)]" style={{ backgroundColor: color }} />
                <span>{color.toUpperCase()}</span><span className="ml-auto text-[var(--text-muted)]">{ids.length} {ids.length === 1 ? "layer" : "layers"}</span>
              </button>
                <input type="color" aria-label={`Replace ${color} in selection`} value={color}
                  onChange={event => {
                    const replacement = event.target.value;
                    const replace = (paints: Paint[]) => paints.map(paint =>
                      (!paint.kind || paint.kind === "solid") && paint.visible && paint.opacity > 0 && paint.color.toLowerCase() === color ? { ...paint, color: replacement } : paint);
                    updateLayers(layers.filter(item => ids.includes(item.id) && !item.locked).map(item => ({
                      id: item.id, patch: { fills: replace(paintsFor(item, "fills")), strokes: replace(paintsFor(item, "strokes")) },
                    })));
                  }} />
              </div>)}
            </div>)}
          {section(
            `Alignment (${layers.length} layers)`,
            <div className="grid gap-2.5">
              <AlignButtons
                buttons={[
                  [AlignLeft, () => alignToPage("x", "start"), "Align Left"],
                  [AlignCenter, () => alignToPage("x", "center"), "Align Horizontal Center"],
                  [AlignRight, () => alignToPage("x", "end"), "Align Right"],
                  [AlignStartVertical, () => alignToPage("y", "start"), "Align Top"],
                  [AlignCenterVertical, () => alignToPage("y", "center"), "Align Vertical Center"],
                  [AlignEndVertical, () => alignToPage("y", "end"), "Align Bottom"],
                ]}
                className="grid grid-cols-6 gap-1"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => distribute("x")}
                  disabled={alignTargets.length < 3}
                  className="rounded-md border border-[var(--border-base)] py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
                >
                  Distribute horizontally
                </button>
                <button
                  type="button"
                  disabled={alignTargets.length < 3}
                  onClick={() => distribute("y")}
                  className="rounded-md border border-[var(--border-base)] py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
                >
                  Distribute vertically
                </button>
              </div>

              {/* Selection X / Y */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <InspectorNumber key={selectionKey + "X"} label="X" value={targetBounds?.left ?? 0} reset={0} onChange={next => moveSelectionBounds("x", next)} />
                <InspectorNumber key={selectionKey + "Y"} label="Y" value={targetBounds?.top ?? 0} reset={0} onChange={next => moveSelectionBounds("y", next)} />
              </div>

              {/* Group / Ungroup */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {maskCandidate(slide.layers, layers.map(item => item.id)) && <Button className="h-8 text-xs"
                  onClick={() => useEditorStore.getState().maskLayers(layers.map(item => item.id))}>Use bottom shape as mask</Button>}
                {booleanOperands(slide.layers, layers.map(item => item.id)).length > 0 && <div className="col-span-full grid grid-cols-2 gap-1">
                  {shapeOperations.map(([operation, label]) => <Button key={operation} className="h-auto min-h-8 whitespace-normal px-1 text-[10px]"
                    onClick={() => {
                      const changed = useEditorStore.getState().combineSelectedShapes(layers.map(item => item.id), operation);
                      if (!changed) setExportMessage("This operation produced no usable shape.");
                    }}>{label}</Button>)}
                </div>}
                <Button
                  variant="default"
                  className="justify-center h-8 text-xs"
                  onClick={() => ungroupLayers(layers.map((item) => item.id))}
                  disabled={!layers.some((item) => isGroup(item) || item.groupId)}
                >
                  Ungroup
                </Button>
              </div>

              <LayerOrderButtons
                onMove={(direction) => moveLayers(layers.map((item) => item.id), direction)}
                titles={{
                  top: "Move top",
                  up: "Move up",
                  down: "Move down",
                  bottom: "Move bottom",
                }}
              />
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {isMultiSelect && alignTargets.length > 0 && section("Appearance",
        <div className="grid grid-cols-2 gap-2" key={alignTargets.map(item => item.id).join(",")}>
          <InspectorNumber label="Opacity %" min={0} max={100} reset={100}
            value={alignTargets.every(item => (item.opacity ?? 1) === (alignTargets[0].opacity ?? 1)) ? (alignTargets[0].opacity ?? 1) * 100 : undefined}
            onChange={next => updateLayers(alignTargets.map(item => ({id: item.id, patch: {opacity: next / 100}})))}/>
          <InspectorNumber label="∠" reset={0} min={-360} max={360}
            value={alignTargets.every(item => item.rotation === alignTargets[0].rotation) ? alignTargets[0].rotation : undefined}
            onChange={next => updateLayers(alignTargets.map(item => ({id: item.id, patch: {rotation: next}})))}/>
          <InspectorNumber label="W" min={1} value={currentWidth} onChange={next => setDimension("width", next)}/>
          <InspectorNumber label="H" min={1} value={currentHeight} onChange={next => setDimension("height", next)}/>
        </div>)}
      {/* CASE C: SINGLE LAYER SELECTED */}
      {/* ========================================================================= */}
      {layer && (
        <>
          {/* Position & Alignment */}
          {section(
            "Position",
            <div className="grid gap-2">
              <AlignButtons
                buttons={[
                  [AlignLeft, () => alignToPage("x", "start"), "Align Left"],
                  [AlignCenter, () => alignToPage("x", "center"), "Align Center"],
                  [AlignRight, () => alignToPage("x", "end"), "Align Right"],
                  [AlignStartVertical, () => alignToPage("y", "start"), "Align Top"],
                  [AlignCenterVertical, () => alignToPage("y", "center"), "Align Middle"],
                  [AlignEndVertical, () => alignToPage("y", "end"), "Align Bottom"],
                ]}
                disabled={!alignTargets.length}
                className="grid grid-cols-6 gap-1"
              />
              {/* X / Y Coordinates */}
              <div className="grid grid-cols-2 gap-2">
                <InspectorNumber key={target.id + "X"} label="X" value={layer.x} reset={0} onChange={next => patchLayer({x: next})} />
                <InspectorNumber key={target.id + "Y"} label="Y" value={layer.y} reset={0} onChange={next => patchLayer({y: next})} />
              </div>

              {/* W / H Dimensions & Lock */}
              <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5">
                <InspectorNumber key={target.id + "W"} label="W" value={currentWidth} min={1} onChange={next => setDimension("width", next)} />
                <InspectorNumber key={target.id + "H"} label="H" value={currentHeight} min={1} onChange={next => setDimension("height", next)} />
                <button
                  type="button"
                  onClick={() => setLockAspectRatio((prev) => !prev)}
                  title={lockAspectRatio ? "Unlock proportions" : "Lock proportions"}
                  className={`grid size-8 place-items-center rounded-md border border-[var(--border-base)] transition ${
                    lockAspectRatio ? "bg-sky-500/10 text-sky-500 border-sky-500/40" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  {lockAspectRatio ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
                </button>
              </div>

              {/* Rotation & Flip */}
              <div className="grid grid-cols-[1fr_auto] items-center gap-2">
                <InspectorNumber key={target.id + "∠"} label="∠" value={layer.rotation ?? 0} min={-360} max={360} reset={0} onChange={next => setSelectionRotation(next)} />
                <div className="flex gap-1">
                  <button
                    type="button"
                    title="Rotate 90°"
                    onClick={rotateSelection}
                    className="grid size-8 place-items-center rounded-md border border-[var(--border-base)] text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                  >
                    <RotateCw className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Flip Horizontal"
                    onClick={() => flipSelection("flipX")}
                    className="grid size-8 place-items-center rounded-md border border-[var(--border-base)] text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                  >
                    <FlipHorizontal2 className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Flip Vertical"
                    onClick={() => flipSelection("flipY")}
                    className="grid size-8 place-items-center rounded-md border border-[var(--border-base)] text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                  >
                    <FlipVertical2 className="size-3.5" />
                  </button>
                </div>
              </div>

              <ResponsiveSizing layer={layer} slide={slide}/>
              {(!slide.autoLayout || layer.autoSizing?.absolute) && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setConstraintsOpen((v) => !v)}
                    className="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    <MoveDiagonal className="size-3" />
                    <span>Constraints</span>
                  </button>
                  {constraintsOpen && (
                    <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface-elevated)]/30 p-2">
                      <label className="grid gap-1 text-[9px] text-[var(--text-muted)]">
                        Horizontal
                        <select
                          className={control}
                          value={layer.constraints?.horizontal ?? "left"}
                          onChange={(e) =>
                            patchLayer({
                              constraints: {
                                horizontal: e.target.value as any,
                                vertical: layer.constraints?.vertical ?? "top",
                              },
                            })
                          }
                        >
                          <option value="left">Left</option>
                          <option value="right">Right</option>
                          <option value="center">Center</option>
                          <option value="left-right">Left & Right</option>
                          <option value="scale">Scale</option>
                        </select>
                      </label>
                      <label className="grid gap-1 text-[9px] text-[var(--text-muted)]">
                        Vertical
                        <select
                          className={control}
                          value={layer.constraints?.vertical ?? "top"}
                          onChange={(e) =>
                            patchLayer({
                              constraints: {
                                horizontal: layer.constraints?.horizontal ?? "left",
                                vertical: e.target.value as any,
                              },
                            })
                          }
                        >
                          <option value="top">Top</option>
                          <option value="bottom">Bottom</option>
                          <option value="center">Center</option>
                          <option value="top-bottom">Top & Bottom</option>
                          <option value="scale">Scale</option>
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              )}

              <LayerOrderButtons
                onMove={(direction) => moveLayer(layer.id, direction)}
                titles={{
                  top: "Bring to Front",
                  up: "Bring Forward",
                  down: "Send Backward",
                  bottom: "Send to Back",
                }}
              />
            </div>
          )}

          {/* Typography Section (Text Layers Only) */}
          {isTextLayer(layer) && (
            <>
              {section(
                "Typography",
                <div className="grid gap-2.5">
                  <div className="grid grid-cols-[1fr_auto] gap-1.5">
                    <SelectBox
                      value={
                        TEXT_STYLES.find(
                          (style) => style.fontFamily === layer.fontFamily && style.fontSize === layer.fontSize && style.fontWeight === layer.fontWeight
                        )?.id ?? "custom"
                      }
                      onChange={(id: string) => {
                        const preset = TEXT_STYLES.find((style) => style.id === id);
                        if (preset) {
                          patchLayer({
                            fontFamily: preset.fontFamily,
                            fontSize: preset.fontSize,
                            fontWeight: preset.fontWeight,
                            lineHeight: preset.lineHeight,
                          });
                        }
                      }}
                      options={[{ id: "custom", label: "Custom Style" }, ...TEXT_STYLES.map(({ id, label }) => ({ id, label }))]}
                    />
                  </div>

                  <FontBrowser layer={layer}/>
                  {layer.fontFamily === "Inter Variable" ?
                    <InspectorNumber label="Weight axis" min={100} max={900} reset={400} value={layer.fontWeight}
                      onChange={fontWeight => patchLayer({fontWeight})}/> :
                    <Field label="Weight">
                      <SelectBox value={String(layer.fontWeight)} onChange={value => patchLayer({fontWeight:Number(value)})}
                        options={FONT_WEIGHTS.map(item => ({id:String(item.id),label:item.label}))}/>
                    </Field>}

                  <div className="grid grid-cols-3 gap-2">
                    <Field label={`Size ${layer.fontSize}`}>
                      <Range value={layer.fontSize} min={12} max={180} onChange={(fontSize) => patchLayer({ fontSize })} />
                    </Field>
                    <Field label={`Line ${layer.lineHeight.toFixed(2)}`}>
                      <Range
                        value={layer.lineHeight}
                        min={0.8}
                        max={2}
                        step={0.05}
                        onChange={(lineHeight) => patchLayer({ lineHeight })}
                      />
                    </Field>
                    <Field label={`Track ${layer.letterSpacing}`}>
                      <Range
                        value={layer.letterSpacing}
                        min={-4}
                        max={20}
                        step={0.5}
                        onChange={(letterSpacing) => patchLayer({ letterSpacing })}
                      />
                    </Field>
                  </div>

                  {/* Alignment & Styles */}
                  <div className="flex items-center justify-between gap-1 pt-1">
                    <div className="flex gap-1">
                      {[
                        { value: "left" as Align, icon: AlignLeft, label: "Left" },
                        { value: "center" as Align, icon: AlignCenter, label: "Center" },
                        { value: "right" as Align, icon: AlignRight, label: "Right" },
                      ].map(({ value, icon: Icon, label }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => patchLayer({ align: value })}
                          title={label}
                          className={`flex size-7 items-center justify-center rounded-md border transition ${
                            layer.align === value
                              ? "border-sky-500 bg-sky-500/15 text-sky-500"
                              : "border-[var(--border-base)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-main)]"
                          }`}
                        >
                          <Icon className="size-3.5" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <TypographyControls key={layer.id} layer={layer} slide={slide}/>
                  <ContrastIndicator color={layer.color} backgrounds={contrastBackgrounds} fontSize={layer.fontSize} />
                  <TextContentWarnings layer={layer} slide={slide} />
                  {onOpenAssistant && <Button variant="ghost" onClick={onOpenAssistant}>Rewrite selected text in Assistant</Button>}
                </div>
              )}
            </>
          )}

          {/* Shape Section (Shape Layers Only) */}
          {isShapeLayer(layer) && !layer.isGroup && (
            <>
              {section(
                layer.glyphs ? "Outlines" : layer.isFrame ? "Frame layout" : isOutline(layer.shape) ? "Vector" : "Shape",
                <div className="grid gap-2">
                  {layer.glyphs ? <span>Outlined text</span> : layer.isFrame ? <span>{layer.isGroup ? "Group" : "Frame"}</span> : isInk(layer.shape) ? <span className="capitalize">{layer.shape} path</span> : <Field label="Shape Type">
                    <SelectBox value={layer.shape} onChange={shape => patchLayer({ shape: shape as typeof layer.shape })}
                      options={primitives.map(id => ({ id, label: id === "rect" ? "Rectangle" : id[0].toUpperCase() + id.slice(1) }))} />
                  </Field>}
                  {layer.isFrame && <>
                    <FramePresets key={layer.id} onResize={(width, height) => patchLayer({ width, height })} />
                    <Toggle label="Clip content" checked={layer.clipContent ?? false} onCheckedChange={value => patchLayer({ clipContent: value })} />
                  </>}
                  {layer.isFrame && <Field label="Child layout"><select value={layer.autoLayout?.flow ?? "free"} onChange={e => {
                    const flow = e.target.value;
                    patchLayer({ autoLayout: flow === "free" ? undefined : { wrap: false, gap: 8, paddingTop: 8, paddingBottom: 8, paddingLeft: 8, paddingRight: 8, alignmentX: "start", alignmentY: "start", gridColumns: 2, ...layer.autoLayout, autoGap:false, flow: flow as "horizontal" | "vertical" | "grid" } });
                  }}><option value="free">Free position</option><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option><option value="grid">Grid</option></select></Field>}
                  {layer.isFrame && layer.autoLayout && !layer.autoLayout.autoGap && <InspectorNumber label="Child gap" value={layer.autoLayout.gap} min={0} reset={8}
                    onChange={gap => patchLayer({autoLayout: {...layer.autoLayout!, gap}})}/>}
                  {layer.isFrame && layer.autoLayout && <>
                    {layer.autoLayout.flow !== "grid" && <Toggle label="Automatic spacing" checked={!!layer.autoLayout.autoGap}
                      onCheckedChange={autoGap=>patchLayer({autoLayout:{...layer.autoLayout!,autoGap}})}/>}
                    <div className="grid grid-cols-2 gap-2">
                      {(["alignmentX","alignmentY"] as const).map(key=><Field key={key} label={"Align "+key.at(-1)}>
                        <select className={control} value={layer.autoLayout![key]} onChange={e=>patchLayer({autoLayout:{...layer.autoLayout!,[key]:e.target.value}})}>
                          <option value="start">Start</option><option value="center">Center</option><option value="end">End</option>
                        </select>
                      </Field>)}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const).map(key => {
                        const label = "Padding " + key.slice(7).toLowerCase();
                        return <InspectorNumber key={key} label={label} min={0} reset={8} value={layer.autoLayout![key]}
                          onChange={value => patchLayer({autoLayout: {...layer.autoLayout!, [key]: value}})}/>;
                      })}
                    </div>
                    {layer.autoLayout.flow === "grid"
                      ? <InspectorNumber label="Grid columns" min={1} max={100} reset={2} value={layer.autoLayout.gridColumns}
                          onChange={value => patchLayer({autoLayout: {...layer.autoLayout!, gridColumns: Math.floor(value)}})}/>
                      : <Toggle label="Wrap children" checked={layer.autoLayout.wrap}
                          onCheckedChange={wrap => patchLayer({ autoLayout: { ...layer.autoLayout!, wrap } })} />}
                  </>}
                  {(layer.shape === "star" || layer.shape === "polygon") && <InspectorNumber label={layer.shape === "star" ? "Points" : "Sides"}
                    min={3} max={60} reset={layer.shape === "star" ? 5 : 3}
                    value={layer.sides ?? (layer.shape === "star" ? 5 : 3)} onChange={value => patchLayer({sides: Math.round(value)})}/>}

                </div>
              )}
            </>
          )}

          {isImageLayer(layer) && section("Image Crop & Focus", <ImageCrop key={layer.id} layer={layer} slide={slide}/>)}
          {isImageLayer(layer) && !layer.videoAssetId && section("Image adjustments", <ImageAdjustments key={layer.id} layer={layer}/>)}
          {/* Appearance Section */}
          {section(
            "Appearance",
            <div className="grid gap-2.5">
              <div className="grid grid-cols-2 gap-2">
                {hasRadiusControl && (
                  <InspectorNumber key={target.id + "Corner radius"} label="Corner radius" value={"cornerRadius" in layer ? layer.cornerRadius ?? 0 : 0} min={0} reset={0} onChange={next => patchLayer({cornerRadius: next})} />
                )}
                <label className="grid gap-1 text-[9px] text-[var(--text-muted)]">
                  Blend mode
                  <select
                    className={control}
                    value={layer.blendMode ?? "source-over"}
                    onChange={(e) => patchLayer({ blendMode: e.target.value as any })}
                  >
                    <option value="source-over">Normal</option>
                    <option value="multiply">Multiply</option>
                    <option value="screen">Screen</option>
                    <option value="overlay">Overlay</option>
                    <option value="darken">Darken</option>
                    <option value="lighten">Lighten</option>
                    <option value="color-dodge">Color dodge</option>
                    <option value="color-burn">Color burn</option>
                  </select>
                </label>
                {layer.type === "shape" && layer.isFrame && <label className="grid gap-1 text-[9px] text-[var(--text-muted)]">
                  Group blending
                  <select className={control} aria-label="Group blending" value={layer.isolated ? "isolated" : "pass-through"}
                    onChange={event => patchLayer({ isolated: event.target.value === "isolated" })}>
                    <option value="pass-through">Pass-through</option><option value="isolated">Isolated</option>
                  </select>
                </label>}
              </div>

              {(
                <FigmaScrubber
                  label="Layer Opacity"
                  allowNumericEntry
                  value={Math.round((layer.opacity ?? 1) * 100)}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(val) => patchLayer({ opacity: Math.max(0, Math.min(1, val / 100)) })}
                />
              )}
            </div>,
            <button
              type="button"
              onClick={() => patchLayer({ visible: layer.visible === false })}
              aria-label="Toggle visibility"
              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              {layer.visible === false ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            </button>
          )}

          {layer.type !== "image" && !(layer.type === "shape" && (isOutline(layer.shape) || layer.isGroup)) && paintSection("fill")}
          {!isGroup(layer) && paintSection("stroke")}

          {section("Effects", <EffectControls key={layer.id} effects={effectsFor(layer)}
            disabled={layer.locked} onChange={effects => patchLayer({ effects })} />)}

          {/* Prototype Link */}
          {section(
            "Prototype Link",
            <div className="grid gap-2">
              <SelectBox
                value={layer.prototypeTargetSlideId ?? "none"}
                onChange={(target) => updateLayer(layer.id, { prototypeTargetSlideId: target === "none" ? undefined : target })}
                options={[
                  { id: "none", label: "No action on click" },
                  ...project.slides
                    .filter((item) => item.id !== slide.id)
                    .map((item) => ({
                      id: item.id,
                      label: `Navigate to ${pageName(item, project.slides.indexOf(item))}`,
                    })),
                ]}
              />
              {layer.prototypeTargetSlideId && (() => {
                const transition = layer.prototypeTransition ?? { type: "instant", duration: 240, easing: "ease-out" };
                const update = (patch: Partial<PrototypeTransition>) => updateLayer(layer.id, { prototypeTransition: { ...transition, ...patch } });
                return <>
                  <Field label="Transition"><select className={control} value={transition.type} onChange={event => update({ type: event.target.value as PrototypeTransition["type"] })}>
                    <option value="instant">Instant</option><option value="fade">Fade</option><option value="slide">Slide in</option>
                  </select></Field>
                  {transition.type !== "instant" && <div className="grid grid-cols-2 gap-2">
                    <InspectorNumber label="Duration (ms)" min={80} max={1200} reset={240} value={transition.duration}
                      onChange={duration => update({duration})}/>
                    <Field label="Easing"><select className={control} value={transition.easing} onChange={event => update({ easing: event.target.value as PrototypeTransition["easing"] })}>
                      <option value="ease-out">Ease out</option><option value="ease-in-out">Ease in-out</option><option value="linear">Linear</option>
                    </select></Field>
                  </div>}
                </>;
              })()}
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* EXPORT SECTION (ALWAYS AT BOTTOM OF INSPECTOR) */}
      {/* ========================================================================= */}
      {(!layers.length || (layer?.type === "shape" && layer.isFrame)) && section(
        "Layout guides",
        <GuideControls key={layer?.id ?? slide.id} guides={(layer?.type === "shape" ? layer.layoutGuides : slide.layoutGuides) ?? []}
          onChange={layoutGuides => layer ? patchLayer({ layoutGuides }) : updateSlide({ layoutGuides })} />
      )}

      {(!layers.length || layer) && section(
        "Export",
        <div className="grid gap-3">
          {exportSettings.map(configuration => (
            <div key={configuration.id} className="grid gap-2 rounded-lg border border-[var(--border-base)] p-2">
              <div className="grid grid-cols-[1fr_1fr_auto] gap-1">
                <select className={control} aria-label="Export scale" value={configuration.scale}
                  disabled={configuration.format === "image/svg+xml"}
                  onChange={e => patchExport(configuration.id, { scale: Number(e.target.value) as ExportConfiguration["scale"], suffix: e.target.value + "x" })}>
                  {[1, 2, 3, 4].map(scale => <option key={scale} value={scale}>{scale}×</option>)}
                </select>
                <select className={control} aria-label="Export format" value={configuration.format}
                  onChange={e => patchExport(configuration.id, { format: e.target.value as ExportConfiguration["format"] })}>
                  <option value="image/png">PNG</option><option value="image/webp">WebP</option>
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/svg+xml" disabled={!supportsSvg(slide, layer?.id)}>SVG</option>
                  <option value="application/pdf">PDF</option>
                </select>
                <button type="button" aria-label="Remove export preset" onClick={() => setExportSettings(exportSettings.filter(item => item.id !== configuration.id))}><Trash2 className="size-3.5" /></button>
              </div>
              <label className="grid grid-cols-[auto_1fr] items-center gap-2 text-xs">Suffix
                <input className={control} maxLength={32} value={configuration.suffix} onChange={e => patchExport(configuration.id, { suffix: e.target.value })} />
              </label>
              {(configuration.format === "image/jpeg" || configuration.format === "application/pdf") &&
                <label className="flex items-center gap-2 text-xs">Export background
                  <input type="color" value={configuration.background ?? "#ffffff"} onChange={e => patchExport(configuration.id, { background: e.target.value })} />
                </label>}
              <Button onClick={() => void runExportConfiguration(configuration)} disabled={exportingConfigId !== null || (configuration.format === "image/svg+xml" && !supportsSvg(slide, layer?.id))}>
                <Download className="size-3.5" /> {exportingConfigId === configuration.id ? "Exporting…" : `Export ${exportTargetName}`}
              </Button>
            </div>
          ))}
          <Button disabled={exportSettings.length >= 12} onClick={() => {
            const scale = ([1, 2, 3, 4] as const).find(value => !exportSettings.some(config => config.scale === value)) ?? 1;
            setExportSettings([...exportSettings, { id: crypto.randomUUID(), format: "image/png", scale, suffix: scale + "x" }]);
          }}><Plus className="size-3.5" /> Add Export Preset</Button>
          <ArtworkPreview key={slide.id + (layer?.id ?? "")} slide={slide} targetId={layer?.id} name={exportTargetName}
            assets={assets} background={exportSettings.length === 1 && ["image/jpeg", "application/pdf"].includes(exportSettings[0].format) ? exportSettings[0].background ?? "#ffffff" : undefined} />
          {exportMessage && <p role="status" className="text-xs">{exportMessage}</p>}
        </div>
      )}

      {isCanvasMode && paintSection("stroke")}

      {query && <p className="hidden px-3 py-4 text-xs text-[var(--text-muted)] [[data-inspector]:not(:has(section,[data-context]))_&]:block">No matching properties for this selection.</p>}
      {/* Floating Color Picker Popover */}
      {colorPicker && activePaint && (
        <ColorPickerPopover key={target.id + activePaint.id}
          kind={colorPicker.kind}
          paint={activePaint}
          anchor={colorPicker.anchor}
          colors={pageColors}
          projectColors={project.brand.namedColors ?? []}
          brandColors={project.brand.palette}
          assets={assets}
          registerAsset={registerAsset}
          sources={slide.layers.filter(isShapeLayer).filter(item => item.id !== layer?.id)}
          onAddColor={(name, color) => {
            if (!name || (project.brand.namedColors?.length ?? 0) >= 128) return;
            updateBrand({ namedColors: [...(project.brand.namedColors ?? []), { name, color }] });
          }}
          onClose={() => setColorPicker(null)}
          onPatch={patch => patchPaints(pickerSlot, current => current.map(paint => paint.id === activePaint.id ? { ...paint, ...patch } : paint))}
        />
      )}

      {/* Floating Page Background Popover (Solid / Gradient / Image) */}
      {pagePopover && (
        <PageBackgroundPopover
          background={bg}
          assets={assets}
          anchor={pagePopover}
          pageColors={pageColors}
          onClose={() => setPagePopover(null)}
          onChange={(newBg) => setBackground(newBg)}
          onApplyAll={applyStyleAll}
          onUploadImage={async (file) => {
            const ingested = await ingestImage(file);
            registerAsset(ingested.id, {
              url: ingested.previewUrl,
              name: file.name,
              width: ingested.width,
              height: ingested.height,
            });
            setBackground({ kind: "image", assetId: ingested.id, blur: 0, dim: 0.35 });
          }}
        />
      )}
    </div>
  );
}

function mixHex(from: string, to: string, amount: number) {
  const parse = (hex: string) => {
    const value = hex.replace("#", "");
    if (!/^[\da-f]{6}$/i.test(value)) return [0, 0, 0];
    return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
  };
  const start = parse(from);
  const end = parse(to);
  return `#${start.map((channel, index) => Math.round(channel + (end[index] - channel) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function ContrastIndicator({ color, backgrounds, fontSize }: { color: string; backgrounds: string[] | null; fontSize: number }) {
  if (backgrounds == null) return <p className="text-[10px] text-[var(--text-muted)]">Checking background contrast…</p>;
  if (!backgrounds.length) return null;
  const luminance = (hex: string) => {
    const normalized = hex.replace("#", "");
    if (!/^[\da-f]{6}$/i.test(normalized)) return null;
    const channels = [0, 2, 4].map((index) => {
      const value = parseInt(normalized.slice(index, index + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const textLuminance = luminance(color);
  if (textLuminance == null) return null;
  const ratios = backgrounds
    .map((b) => {
      const bgLum = luminance(b);
      return bgLum == null ? null : (Math.max(textLuminance, bgLum) + 0.05) / (Math.min(textLuminance, bgLum) + 0.05);
    })
    .filter((r): r is number => r != null);
  if (!ratios.length) return null;
  const ratio = Math.min(...ratios);
  const passes = ratio >= (fontSize >= 36 ? 3 : 4.5);
  return (
    <p className={`text-[10px] ${passes ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
      Contrast {ratio.toFixed(1)}:1 · {passes ? "Legible" : "Consider higher contrast"}
    </p>
  );
}

function TextContentWarnings({ layer, slide }: { layer: Extract<Layer, { type: "text" }>; slide: NonNullable<ReturnType<typeof activeSlide>> }) {
  if (!layer.text.trim()) return null;
  const {height,overflow} = layoutText(layer);
  if (overflow || (layer.fitHeight && height > layer.fitHeight)) return <p role="status" className="text-xs text-amber-600">Text exceeds its box. Increase the width or height.</p>;
  const outside = layer.x < 0 || layer.y < 0 || layer.x + layer.width > slide.width || layer.y + height > slide.height;
  if (!outside) return null;
  return (
    <div className="rounded-md border border-amber-500/20 bg-amber-500/5 p-2 text-[10px] text-amber-700 dark:text-amber-300">
      Text extends beyond canvas boundaries.
    </div>
  );
}

function ArtworkPreview({ slide, targetId, name, assets, background }: {
  slide: Slide;
  targetId?: string;
  name: string;
  assets: unknown;
  background?: string;
}) {
  const stage = useSyncExternalStore(subscribeStudioStage, getStudioStage);
  const [image, setImage] = useState<string>();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setImage(captureArtwork(slide, targetId, 1, true).canvas.toDataURL());
      } catch {
        setImage(undefined);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [slide, targetId, assets, stage]);
  return <figure className="grid gap-1">
    <figcaption className="text-xs">{name} preview</figcaption>
    <div className="flex min-h-24 justify-center overflow-hidden rounded border border-[var(--border-base)]"
      style={{ background: "repeating-conic-gradient(#ddd 0% 25%, #f6f6f6 0% 50%) 0 / 16px 16px" }}>
      {image ? <img src={image} alt={`${name} export preview`} className="max-h-40 max-w-full self-center object-contain" style={{ background }} />
        : targetId ? <p className="self-center rounded bg-[var(--bg-surface)] p-2 text-xs">Open the page editor to preview this selection.</p>
        : <SlidePreview slide={slide} className="w-full" style={{ aspectRatio: `${slide.width} / ${slide.height}` }} />}
    </div>
  </figure>;
}
