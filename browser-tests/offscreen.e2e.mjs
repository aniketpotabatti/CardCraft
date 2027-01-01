import {expect,test} from "@playwright/test";

test("batch pixels use each page without touching selection or history",async({page})=>{
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  const result=await page.evaluate(async()=>{
    const {useEditorStore:store}=await import("/src/model/store.ts");
    const {collectSlideBlobs}=await import("/src/export/png.ts");
    for(const color of ["#dd1122","#2244cc"]) {
      if(color==="#2244cc") store.getState().addSlide();
      store.getState().updateSlide({width:180,height:120,layers:[],background:{kind:"solid",color}});
    }
    store.getState().addShape("rect",{x:10,y:10,width:20,height:20});
    const snapshot=()=>[store.getState().selectedSlideId,store.getState().selectedLayerIds,store.temporal.getState().pastStates.length];
    const before=JSON.stringify(snapshot());
    const pixels=[];
    await collectSlideBlobs(1,undefined,"image/png",async blob=>{
      if(JSON.stringify(snapshot())!==before) throw Error("Editor changed during export");
      const image=await createImageBitmap(blob);
      const ctx=document.createElement("canvas").getContext("2d");
      ctx.drawImage(image,0,0);
      pixels.push([...ctx.getImageData(90,60,1,1).data]);
      image.close();
    });
    return {pixels,unchanged:JSON.stringify(snapshot())===before};
  });
  expect(result).toEqual({pixels:[[221,17,34,255],[34,68,204,255]],unchanged:true});
});

test("batch profiles cancel, retry and remember JPEG settings",async({page})=>{
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  const open=async()=>{
    await page.getByRole("button",{name:/Command palette/}).click();
    await page.getByRole("textbox",{name:"Search commands"}).fill("Batch export profiles");
    await page.getByRole("button",{name:/Batch export profiles/i}).click();
  };
  await page.evaluate(async()=>{
    const {useEditorStore:store}=await import("/src/model/store.ts");
    const original=document.fonts.load.bind(document.fonts);
    const gate=new Promise(resolve=>{window.releaseFonts=resolve;});
    document.fonts.load=async(...args)=>{
      await gate;
      return original(...args);
    };
    store.getState().updateSlide({width:320,height:400});
    store.getState().addSlide();
  });
  await open();
  const dialog=page.getByRole("dialog",{name:"Batch export profiles"});
  await dialog.getByRole("combobox",{name:"Format",exact:true}).selectOption("jpeg");
  await dialog.getByText("Export ZIP",{exact:true}).click();
  await dialog.getByText("Continue in background").click();
  await page.getByRole("button",{name:"Cancel export"}).click();
  await expect(page.getByRole("button",{name:"Retry export"})).toBeVisible();
  await page.evaluate(()=>window.releaseFonts());
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"Retry export"}).click();
  const file=await download;
  const {unzipSync}=await import("fflate");
  const {readFile}=await import("node:fs/promises");
  const files=unzipSync(await readFile(await file.path()));
  expect(Object.keys(files).filter(n=>n.endsWith(".jpg"))).toHaveLength(2);
  await open();
  await expect(dialog.getByRole("combobox",{name:"Format",exact:true})).toHaveValue("jpeg");
});

test("a delayed background image is decoded before the page is captured",async({page})=>{
  await page.goto("/#/editor");
  await expect(page.getByTitle("Save status and recovery")).toBeEnabled();
  await page.route("**/slow-test.svg",async route=>{
    await new Promise(resolve=>setTimeout(resolve,200));
    await route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#3377aa"/></svg>'});
  });
  const pixel=await page.evaluate(async()=>{
    const {useEditorStore:store}=await import("/src/model/store.ts");
    const {collectSlideBlobs}=await import("/src/export/png.ts");
    store.getState().registerAsset("slow",{url:"/slow-test.svg",width:100,height:100});
    store.getState().updateSlide({width:200,height:200,layers:[],background:{kind:"image",assetId:"slow",crop:{x:.5,y:.5,zoom:1},blur:0,dim:0}});
    const {blobs}=await collectSlideBlobs(1);
    const img=await createImageBitmap(blobs[0]);
    const ctx=document.createElement("canvas").getContext("2d");
    ctx.drawImage(img,0,0);
    return [...ctx.getImageData(100,100,1,1).data];
  });
  expect(pixel).toEqual([51,119,170,255]);
});
