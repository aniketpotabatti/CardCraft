import { downloadBlob, slugify } from "../lib/download";
import { collectSlideBlobs } from "./png";
import { makePdf, type PdfPage } from "./pdf";

export async function exportCarousel(name:string,progress:(index:number,total:number)=>void) {
  const pages:PdfPage[]=[];
  await collectSlideBlobs(1,progress,"image/png",async (blob,_,slide)=>{
    const bitmap=await createImageBitmap(blob);
    try {
      const canvas=document.createElement("canvas");
      canvas.width=bitmap.width;
      canvas.height=bitmap.height;
      const ctx=canvas.getContext("2d")!;
      ctx.fillStyle="#fff";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0);
      const jpeg=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
        data=>data?resolve(data):reject(new Error("Unable to encode PDF page.")),"image/jpeg",.96));
      pages.push({jpeg,pixelWidth:bitmap.width,pixelHeight:bitmap.height,width:slide.width,height:slide.height});
    } finally { bitmap.close(); }
  });
  downloadBlob(makePdf(pages),slugify(name)+"-carousel.pdf");
}
