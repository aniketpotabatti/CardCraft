import { create } from "zustand";
import type { ImageLayer } from "../../model/types";
import { coverCrop } from "../../lib/crop";

export const useImageComparison = create<{id?:string}>(() => ({}));

type CropSettings = Pick<ImageLayer, "width" | "height" | "cropAngle" | "crop" | "imageMask">;

export function cropGeometry(layer: CropSettings, width:number, height:number) {
  const angle = (layer.cropAngle ?? 0)*Math.PI/180;
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const w = layer.width*c + layer.height*s;
  const h = layer.height*c + layer.width*s;
  const crop = coverCrop(width,height,w,h,layer.crop);
  return {angle,w,h,crop};
}

export function renderCrop(image: HTMLImageElement | HTMLCanvasElement, layer: CropSettings, limit=4096) {
  const {angle,w,h,crop} = cropGeometry(layer,image.width,image.height);
  const canvas = document.createElement("canvas");
  const scale = Math.min(limit/Math.max(layer.width,layer.height), Math.max(1,crop.width/w));
  canvas.width = Math.max(1,Math.round(layer.width*scale));
  canvas.height = Math.max(1,Math.round(layer.height*scale));
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  if (layer.imageMask) {
    ctx.scale(canvas.width/100,canvas.height/100);
    ctx.clip(new Path2D(layer.imageMask.path));
    ctx.resetTransform();
  }
  ctx.scale(canvas.width/layer.width,canvas.height/layer.height);
  ctx.translate(layer.width/2,layer.height/2);
  ctx.rotate(angle);
  ctx.drawImage(image,crop.x,crop.y,crop.width,crop.height,-w/2,-h/2,w,h);
  ctx.restore();
  return canvas;
}
