import { test, expect } from "vitest";
import { coverCrop } from "../lib/crop";
import { copyCarousel, movePages, panorama, stylePage } from "../model/carousel";
import { createSlide } from "../model/document";
import { makePdf } from "../export/pdf";

test("an asymmetric panorama has adjacent source edges and one vertical crop",()=>{
  const pages=[createSlide(),{...createSlide(),width:700},createSlide()];
  for(const [w,h] of [[6000,1200],[1600,4000]]) {
    const crops=panorama(pages,"photo",w,h).map(p=>{
      if(p.background.kind!=="image") throw Error("No image");
      return coverCrop(w,h,p.width,p.height,p.background.crop!);
    });
    for(let i=1;i<crops.length;i++) {
      expect(crops[i].x).toBeCloseTo(crops[i-1].x+crops[i-1].width);
      expect(crops[i].height).toBeCloseTo(crops[0].height);
      expect(crops[i].y).toBeCloseTo(crops[0].y);
    }
  }
  expect(()=>panorama([createSlide(),createSlide("story")],"photo",100,100)).toThrow();
});

test("reordering is stable, duplication remaps links and style application is idempotent",()=>{
  const pages=[createSlide(),createSlide(),createSlide()];
  const [a,b,c]=pages;
  a.layers[0].prototypeTargetSlideId=c.id;
  const copies=copyCarousel(pages);
  expect(copies[0].layers[0].prototypeTargetSlideId).toBe(copies[2].id);
  expect(a.layers[0].prototypeTargetSlideId).toBe(c.id);
  expect(movePages(pages,new Set([c.id,a.id]),1)).toEqual([b,a,c]);
  const style={header:"Test",footer:"End",margin:50,numbers:true,color:"#ffffff"};
  const once=stylePage(a,style);
  expect(stylePage(once,style)).toEqual(once);
  expect(once.rulerGuides).toHaveLength(4);
  expect(stylePage(once,{...style,numbers:false}).layers).toHaveLength(a.layers.length+2);
});

test("PDF cross references account for binary data and different page sizes",async()=>{
  const jpeg=new Blob([new Uint8Array([255,216,255,217])]);
  const pages=[320,640].map(width=>({width,height:200,pixelWidth:width,pixelHeight:200,jpeg}));
  const pdf=new TextDecoder("latin1").decode(await makePdf(pages).arrayBuffer());
  expect(pdf).toContain("/MediaBox [0 0 480 150]");
  const xref=Number(pdf.split("startxref\n")[1].split("\n")[0]);
  expect(pdf.slice(xref,xref+4)).toBe("xref");
  pdf.slice(xref).split("\n").slice(3,11).forEach((line,i)=>{
    expect(pdf.slice(Number(line.slice(0,10)))).toMatch(new RegExp("^"+(i+1)+" 0 obj"));
  });
});
