import { expect, it } from "vitest";
import { createSlide, createTextLayer, createImageLayer } from "../model/document";
import { csvPageCopies, mapColumns, parseCsv } from "../model/production-pages";

it("maps product titles, prices and local images to independent catalog pages", () => {
  const page=createSlide();
  const box={x:0,y:0,width:100};
  page.layers=[createTextLayer({...box,text:"Title"}),createTextLayer({...box,text:"Price"}),
    createImageLayer({...box,height:100,assetId:"original"})];
  const template=mapColumns(page,Object.fromEntries(page.layers.map((l,i)=>[l.id,["Title","Price","Image"][i]])));
  const rows=parseCsv('Title,Price,Image\n"Tea, mint",₹89,a.jpg\nCoffee,₹99,b.jpg');
  const result=csvPageCopies(template,rows.filter(row=>row!==null),new Map([["a.jpg","a"],["b.jpg","b"]]));
  expect(result.map(p=>p.layers.map(l=>l.type==="text"?l.text:l.type==="image"?l.assetId:null)))
    .toEqual([["Tea, mint","₹89","a"],["Coffee","₹99","b"]]);
  expect(result[0].id).not.toBe(result[1].id);
  expect(page.layers[0]).toMatchObject({text:"Title"});
});
