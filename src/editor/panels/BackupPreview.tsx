import { useEffect, useState } from "react";
import { projectAssetIds } from "../../lib/idb";
import { assetSource } from "../../lib/asset-source";
import type { Project } from "../../model/types";
import { SlidePreview } from "./SlidePreview";

export function BackupPreview({ project, blobs }: { project: Project; blobs: Record<string, Blob> }) {
  const [assets, setAssets] = useState<Record<string, { url: string }>>({});
  useEffect(() => {
    let active = true;
    const owned = new Set<string>();
    void Promise.all(Object.entries(blobs).map(async ([id, blob]) => {
      try {
        const source = await assetSource(blob);
        if (source.url.startsWith("blob:")) {
          if (!active) URL.revokeObjectURL(source.url);
          else owned.add(source.url);
        }
        return [[id, source] as const];
      } catch { return []; }
    })).then(entries => { if (active) setAssets(Object.fromEntries(entries.flat())); });
    return () => { active = false; owned.forEach(url => URL.revokeObjectURL(url)); };
  }, [blobs]);
  const missing = projectAssetIds(project).filter(id => !blobs[id]);
  return <>
    <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto">{project.slides.map((page, i) =>
      <figure key={page.id}><SlidePreview slide={page} assetsOverride={assets} className="h-20" /><figcaption>{page.name || `Page ${i + 1}`}</figcaption></figure>)}</div>
    {missing.length > 0 && <p role="alert">Missing dependencies: {missing.map(id => project.fonts?.find(font => font.assetId === id)?.family || id).join(", ")}</p>}
  </>;
}
