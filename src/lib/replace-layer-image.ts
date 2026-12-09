import { ingestImage } from "./image-ingest";
import { useEditorStore } from "../model/store";

export async function replaceLayerImage(file: File, pageId: string, layerId: string) {
  const image = await ingestImage(file);
  const state = useEditorStore.getState();
  if (state.selectedSlideId !== pageId) {
    URL.revokeObjectURL(image.previewUrl);
    return;
  }
  state.registerAsset(image.id, { url: image.previewUrl, width: image.width, height: image.height, name: file.name });
  state.updateLayer(layerId, { assetId: image.id });
}
