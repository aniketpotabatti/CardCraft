import { ColorShelf } from "./ColorShelf";
import { PaintOptions } from "./PaintOptions";
import type { Paint, ShapeLayer } from "../../model/types";
import type { AssetInfo } from "../../model/store";
import { createPortal } from "react-dom";
import { beginSliderDrag, applySliderChange } from "../../model/slider-history";
import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Pipette, Plus, Search, Sparkles, X } from "lucide-react";
import { Button, Field, Input, Range } from "../../app/ui";
import { AngleWheel } from "../overlays/AngleWheel";
import type { Background } from "../../model/types";

function useInspectorPopover(rootRef: React.RefObject<HTMLDivElement | null>, anchor: HTMLButtonElement, onClose: () => void) {
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  useLayoutEffect(() => {
    const panel = rootRef.current;
    if (!panel) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      if (!anchor.isConnected) { close.current(); return; }
      panel.style.maxWidth = "calc(100vw - 16px)";
      panel.style.maxHeight = "calc(100dvh - 16px)";
      const preferred = rect.left >= panel.offsetWidth + 16 ? rect.left - panel.offsetWidth - 8 : rect.right + 8;
      panel.style.left = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, preferred)) + "px";
      panel.style.top = Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, rect.top)) + "px";
    };
    place();
    panel.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    const dismiss = (event: PointerEvent) => {
      if (!panel.contains(event.target as Node) && !anchor.contains(event.target as Node)) close.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close.current();
      anchor.focus({ preventScroll: true });
    };
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    window.addEventListener("keydown", escape, options);
    window.addEventListener("pointerdown", dismiss, options);
    window.addEventListener("resize", place, options);
    window.addEventListener("scroll", place, options);
    return () => {
      observer.disconnect();
      listeners.abort();
      if (panel.contains(document.activeElement)) anchor.focus({ preventScroll: true });
    };
  }, [anchor, rootRef]);
}

export function ColorPickerPopover({ kind, paint, anchor, colors, projectColors, brandColors, assets, registerAsset, sources, onClose, onAddColor, onPatch }: {
  kind: "fill" | "stroke";
  paint: Paint;
  anchor: HTMLButtonElement;
  colors: string[];
  projectColors: { name: string; color: string }[];
  brandColors: string[];
  assets: Record<string, AssetInfo>;
  registerAsset: (id: string, info: AssetInfo) => void;
  sources: ShapeLayer[];
  onClose: () => void;
  onAddColor: (name: string, color: string) => void;
  onPatch: (patch: Partial<Paint>) => void;
}) {
  const color = paint.color, alpha = paint.opacity;
  const onChange = (color: string) => onPatch({ color });
  const onAlphaChange = (opacity: number) => onPatch({ opacity });
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<"custom" | "libraries">("custom");
  const [hsl, setHsl] = useState(() => hexToHsv(color));
  const [hex, setHex] = useState(color.toUpperCase());
  const [opacity, setOpacity] = useState(Math.round(alpha * 100));
  const [librarySearch, setLibrarySearch] = useState("");
  const [paletteSource, setPaletteSource] = useState<"page" | "project">("page");
  const [colorName, setColorName] = useState("");
  const [format, setFormat] = useState<ColorFormat>("HEX");
  const [manualColor, setManualColor] = useState<string>();

  const [source, setSource] = useState({ color, alpha });
  if (source.color !== color || source.alpha !== alpha) {
    setSource({ color, alpha });
    setHsl(hexToHsv(color));
    setHex(color.toUpperCase());
    setOpacity(Math.round(alpha * 100));
  }

  useInspectorPopover(root, anchor, onClose);

  const applyHsl = (next: [number, number, number]) => {
    setHsl(next);
    const nextHex = hsvToHex(...next);
    setHex(nextHex);
    onChange(nextHex);
  };

  const selectColor = (value: string) => {
    setManualColor(undefined);
    setHex(value.toUpperCase());
    setHsl(hexToHsv(value));
    onChange(value);
  };

  const setAlpha = (value: number) => {
    const next = Math.max(0, Math.min(100, value));
    setOpacity(next);
    onAlphaChange(next / 100);
  };

  const sampleColor = async () => {
    const EyeDropperConstructor = (window as Window & { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (!EyeDropperConstructor) return;
    try {
      selectColor((await new EyeDropperConstructor().open()).sRGBHex);
    } catch {
      // User cancelled
    }
  };

  const pickSquare = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const saturation = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const brightness = Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height));
    applyHsl([hsl[0], saturation, brightness]);
  };

  const updateHex = (value: string) => {
    const normalized = value.startsWith("#") ? value : `#${value}`;
    setHex(value.toUpperCase());
    if (/^#[\da-f]{6}$/i.test(normalized)) {
      setHsl(hexToHsv(normalized));
      onChange(normalized);
    }
  };

  const swatches = Array.from(new Set(colors.map((val) => val.toUpperCase()))).slice(0, 24);
  const library = paletteSource === "project"
    ? [...projectColors, ...brandColors.filter(color => !projectColors.some(entry => entry.color.toLowerCase() === color.toLowerCase())).map(color => ({ name: color, color }))]
    : swatches.map(color => ({ name: color, color }));
  const filteredSwatches = library.filter(({ name, color }) => (name + " " + color).toLowerCase().includes(librarySearch.toLowerCase()));

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-label={`${kind} color picker`}
      className="ui-popover ui-popover--left fixed z-[120] max-h-[92vh] w-[288px] overflow-y-auto rounded-2xl border border-[var(--border-base)] bg-[var(--bg-surface)] text-[var(--text-main)] shadow-2xl animate-in fade-in zoom-in-95 duration-100"
      style={{ maxHeight: "calc(100dvh - 16px)", maxWidth: "calc(100vw - 16px)", overflowY: "auto" }}
    >
      <div className="flex items-center gap-1 border-b border-[var(--border-base)] p-2">
        <button
          type="button"
          onClick={() => setTab("custom")}
          className={`rounded-md px-2.5 py-1 text-xs transition ${
            tab === "custom" ? "bg-[var(--bg-surface-elevated)] font-semibold text-[var(--text-main)]" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          Custom
        </button>
        <button
          type="button"
          onClick={() => setTab("libraries")}
          className={`rounded-md px-2.5 py-1 text-xs transition ${
            tab === "libraries" ? "bg-[var(--bg-surface-elevated)] font-semibold text-[var(--text-main)]" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          Palette
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => {
            setPaletteSource("project");
            setTab("libraries");
          }}
          aria-label="Add color to library"
          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]"
        >
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close color picker"
          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]"
        >
          <X className="size-4" />
        </button>
      </div>

      {tab === "custom" && <PaintOptions paint={paint} onPatch={onPatch} assets={assets} registerAsset={registerAsset} sources={sources} />}
      {tab === "custom" ? (
        <div className="p-3">
          {(!paint.kind || paint.kind === "solid") && <>
          <div
            role="group"
            aria-label="Saturation and brightness"
            onPointerDownCapture={beginSliderDrag}
            tabIndex={0}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              applySliderChange(() => pickSquare(event));
            }}
            onPointerMove={(event) => {
              if (event.buttons === 1) applySliderChange(() => pickSquare(event));
            }}
            className="relative h-44 cursor-crosshair touch-none rounded-xl outline-none"
            style={{
              backgroundImage: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsl[0]} 100% 50%))`,
            }}
          >
            <span
              className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
              style={{ left: `${hsl[1] * 100}%`, top: `${(1 - hsl[2]) * 100}%` }}
            />
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void sampleColor()}
              title="Sample color from screen"
              className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-main)]"
            >
              <Pipette className="size-4" />
            </button>
            <input
              aria-label="Hue"
              type="range"
              onPointerDownCapture={beginSliderDrag}
              min={0}
              max={360}
              value={hsl[0]}
              onChange={(e) => applySliderChange(() => applyHsl([Number(e.target.value), hsl[1], hsl[2]]))}
              className="hue-range h-3 flex-1 cursor-pointer rounded-full"
              style={{ background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
            />
          </div>

          </>}
          <div className="mt-2 flex items-center">
            <div
              className="relative h-3 flex-1 overflow-hidden rounded-full border border-[var(--border-base)]"
              style={{
                backgroundImage: `linear-gradient(to right, transparent, ${color}), conic-gradient(#888 25%, #444 0 50%, #888 0 75%, #444 0)`,
                backgroundSize: "100% 100%, 8px 8px",
              }}
            >
              <input
                aria-label={`${kind} opacity`}
                type="range"
              onPointerDownCapture={beginSliderDrag}
                min={0}
                max={100}
                value={opacity}
                onChange={(e) => applySliderChange(() => setAlpha(Number(e.target.value)))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <div className="grid flex-1 grid-cols-[54px_1fr_1px_48px] overflow-hidden rounded-md border border-[var(--border-base)] bg-[var(--bg-input)]">
              <select aria-label="Color format" value={format} onChange={event => { setFormat(event.target.value as ColorFormat); setManualColor(undefined); }}>
                {(["HEX", "RGB", "CSS", "HSL", "HSB"] as const).map(value => <option key={value}>{value}</option>)}
              </select>
              <input aria-label={format === "HEX" ? "Hex color" : `${format} color`}
                value={manualColor ?? formatPaintColor(hex, format)}
                onChange={event => {
                  const input = event.target.value;
                  setManualColor(input);
                  if (format === "HEX") updateHex(input.replace(/[^\da-f]/gi, "").slice(0, 6));
                }}
                onBlur={() => {
                  const parsed = manualColor && parsePaintColor(manualColor, format);
                  if (parsed) selectColor(parsed);
                  else setHex(color.toUpperCase());
                  setManualColor(undefined);
                }}
                onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
                className="w-full bg-transparent px-2 py-1.5 font-mono text-xs outline-none text-[var(--text-main)]"
              />
              <span className="bg-[var(--border-base)]" />
              <input
                aria-label="Opacity percent"
                type="number"
                min={0}
                max={100}
                value={opacity}
                onChange={(e) => applySliderChange(() => setAlpha(Number(e.target.value)))}
                className="w-full bg-transparent text-center font-mono text-xs outline-none text-[var(--text-main)]"
              />
            </div>
            <span className="text-[10px] text-[var(--text-muted)]">%</span>
          </div>
        </div>
      ) : (
        <div className="min-h-56 p-3">
          <label className="flex items-center gap-2 border-b border-[var(--border-base)] pb-2 text-[var(--text-muted)]">
            <Search className="size-3.5" />
            <input
              autoFocus
              value={librarySearch}
              onChange={(e) => setLibrarySearch(e.target.value)}
              placeholder="Search palette colors…"
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
            />
          </label>
          <select aria-label="Palette source" className="mt-2 w-full" value={paletteSource}
            onChange={e => setPaletteSource(e.target.value as typeof paletteSource)}>
            <option value="page">Colors on this page</option><option value="project">Project library</option>
          </select>
          {paletteSource === "project" && <div className="mt-2 flex gap-1">
            <Input aria-label="Project color name" placeholder="Name this color" value={colorName} maxLength={80} onChange={event => setColorName(event.target.value)} />
            <Button disabled={!colorName.trim()} onClick={() => { onAddColor(colorName.trim(), color); setColorName(""); }}>Save</Button>
          </div>}
          <div className="mt-2 grid gap-1">
            {filteredSwatches.map(({ name, color }, index) => <button key={color + index} type="button"
              className="flex items-center gap-2 rounded p-1 text-xs hover:bg-[var(--bg-surface-elevated)]"
              onClick={() => { selectColor(color); setTab("custom"); }}>
              <span className="size-4 rounded border border-[var(--border-base)]" style={{ background: color }} />{name}
            </button>)}
          </div>
        </div>
      )}

      {tab === "custom" && (!paint.kind || paint.kind === "solid") && <ColorShelf color={color} choose={selectColor} />}
      {/* Swatches strip */}
      <div className="border-t border-[var(--border-base)] px-3 py-2">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {swatches.slice(0, 8).map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => selectColor(swatch)}
              title={swatch}
              className="size-6 shrink-0 rounded border border-white/15"
              style={{ backgroundColor: swatch }}
            />
          ))}
        </div>
      </div>
    </div>, document.body
  );
}

export function PageBackgroundPopover({
  background,
  assets,
  anchor,
  pageColors,
  onClose,
  onChange,
  onApplyAll,
  onUploadImage,
}: {
  background: Background;
  assets: Record<string, { url: string; name?: string }>;
  anchor: HTMLButtonElement;
  pageColors: string[];
  onClose: () => void;
  onChange: (bg: Background) => void;
  onApplyAll: () => void;
  onUploadImage: (file: File) => Promise<void>;
}) {
  const root = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"solid" | "gradient" | "image">(background.kind);

  useInspectorPopover(root, anchor, onClose);

  const solidColor = background.kind === "solid" ? background.color : "#1C1917";
  const solidOpacity = background.kind === "solid" ? background.opacity ?? 1 : 1;
  const gradient = background.kind === "gradient" ? background : { kind: "gradient" as const, from: "#1C1917", to: "#C45C26", angle: 160 };
  const imageBg = background.kind === "image" ? background : null;
  const imageUrl = imageBg ? assets[imageBg.assetId]?.url : null;

  return createPortal(
    <div
      ref={root}
      role="dialog" aria-label="Page background"
      className="fixed z-50 w-72 rounded-xl border border-[var(--border-base)] bg-[var(--bg-surface)] p-3 text-xs shadow-2xl backdrop-blur-md"
      style={{ maxHeight: "calc(100dvh - 16px)", maxWidth: "calc(100vw - 16px)", overflowY: "auto" }}
    >
      {/* Header with Title and Close */}
      <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border-base)] pb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-main)]">Page Background</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-input)] hover:text-[var(--text-main)]"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {/* Tabs: Solid | Gradient | Image */}
      <div className="mb-3 flex rounded-lg border border-[var(--border-base)] bg-[var(--bg-input)] p-0.5">
        {(["solid", "gradient", "image"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => {
              setTab(kind);
              if (kind === "solid" && background.kind !== "solid") {
                onChange({ kind: "solid", color: solidColor, opacity: 1 });
              } else if (kind === "gradient" && background.kind !== "gradient") {
                onChange(gradient);
              }
            }}
            className={`flex-1 rounded py-1 text-center text-xs font-medium capitalize transition ${
              tab === kind ? "bg-[#0c8ce9] text-white shadow-xs font-semibold" : "text-[var(--text-secondary)] hover:text-[var(--text-main)]"
            }`}
          >
            {kind}
          </button>
        ))}
      </div>

      {/* Tab 1: Solid */}
      {tab === "solid" && (
        <div className="grid gap-2.5">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={solidColor}
              onChange={(e) => onChange({ kind: "solid", color: e.target.value, opacity: solidOpacity })}
              className="size-8 cursor-pointer rounded-md border border-white/10 bg-transparent p-0"
            />
            <div className="flex-1">
              <input
                value={solidColor.toUpperCase()}
                onChange={(e) => {
                  const val = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
                  if (/^#[\da-f]{6}$/i.test(val)) onChange({ kind: "solid", color: val, opacity: solidOpacity });
                }}
                className="h-8 w-full rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2 font-mono text-xs uppercase text-[var(--text-main)] outline-none focus:border-sky-500"
              />
            </div>
            <div className="w-16">
              <input
                type="number"
                min={0}
                max={100}
                value={Math.round(solidOpacity * 100)}
                onChange={(e) => {
                  const alpha = Math.max(0, Math.min(100, Number(e.target.value))) / 100;
                  onChange({ kind: "solid", color: solidColor, opacity: alpha });
                }}
                className="h-8 w-full rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2 text-center text-xs text-[var(--text-main)] outline-none focus:border-sky-500 tabular-nums"
              />
            </div>
          </div>

          {/* Quick Swatches */}
          <div className="grid gap-1">
            <span className="text-[10px] text-[var(--text-muted)]">Document Colors</span>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {Array.from(new Set([...pageColors, "#1C1917", "#09090B", "#18181B", "#FFFFFF", "#3B82F6", "#10B981", "#F59E0B", "#EF4444"])).slice(0, 14).map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => onChange({ kind: "solid", color: swatch, opacity: solidOpacity })}
                  className="size-5 rounded border border-white/15 transition hover:scale-110"
                  style={{ backgroundColor: swatch }}
                  title={swatch}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Gradient */}
      {tab === "gradient" && (
        <div className="grid gap-2.5">
          <div
            className="h-9 rounded-lg border border-white/10 shadow-inner"
            style={{ background: `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.to})` }}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-[10px] text-[var(--text-muted)]">
              From Color
              <div className="flex h-8 items-center gap-1 rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2">
                <input
                  type="color"
                  value={gradient.from}
                  onChange={(e) => onChange({ ...gradient, from: e.target.value })}
                  className="size-5 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="font-mono text-xs uppercase text-[var(--text-main)]">{gradient.from}</span>
              </div>
            </label>
            <label className="grid gap-1 text-[10px] text-[var(--text-muted)]">
              To Color
              <div className="flex h-8 items-center gap-1 rounded-md border border-[var(--border-base)] bg-[var(--bg-input)] px-2">
                <input
                  type="color"
                  value={gradient.to}
                  onChange={(e) => onChange({ ...gradient, to: e.target.value })}
                  className="size-5 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="font-mono text-xs uppercase text-[var(--text-main)]">{gradient.to}</span>
              </div>
            </label>
          </div>
          <Field label={`Angle · ${Math.round(gradient.angle)}°`}>
            <AngleWheel
              angle={gradient.angle % 360}
              onChange={(angle) => onChange({ ...gradient, angle })}
            />
          </Field>
        </div>
      )}

      {/* Tab 3: Image */}
      {tab === "image" && (
        <div className="grid gap-2.5 text-xs">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              await onUploadImage(file);
            }}
          />

          {imageBg && imageUrl ? (
            <>
              <div
                className="relative h-20 w-full overflow-hidden rounded-lg border border-white/10"
                style={{
                  backgroundImage: `url(${imageUrl})`,
                  backgroundSize: `${(imageBg.crop?.zoom ?? 1) * 100}%`,
                  backgroundPosition: `${(imageBg.crop?.x ?? 0.5) * 100}% ${(imageBg.crop?.y ?? 0.5) * 100}%`,
                  backgroundRepeat: "no-repeat",
                }}
              >
                <div className="absolute inset-0 bg-black" style={{ opacity: imageBg.dim }} />
              </div>

              <Field label={`Dim Background · ${Math.round(imageBg.dim * 100)}%`}>
                <Range value={imageBg.dim} min={0} max={0.85} step={0.01} onChange={(dim) => onChange({ ...imageBg, dim })} />
              </Field>

              <Field label={`Crop Scale · ${(imageBg.crop?.zoom ?? 1).toFixed(2)}×`}>
                <Range
                  value={imageBg.crop?.zoom ?? 1}
                  min={1}
                  max={4}
                  step={0.05}
                  onChange={(zoom) => onChange({ ...imageBg, crop: { x: imageBg.crop?.x ?? 0.5, y: imageBg.crop?.y ?? 0.5, zoom } })}
                />
              </Field>

              <div className="grid grid-cols-2 gap-2">
                <Field label={`Focus X · ${Math.round((imageBg.crop?.x ?? 0.5) * 100)}%`}>
                  <Range
                    value={imageBg.crop?.x ?? 0.5}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(x) => onChange({ ...imageBg, crop: { x, y: imageBg.crop?.y ?? 0.5, zoom: imageBg.crop?.zoom ?? 1 } })}
                  />
                </Field>
                <Field label={`Focus Y · ${Math.round((imageBg.crop?.y ?? 0.5) * 100)}%`}>
                  <Range
                    value={imageBg.crop?.y ?? 0.5}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(y) => onChange({ ...imageBg, crop: { x: imageBg.crop?.x ?? 0.5, y, zoom: imageBg.crop?.zoom ?? 1 } })}
                  />
                </Field>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 rounded-md border border-[var(--border-base)] py-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
                >
                  Replace image
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...imageBg, crop: { x: 0.5, y: 0.5, zoom: 1 }, dim: 0 })}
                  className="flex-1 rounded-md border border-[var(--border-base)] py-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
                >
                  Reset crop
                </button>
              </div>
            </>
          ) : (
            <div className="grid place-items-center rounded-lg border border-dashed border-[var(--border-base)] p-4 text-center">
              <p className="mb-2 text-[11px] text-[var(--text-muted)]">No background image uploaded</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-[#0c8ce9] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#0b7ecf]"
              >
                Upload Image
              </button>
            </div>
          )}
        </div>
      )}

      {/* Footer: Apply to all pages */}
      <div className="mt-3 border-t border-[var(--border-base)] pt-2.5">
        <button
          type="button"
          onClick={() => {
            onApplyAll();
            onClose();
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-base)] bg-[var(--bg-surface-elevated)] py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-main)]"
        >
          <Sparkles className="size-3 text-sky-500" />
          Apply style to all pages
        </button>
      </div>
    </div>, document.body
  );
}

function hexToHsv(hex: string): [number, number, number] {
  const normalized = /^#[\da-f]{6}$/i.test(hex) ? hex.slice(1) : "000000";
  const values = [0, 2, 4].map((index) => parseInt(normalized.slice(index, index + 2), 16) / 255);
  const [red, green, blue] = values;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  if (delta) hue = max === red ? ((green - blue) / delta) % 6 : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  hue = (hue * 60 + 360) % 360;
  const saturation = max === 0 ? 0 : delta / max;
  return [Math.round(hue), saturation, max];
}

function hsvToHex(hue: number, saturation: number, value: number): string {
  const chroma = value * saturation;
  const section = hue / 60;
  const secondary = chroma * (1 - Math.abs((section % 2) - 1));
  const [red, green, blue] =
    section < 1
      ? [chroma, secondary, 0]
      : section < 2
        ? [secondary, chroma, 0]
        : section < 3
          ? [0, chroma, secondary]
          : section < 4
            ? [0, secondary, chroma]
            : section < 5
              ? [secondary, 0, chroma]
              : [chroma, 0, secondary];
  const match = value - chroma;
  return `#${[red, green, blue].map((v) => Math.round((v + match) * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

type ColorFormat = "HEX" | "RGB" | "CSS" | "HSL" | "HSB";

function formatPaintColor(hex: string, format: ColorFormat) {
  const raw = hex.replace(/^#/, "");
  const value = raw.length === 3 ? raw.split("").map(char => char + char).join("") : raw;
  const [h, s, v] = hexToHsv(hex);
  if (format === "HEX") return value;
  if (format === "RGB") return [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16)).join(", ");
  if (format === "HSB") return [h, s * 100, v * 100].map(Math.round).join(", ");
  if (format === "HSL") {
    const light = v * (1 - s / 2);
    const saturation = light === 0 || light === 1 ? 0 : (v - light) / Math.min(light, 1 - light);
    return [h, saturation * 100, light * 100].map(Math.round).join(", ");
  }
  return hex;
}

function parsePaintColor(input: string, format: ColorFormat) {
  if (format === "HEX") {
    const raw = input.replace(/^#/, "");
    const hex = raw.length === 3 ? raw.split("").map(char => char + char).join("") : raw;
    return /^[0-9a-f]{6}$/i.test(hex) ? "#" + hex : undefined;
  }
  const parts = input.split(/[\s,%]+/).filter(Boolean).map(Number);
  if (format !== "CSS" && (parts.length !== 3 || parts.some(value => !Number.isFinite(value)))) return;
  if (format === "HSB") return hsvToHex((parts[0] % 360 + 360) % 360, Math.min(100, Math.max(0, parts[1])) / 100, Math.min(100, Math.max(0, parts[2])) / 100);
  const css = format === "RGB" ? `rgb(${parts.join(" ")})` : format === "HSL" ? `hsl(${parts[0]} ${parts[1]}% ${parts[2]}%)` : input;
  if (!CSS.supports("color", css)) return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d")!;
  const opaque = `rgb(from ${css} r g b / 1)`;
  ctx.fillStyle = CSS.supports("color", opaque) ? opaque : css;
  ctx.fillRect(0, 0, 1, 1);
  return "#" + Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), value => value.toString(16).padStart(2, "0")).join("");
}
