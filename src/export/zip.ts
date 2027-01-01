import { createArchive } from "./archive";
import { downloadBlob, slugify } from "../lib/download";
import { useEditorStore } from "../model/store";
import { collectSlideBlobs } from "./png";

export async function exportCarouselZip(multiplier: number, format: "image/png" | "image/webp" = "image/png", onProgress?: (index: number, total: number) => void): Promise<{ clamped: boolean }> {
  const archive=createArchive();
  const name=slugify(useEditorStore.getState().project.name);
  try {
    const {clamped}=await collectSlideBlobs(multiplier,onProgress,format,async(blob,index)=>{
      await archive.add(String(index+1).padStart(2,"0")+"."+format.slice(6),blob);
    });
    await archive.add("readme.txt",new Blob(["Exported from CardCraft"]));
    downloadBlob(await archive.finish(),name+"-carousel.zip");
    return {clamped};
  } finally { archive.terminate(); }
}
