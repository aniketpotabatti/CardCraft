import { applyAdjustments } from "../../model/image-adjustments";

self.onmessage=({data})=>{
  const {pixels,settings}=data;
  applyAdjustments(pixels,settings);
  self.postMessage(pixels,{transfer:[pixels.data.buffer]});
};
