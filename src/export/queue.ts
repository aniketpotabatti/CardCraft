import { createArchive } from "./archive";
import { downloadBlob, slugify } from "../lib/download";
import { useEditorStore } from "../model/store";
import { collectSlideBlobs } from "./png";

export async function exportMultiFormatQueue(
  multiplier: number,
  onProgress?: (completed: number, total: number, current: string) => void,
  formats: readonly ("image/png" | "image/webp" | "image/jpeg")[] = ["image/png", "image/webp"],
  profile?: { pageIds: ReadonlySet<string>; filename: string },
  signal?:AbortSignal,
): Promise<{ clamped: boolean }> {
  const source=useEditorStore.getState();
  const slides = source.project.slides.filter(page => !profile || profile.pageIds.has(page.id));
  const total = slides.length * formats.length;
  const archive=createArchive();
  let clamped = false;
  const publishing = slides.map((slide, index) => ({ order: index + 1, page: slide.name || `Page ${index + 1}`,
    caption: slide.publishingCaption ?? "", altText: slide.altText ?? "", files: [] as string[] }));

  try {
    for (let formatIndex = 0; formatIndex < formats.length; formatIndex += 1) {
      const format = formats[formatIndex];
      const extension = format === "image/jpeg" ? "jpg" : format === "image/webp" ? "webp" : "png";
      const result = await collectSlideBlobs(
        multiplier,
        (index, slideCount) => {
          const completed = formatIndex * slideCount + index;
          onProgress?.(completed, total, `${extension.toUpperCase()} · slide ${index + 1} of ${slideCount}`);
        },
        format,
        async (blob, index) => {
          const number = String(index + 1).padStart(2, "0");
          const pattern = profile?.filename || "";
          const base = /\{(?:page|index)\}/.test(pattern)
            ? slugify(pattern.replaceAll("{page}", publishing[index].page).replaceAll("{index}", number))
            : (profile ? slugify(pattern) + "-" : "") + number;
          let path = `${extension}/${base}.${extension}`;
          let suffix = 2;
          while (publishing.some(item => item.files.includes(path))) path = `${extension}/${base}-${suffix++}.${extension}`;
          publishing[index].files.push(path);
          await archive.add(path,blob,signal);
          onProgress?.(formatIndex * slides.length + index + 1, total, `${extension.toUpperCase()} · slide ${index + 1} of ${slides.length}`);
        },
        profile?.pageIds, signal, source,
      );
      clamped ||= result.clamped;
    }

    await archive.add("publishing.json",new Blob([JSON.stringify(publishing,null,2)]),signal);
    await archive.add("README.txt",new Blob(["CardCraft export queue\nFormats: "+formats.join(", ")+"\nSlides: "+slides.length+"\nScale: "+multiplier+"x"]),signal);
    const blob=await archive.finish();
    const name = slugify(source.project.name);
    signal?.throwIfAborted();
    downloadBlob(blob, profile ? `${slugify(profile.filename)}.zip` : `${name}-export-queue.zip`);
    return { clamped };
  } catch (error) {
    archive.terminate();
    throw error;
  }
}
