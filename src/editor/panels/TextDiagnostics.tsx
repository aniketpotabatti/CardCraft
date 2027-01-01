import { luminance } from "../../model/luminance";
import type { Layer, Slide } from "../../model/types";
import { layoutText } from "../../model/typography";

export function ContrastIndicator({ color, backgrounds, fontSize }: { color: string; backgrounds: string[] | null; fontSize: number }) {
  if (backgrounds == null) return <p className="text-[10px] text-[var(--text-muted)]">Checking background contrast…</p>;
  if (!backgrounds.length) return null;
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

export function TextContentWarnings({ layer, slide }: { layer: Extract<Layer, { type: "text" }>; slide: Slide }) {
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

