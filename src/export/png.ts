import type Konva from "konva";
import { downloadBlob, slugify } from "../lib/download";
import { renderPage } from "./offscreen";
import { useEditorStore } from "../model/store";
import type { Slide } from "../model/types";
import { clampPixelRatio } from "./pixel-ratio";

export interface ExportOptions {
  multiplier: number;
  transparent?: boolean;
  format?: "image/png" | "image/webp" | "image/jpeg";
  suffix?: string;
}

export async function waitForFonts() {
  if (document.fonts?.ready) await document.fonts.ready;
}

export async function stageToBlob(
  stage: Konva.Stage,
  logicalWidth: number,
  logicalHeight: number,
  multiplier: number,
  format: "image/png" | "image/webp" | "image/jpeg" = "image/png",
): Promise<{ blob: Blob; clamped: boolean; ratio: number }> {
  await waitForFonts();
  const { ratio, clamped } = clampPixelRatio(logicalWidth, logicalHeight, multiplier);
  const pixelRatio = (logicalWidth * ratio) / Math.max(1, stage.width());
  const blob = await stage.toBlob({
    mimeType: format,
    pixelRatio,
    x: 0,
    y: 0,
    width: stage.width(),
    height: stage.height(),
  });
  return { blob, clamped, ratio };
}

async function activeImage(options:ExportOptions) {
  const state=useEditorStore.getState();
  const index=state.project.slides.findIndex(item=>item.id===state.selectedSlideId);
  const slide=state.project.slides[index];
  if (!slide) throw Error("No slide");
  const result=await renderPage(slide,stage=>stageToBlob(stage,slide.width,slide.height,options.multiplier,options.format),state);
  return {...result,index,name:slugify(state.project.name)};
}

export async function exportActivePng(options: ExportOptions) {
  const {blob,clamped,index,name}=await activeImage(options);
  const suffix=options.suffix?.trim() ? "-"+slugify(options.suffix.trim()) : "";
  downloadBlob(blob,name+"-"+String(index+1).padStart(2,"0")+suffix+"."+blob.type.split("/")[1]);
  return {clamped};
}

export async function copyActivePngToClipboard(multiplier:number) {
  if(!navigator.clipboard?.write) throw Error("Clipboard image copy not supported in this browser");
  const {blob,clamped}=await activeImage({multiplier});
  await navigator.clipboard.write([new ClipboardItem({[blob.type]:blob})]);
  return {clamped};
}

export async function collectSlideBlobs(
  multiplier: number,
  onProgress?: (index: number, total: number) => void,
  format: "image/png" | "image/webp" | "image/jpeg" = "image/png",
  onBlob?: (blob: Blob, index: number, slide: Slide) => Promise<void> | void,
  pageIds?: ReadonlySet<string>,
  signal?:AbortSignal,
  store=useEditorStore.getState(),
): Promise<{ blobs: Blob[]; clamped: boolean }> {
  const slides=store.project.slides.filter(page=>!pageIds || pageIds.has(page.id));
  const blobs:Blob[]=[];
  let clamped=false;
  for(const [index,slide] of slides.entries()) {
    signal?.throwIfAborted();
    onProgress?.(index,slides.length);
    const result=await renderPage(slide,stage=>stageToBlob(stage,slide.width,slide.height,multiplier,format),store,signal);
    signal?.throwIfAborted();
    if(onBlob) await onBlob(result.blob,index,slide);
    else blobs.push(result.blob);
    clamped ||= result.clamped;
  }
  return {blobs,clamped};
}
