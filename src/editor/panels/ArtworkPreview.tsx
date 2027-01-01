import { useEffect, useState, useSyncExternalStore } from "react";
import { getStudioStage, subscribeStudioStage } from "../canvas/stage-ref";
import { captureArtwork } from "../../export/selection";
import type { Slide } from "../../model/types";
import { SlidePreview } from "./SlidePreview";

export function ArtworkPreview({ slide, targetId, name, assets, background }: {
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
