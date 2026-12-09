import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { activeSlide, useEditorStore } from "../../model/store";
import { isImageLayer, isTextLayer } from "../../model/types";
import { relativeLuminance } from "../../lib/luminance";
import { safeGuideBounds } from "../../model/safe-guides";
import { frameAncestors, frameTransform } from "../../model/frames";
import Konva from "konva";
import { useRef, useState } from "react";
import { ingestImage } from "../../lib/image-ingest";
import { PageApproval } from "./PageApproval";

type ReviewIssue = { id: string; layerId?: string; assetId?: string; title: string; detail: string; kind: "warning" | "info" };

export function ReviewPanel() {
  const slide = useEditorStore((state) => activeSlide(state));
  const assets = useEditorStore((state) => state.assets);
  const project = useEditorStore(state => state.project);
  const loadedFonts = useEditorStore(state => state.loadedProjectFonts);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<string>(undefined);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const safeGuidePreset = useEditorStore((state) => state.safeGuidePreset);
  const selectLayer = useEditorStore((state) => state.selectLayer);
  if (!slide) return null;

  const issues: ReviewIssue[] = [];
  const safeBounds = safeGuideBounds(safeGuidePreset, slide.width, slide.height);
  const byId = new Map(slide.layers.map(layer => [layer.id, layer]));
  for (const layer of slide.layers) {
    const parents = frameAncestors(layer, byId);
    if (layer.visible === false || parents.some(parent => parent.visible === false)) continue;
    let height = "height" in layer ? layer.height : layer.fontSize * layer.lineHeight;
    if (isTextLayer(layer)) {
      if (project.fonts?.some(font => font.family === layer.fontFamily) && !loadedFonts.includes(layer.fontFamily)) {
        issues.push({ id: `${layer.id}-font`, layerId: layer.id, title: "Project font unavailable",
          detail: `${layer.fontFamily} is missing or still loading. Check Project fonts before exporting.`, kind: "warning" });
      }
      const measure = new Konva.Text({
        text: layer.uppercase ? layer.text.toUpperCase() : layer.text,
        width: layer.width, fontFamily: layer.fontFamily, fontSize: layer.fontSize,
        fontStyle: `${layer.italic ? "italic " : ""}${layer.fontWeight}`,
        lineHeight: layer.lineHeight, letterSpacing: layer.letterSpacing,
      });
      height = measure.height();
      measure.destroy();
      const transform = new DOMMatrix().translate(
        layer.x + (layer.flipX ? layer.width : 0),
        layer.y + (layer.flipY ? layer.fontSize * layer.lineHeight : 0),
      ).rotate(layer.rotation).scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
      const points = [[0, 0], [layer.width, 0], [0, height], [layer.width, height]]
        .map(([x, y]) => transform.transformPoint({ x, y }));
      const outside = (corners: DOMPoint[], width: number, height: number) =>
        corners.some(point => point.x < -0.5 || point.y < -0.5 || point.x > width + 0.5 || point.y > height + 0.5);
      const clipped = parents.find(parent => {
        if (!parent.clipContent) return false;
        const inverse = frameTransform(parent).inverse();
        return outside(points.map(point => inverse.transformPoint(point)), parent.width, parent.height);
      });
      if (layer.text.trim() && (clipped || (slide.clipContent !== false && outside(points, slide.width, slide.height)))) {
        issues.push({ id: `${layer.id}-overflow`, layerId: layer.id, title: "Text may be clipped",
          detail: clipped ? "Wrapped text crosses its clipped frame." : "Wrapped text crosses the page edge.", kind: "warning" });
      }
    }
    if (layer.x < 0 || layer.y < 0 || layer.x + layer.width > slide.width || layer.y + height > slide.height) {
      issues.push({ id: `${layer.id}-bounds`, layerId: layer.id, title: "Outside page bounds", detail: "Part of this layer may be clipped in the export.", kind: "warning" });
    }
    if (isTextLayer(layer)) {
      if (layer.fontSize < 24) issues.push({ id: `${layer.id}-size`, layerId: layer.id, title: "Small text", detail: "Type below 24 px may be difficult to read in social feeds.", kind: "info" });
      const backgrounds = slide.background.kind === "solid" ? [slide.background.color] : slide.background.kind === "gradient" ? [slide.background.from, slide.background.to] : [];
      if (backgrounds.length) {
        const ratios = backgrounds.map((color) => contrastRatio(layer.color, color)).filter((ratio): ratio is number => ratio !== null);
        const ratio = ratios.length ? Math.min(...ratios) : null;
        const largeText = layer.fontSize >= 24 || (layer.fontSize >= 18.66 && layer.fontWeight >= 700);
        const target = largeText ? 3 : 4.5;
        if (ratio !== null && ratio < target) issues.push({ id: `${layer.id}-contrast`, layerId: layer.id, title: "Low text contrast", detail: `Approx. ${ratio.toFixed(1)}:1 against the page background; aim for ${target}:1 or higher.`, kind: "warning" });
      }
      if (layer.x < safeBounds.x || layer.y < safeBounds.y || layer.x + layer.width > safeBounds.x + safeBounds.width || layer.y + height > safeBounds.y + safeBounds.height) {
        issues.push({ id: `${layer.id}-safe`, layerId: layer.id, title: "Text near page edge", detail: `${safeBounds.label} may be crossed by this text.`, kind: "info" });
      }
    }
    if (isImageLayer(layer) && !assets[layer.assetId]) {
      issues.push({ id: `${layer.id}-asset`, layerId: layer.id, assetId: layer.assetId, title: "Image asset unavailable", detail: "Relink this image everywhere it is used in the project.", kind: "warning" });
    }
  }
  if (slide.background.kind === "image" && !assets[slide.background.assetId]) {
    issues.push({ id: "background-asset", assetId: slide.background.assetId, title: "Background image unavailable", detail: "Relink this image everywhere it is used in the project.", kind: "warning" });
  }
  for (const owner of [slide, ...slide.layers]) {
    if ("visible" in owner && owner.visible === false) continue;
    for (const paint of [...(owner.fills ?? []), ...(owner.strokes ?? [])]) {
      const id = paint.kind === "video" ? paint.posterId : paint.assetId;
      if (id && paint.visible && !assets[id]) issues.push({ id: `${owner.id}-paint-${paint.id}`,
        assetId: id, layerId: owner.id === slide.id ? undefined : owner.id,
        title: "Paint image unavailable", detail: "Relink the missing source image.", kind: "warning" });
    }
  }

  return <div className="flex h-full flex-col overflow-y-auto">
    <PageApproval page={slide} key={slide.id} />
    <input hidden ref={input} type="file" accept="image/*" onChange={async event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      const id = target.current;
      if (!file || !id || busy) return;
      setBusy(true);
      setError("");
      try {
        const image = await ingestImage(file);
        const state = useEditorStore.getState();
        if (state.project.id !== project.id) {
          URL.revokeObjectURL(image.previewUrl);
          return;
        }
        state.registerAsset(image.id, { url: image.previewUrl, width: image.width, height: image.height, name: file.name });
        state.relinkImageAsset(id, image.id);
      } catch {
        setError("The replacement image could not be opened.");
      } finally {
        setBusy(false);
      }
    }} />
    <div className="border-b border-[var(--border-base)] px-3 py-3">
      <h3 className="text-xs font-semibold text-[var(--text-main)]">Design review</h3>
      <p className="mt-1 text-[10px] text-[var(--text-muted)]">Quick checks for this page before export.</p>
    </div>
    <div className="grid gap-3 p-3">
      <div className={`flex items-center gap-2 rounded-lg border p-3 ${issues.some((item) => item.kind === "warning") ? "border-amber-500/25 bg-amber-500/5" : "border-emerald-500/20 bg-emerald-500/5"}`}>
        {issues.some((item) => item.kind === "warning") ? <AlertTriangle className="size-4 text-amber-500" /> : <CheckCircle2 className="size-4 text-emerald-500" />}
        <div><p className="text-xs font-semibold text-[var(--text-main)]">{issues.length ? `${issues.length} review note${issues.length === 1 ? "" : "s"}` : "Page looks ready"}</p><p className="mt-0.5 text-[10px] text-[var(--text-muted)]">{slide.width} × {slide.height} · {slide.layers.length} layers</p></div>
      </div>
      <div className="flex items-start gap-2 rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface-elevated)]/40 p-3">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-sky-500" />
        <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">These are layout heuristics, not a formal accessibility certification. Use the selected text controls for background contrast guidance.</p>
      </div>
      {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
      {issues.length ? <div className="grid gap-1.5">{issues.map((issue) => <div key={issue.id} className="grid rounded-lg border border-[var(--border-base)]">
      <button type="button" onClick={() => issue.layerId && selectLayer(issue.layerId)} className="flex items-start gap-2 p-2.5 text-left transition hover:bg-[var(--bg-surface-elevated)]">
        {issue.kind === "warning" ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" /> : <span className="mt-1 size-2 shrink-0 rounded-full bg-sky-500" />}
        <span><span className="block text-[11px] font-medium text-[var(--text-main)]">{issue.title}</span><span className="mt-0.5 block text-[10px] leading-relaxed text-[var(--text-muted)]">{issue.detail}</span></span>
      </button>
      {issue.assetId && <button type="button" disabled={busy} className="justify-self-start px-2.5 pb-2 text-xs text-sky-500 underline"
        onClick={() => { target.current = issue.assetId; input.current?.click(); }}>Relink image</button>}
      </div>)}</div> : <div className="rounded-lg border border-dashed border-[var(--border-base)] p-4 text-center text-[10px] text-[var(--text-muted)]">No clipping or missing image assets detected.</div>}
    </div>
  </div>;
}

function contrastRatio(foreground: string, background: string): number | null {
  const luminance = (value: string) => {
    const hex = value.trim().replace(/^#/, "");
    if (!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) return null;
    const full = hex.length === 3 ? [...hex].map((channel) => channel + channel).join("") : hex;
    const channels = [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
    return relativeLuminance(channels[0], channels[1], channels[2]);
  };
  const first = luminance(foreground);
  const second = luminance(background);
  if (first === null || second === null) return null;
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

