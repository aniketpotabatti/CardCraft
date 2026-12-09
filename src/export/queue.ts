import { strToU8, Zip, ZipPassThrough } from "fflate";
import { downloadBlob, slugify } from "../lib/download";
import { useEditorStore } from "../model/store";
import { collectSlideBlobs } from "./png";

export async function exportMultiFormatQueue(
  multiplier: number,
  onProgress?: (completed: number, total: number, current: string) => void,
  formats: readonly ("image/png" | "image/webp")[] = ["image/png", "image/webp"],
  profile?: { pageIds: ReadonlySet<string>; filename: string },
): Promise<{ clamped: boolean }> {
  const slides = useEditorStore.getState().project.slides.filter(page => !profile || profile.pageIds.has(page.id));
  const total = slides.length * formats.length;
  const archiveChunks: Uint8Array[] = [];
  let finishArchive!: (blob: Blob) => void;
  let failArchive!: (error: Error) => void;
  const archiveReady = new Promise<Blob>((resolve, reject) => {
    finishArchive = resolve;
    failArchive = reject;
  });
  void archiveReady.catch(() => undefined);
  const archive = new Zip((error, data, final) => {
    if (error) {
      failArchive(error);
      return;
    }
    if (data.length) archiveChunks.push(data);
    if (final) finishArchive(new Blob(archiveChunks as BlobPart[], { type: "application/zip" }));
  });
  let clamped = false;
  const publishing = slides.map((slide, index) => ({ order: index + 1, page: slide.name || `Page ${index + 1}`,
    caption: slide.publishingCaption ?? "", altText: slide.altText ?? "", files: [] as string[] }));

  try {
    for (let formatIndex = 0; formatIndex < formats.length; formatIndex += 1) {
      const format = formats[formatIndex];
      const extension = format === "image/webp" ? "webp" : "png";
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
          const entry = new ZipPassThrough(path);
          archive.add(entry);
          entry.push(new Uint8Array(await blob.arrayBuffer()), true);
          onProgress?.(formatIndex * slides.length + index + 1, total, `${extension.toUpperCase()} · slide ${index + 1} of ${slides.length}`);
        },
        profile?.pageIds,
      );
      clamped ||= result.clamped;
    }

    const manifest = new ZipPassThrough("publishing.json");
    archive.add(manifest);
    manifest.push(strToU8(JSON.stringify(publishing, null, 2)), true);
    const readme = new ZipPassThrough("README.txt");
    archive.add(readme);
    readme.push(strToU8(`CardCraft export queue\nFormats: ${formats.map((format) => format === "image/webp" ? "WebP" : "PNG").join(", ")}\nSlides: ${slides.length}\nScale: ${multiplier}x`), true);
    archive.end();
    const blob = await archiveReady;
    const name = slugify(useEditorStore.getState().project.name);
    downloadBlob(blob, profile ? `${slugify(profile.filename)}.zip` : `${name}-export-queue.zip`);
    return { clamped };
  } catch (error) {
    archive.terminate();
    throw error;
  }
}
